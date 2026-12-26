import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService, escapeLike } from '../audit/audit.service';
import { Case } from '../cases/entities/case.entity';
import { canAccessDepartment } from '../common/department-scope';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { PaginatedResult } from '../common/dto/paginated-result';
import { AuditAction, IndicatorType, ReportStatus, RiskLevel, Role } from '../common/enums';
import { reportAccessParams, reportAccessSql } from '../common/report-access';
import { AuthUser } from '../common/types';
import { namedQuery } from '../common/utils/named-query';
import { parseSort } from '../common/utils/sort.util';
import { Report } from '../reports/entities/report.entity';
import { toRelatedReport } from '../reports/report.mapper';
import { IndicatorQueryDto } from './dto/indicator.dto';
import { Indicator } from './indicator.entity';
import { IndicatorsService } from './indicators.service';
import { REPEATED_MIN_REPORTS, automaticRiskSql } from './risk-level';

interface IndicatorRow {
  id: string;
  type: IndicatorType;
  maskedValue: string;
  normalizedValue: string;
  chosenRisk: RiskLevel | null;
  riskLevel: RiskLevel;
  reportCount: number;
  reporterCount: number;
  caseCount: number;
  activeReportCount: number;
  resolvedReportCount: number;
  totalLoss: number;
  firstReportedAt: Date | null;
  lastReportedAt: Date | null;
  inMyDepartments: boolean;
  /** The user may open a report with this indicator, so they may also see the full value. */
  mayRead: boolean;
}

const SORTABLE: Record<string, string> = {
  reportCount: '"reportCount"',
  caseCount: '"caseCount"',
  activeReportCount: '"activeReportCount"',
  resolvedReportCount: '"resolvedReportCount"',
  totalLoss: '"totalLoss"',
  firstReportedAt: '"firstReportedAt"',
  lastReportedAt: '"lastReportedAt"',
  type: 'type::text',
  riskLevel: `array_position(ARRAY['LOW','MEDIUM','HIGH'], "riskLevel")`,
};

/**
 * The scam intelligence database: every phone number, account, website, email and handle, with the
 * reports and cases it appears in.
 *
 *  - Staff find the indicators that occur in their departments. The numbers count the reports of all
 *    departments, like matching does, but records of other departments stay closed.
 *  - Values are masked. The full value is only for people who may open a report that contains it.
 *  - Rejected and withdrawn reports do not count: they are not evidence against anybody.
 */
@Injectable()
export class IntelligenceService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly indicators: IndicatorsService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------ list
  findRepeated(query: IndicatorQueryDto, user: AuthUser) {
    const minReports = Math.max(query.minReports ?? REPEATED_MIN_REPORTS, 2);
    return this.findAll({ ...query, minReports }, user);
  }

  async findAll(query: IndicatorQueryDto, user: AuthUser) {
    const where = ['"reportCount" >= :minReports'];
    const params: Record<string, unknown> = {
      ...reportAccessParams(user),
      minReports: query.minReports ?? 1,
      limit: query.limit,
      offset: (query.page - 1) * query.limit,
    };
    if (user.role !== Role.ADMIN) where.push('"inMyDepartments"');
    if (query.type) {
      where.push('type::text = :type');
      params.type = query.type;
    }
    if (query.riskLevel) {
      where.push('"riskLevel" = :riskLevel');
      params.riskLevel = query.riskLevel;
    }
    if (query.active !== undefined) {
      where.push(`"activeReportCount" ${query.active ? '> 0' : '= 0'}`);
    }
    if (query.search?.trim()) {
      const typed = query.search.trim();
      const normalised = this.indicators.normalizer.normalizeSearchTerm(typed);
      // Part of a number finds only values the user may read. Otherwise somebody could guess a masked
      // number digit by digit. Whoever knows the complete value finds it in any case.
      where.push(`("maskedValue" ILIKE :typed OR lower("normalizedValue") = :exact
        OR ("mayRead" AND ("normalizedValue" ILIKE :part OR "normalizedValue" ILIKE :typed)))`);
      params.typed = `%${escapeLike(typed)}%`;
      params.exact = normalised;
      params.part = `%${escapeLike(normalised)}%`;
    }
    const [column, order] = parseSort(query.sort, SORTABLE, ['"reportCount"', 'DESC']);
    const list = `WITH stats AS (${this.statsSql(user)}) SELECT %s FROM stats WHERE ${where.join(' AND ')}`;
    const [rows, [{ total }]] = await Promise.all([
      namedQuery<IndicatorRow>(
        this.dataSource,
        `${list.replace('%s', '*')}
          ORDER BY ${column} ${order}, "lastReportedAt" DESC, id
          LIMIT :limit OFFSET :offset`,
        params,
      ),
      namedQuery<{ total: number }>(
        this.dataSource,
        list.replace('%s', 'count(*)::int AS total'),
        params,
      ),
    ]);
    return new PaginatedResult(
      rows.map((r) => this.toView(r)),
      total,
      query.page,
      query.limit,
    );
  }

  // ------------------------------------------------------------------ one indicator
  async findOne(id: string, user: AuthUser) {
    const row = await this.readable(id, user);
    return {
      ...this.toView(row),
      ...(row.mayRead ? { value: row.normalizedValue } : {}),
      canSetRisk: row.mayRead,
    };
  }

  /** Reports with this indicator, newest first. Those of other departments show only their number. */
  async reportsOf(id: string, query: PaginationQueryDto, user: AuthUser) {
    await this.readable(id, user);
    const [rows, total] = await this.dataSource
      .getRepository(Report)
      .createQueryBuilder('r')
      .innerJoin('r.indicators', 'i', 'i.id = :id', { id })
      .leftJoinAndSelect('r.scamType', 'st')
      .leftJoinAndSelect('r.department', 'd')
      .leftJoinAndSelect('r.case', 'c')
      .leftJoin('r.assignedOfficer', 'o')
      .addSelect(['o.id', 'o.fullName'])
      .where('r.status <> :rejected', { rejected: ReportStatus.REJECTED })
      .orderBy('r.createdAt', 'DESC')
      .addOrderBy('r.id')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();
    return new PaginatedResult(
      rows.map((r) => toRelatedReport(r, user)),
      total,
      query.page,
      query.limit,
    );
  }

  /** Cases that contain a report with this indicator. Cases of other departments show only their number. */
  async casesOf(id: string, query: PaginationQueryDto, user: AuthUser) {
    await this.readable(id, user);
    const [rows, total] = await this.dataSource
      .getRepository(Case)
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.department', 'd')
      .leftJoin('c.assignedOfficer', 'o')
      .addSelect(['o.id', 'o.fullName'])
      .where(
        `EXISTS (SELECT 1 FROM reports r JOIN report_indicators ri ON ri."reportId" = r.id
                  WHERE r."caseId" = c.id AND ri."indicatorId" = :id AND r."deletedAt" IS NULL
                    AND r.status <> 'REJECTED')`,
        { id },
      )
      .orderBy('c.createdAt', 'DESC')
      .addOrderBy('c.id')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();
    const items = rows.map((c) => {
      const department = c.department ? { id: c.department.id, name: c.department.name } : null;
      if (!canAccessDepartment(user, c.departmentId)) {
        return { restricted: true, case: { caseNumber: c.caseNumber, department } };
      }
      return {
        restricted: false,
        case: {
          id: c.id,
          caseNumber: c.caseNumber,
          title: c.title,
          severity: c.severity,
          status: c.status,
          department,
          assignedOfficer: c.assignedOfficer
            ? { id: c.assignedOfficer.id, fullName: c.assignedOfficer.fullName }
            : null,
          createdAt: c.createdAt,
          resolvedAt: c.resolvedAt,
        },
      };
    });
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  // ------------------------------------------------------------------ risk level
  /** Chooses a risk level, or returns to the automatic one with null. */
  async setRisk(id: string, riskLevel: RiskLevel | null, user: AuthUser) {
    const row = await this.readable(id, user);
    if (!row.mayRead) {
      throw new ForbiddenException('Only staff who work on a report with this detail can do this');
    }
    await this.dataSource.transaction(async (manager) => {
      const indicator = await manager.findOneOrFail(Indicator, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      const old = indicator.riskLevel;
      if (old === riskLevel) return;
      indicator.riskLevel = riskLevel;
      await manager.save(indicator);
      await this.audit.record(manager, {
        actor: user,
        action: AuditAction.UPDATE,
        entityType: 'Indicator',
        entityId: id,
        departmentId: null, // shared by all departments
        summary: `${user.fullName} set the risk of ${indicator.type} ${indicator.maskedValue} to ${riskLevel ?? 'automatic'}`,
        changes: { riskLevel: { old, new: riskLevel } },
      });
    });
    return this.findOne(id, user);
  }

  // ------------------------------------------------------------------ helpers
  /** 404 for an unknown indicator, 403 when it does not occur in the user's departments. */
  private async readable(id: string, user: AuthUser): Promise<IndicatorRow> {
    const [row] = await namedQuery<IndicatorRow>(
      this.dataSource,
      this.statsSql(user, 'WHERE i.id = :id'),
      { ...reportAccessParams(user), id },
    );
    if (!row) throw new NotFoundException('Indicator not found');
    if (user.role !== Role.ADMIN && !row.inMyDepartments) {
      throw new ForbiddenException('This detail belongs to a department you are not a member of');
    }
    return row;
  }

  private statsSql(user: AuthUser, where = ''): string {
    const counted = `r.status <> 'REJECTED'`;
    const count = `count(r.id) FILTER (WHERE ${counted})`;
    return `
      SELECT i.id, i.type, i."maskedValue", i."normalizedValue", i."riskLevel" AS "chosenRisk",
             COALESCE(i."riskLevel"::text, ${automaticRiskSql(count)}) AS "riskLevel",
             ${count}::int AS "reportCount",
             count(DISTINCT r."reporterId") FILTER (WHERE ${counted})::int AS "reporterCount",
             count(DISTINCT r."caseId") FILTER (WHERE ${counted})::int AS "caseCount",
             count(r.id) FILTER (WHERE ${counted} AND r.status <> 'CLOSED')::int AS "activeReportCount",
             count(r.id) FILTER (WHERE r.status = 'CLOSED')::int AS "resolvedReportCount",
             COALESCE(sum(r."amountLost") FILTER (WHERE ${counted}), 0)::float AS "totalLoss",
             min(r."createdAt") FILTER (WHERE ${counted}) AS "firstReportedAt",
             max(r."createdAt") FILTER (WHERE ${counted}) AS "lastReportedAt",
             COALESCE(bool_or(r."departmentId" = ANY(:memberIds)), false) AS "inMyDepartments",
             COALESCE(bool_or(${reportAccessSql('r', user)}), false) AS "mayRead"
        FROM indicators i
        LEFT JOIN report_indicators ri ON ri."indicatorId" = i.id
        LEFT JOIN reports r ON r.id = ri."reportId" AND r."deletedAt" IS NULL
        ${where}
       GROUP BY i.id`;
  }

  /** Never contains the full value: only findOne() adds it, for people who may read it. */
  private toView(row: IndicatorRow) {
    return {
      id: row.id,
      type: row.type,
      maskedValue: row.maskedValue,
      riskLevel: row.riskLevel,
      riskSource: row.chosenRisk ? 'MANUAL' : 'AUTOMATIC',
      repeated: row.reportCount >= REPEATED_MIN_REPORTS,
      reportCount: row.reportCount,
      reporterCount: row.reporterCount,
      caseCount: row.caseCount,
      activeReportCount: row.activeReportCount,
      resolvedReportCount: row.resolvedReportCount,
      totalLoss: row.totalLoss,
      firstReportedAt: row.firstReportedAt,
      lastReportedAt: row.lastReportedAt,
    };
  }
}
