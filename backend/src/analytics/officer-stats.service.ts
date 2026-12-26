import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { escapeLike } from '../audit/audit.service';
import { PaginatedResult } from '../common/dto/paginated-result';
import { MembershipRole, Role } from '../common/enums';
import { FINAL_REPORT_STATUSES, OPEN_CASE_STATUSES } from '../common/lifecycle';
import { UserDepartment } from '../common/types';
import { namedQuery } from '../common/utils/named-query';
import { parseSort } from '../common/utils/sort.util';
import { isWorkloadSql } from '../common/workload';
import { toUserDepartments } from '../departments/department-scope.service';
import { DepartmentMembership } from '../departments/entities/department-membership.entity';
import { AnalyticsFilter, betweenSql, casesSql, reportsSql } from './analytics-filter';
import { averageHoursSql, isResolvedSql, resolutionRateSql } from './rates';

/** The work of one officer, counted over the departments and filters of the request. */
export interface OfficerStats {
  /** Reports whose officer they are now. Reports they gave away or that were withdrawn do not count. */
  assigned: number;
  /** Not finished yet. */
  active: number;
  resolved: number;
  rejected: number;
  /** Per cent, see rates.ts. */
  resolutionRate: number | null;
  averageResolutionHours: number | null;
  activeCases: number;
  finishedCases: number;
  /** Always over ALL departments, because automatic assignment compares exactly this number. */
  workload: number;
}

export interface OfficerRow extends OfficerStats {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
  departments: UserDepartment[];
}

interface ListQuery {
  page: number;
  limit: number;
  sort?: string;
}

const SORTABLE: Record<string, string> = Object.fromEntries(
  [
    'fullName',
    'email',
    'isActive',
    'createdAt',
    'workload',
    'assigned',
    'active',
    'resolved',
    'rejected',
    'resolutionRate',
    'averageResolutionHours',
    'activeCases',
  ].map((field) => [field, `"${field}"`]),
);

/** Workload and results per officer. The same numbers appear on the dashboards, lists and charts. */
@Injectable()
export class OfficerStatsService {
  constructor(private readonly dataSource: DataSource) {}

  /** Officer accounts of the departments in the scope (admins: all of them), also the disabled ones. */
  accounts(f: AnalyticsFilter, query: ListQuery & { search?: string; isActive?: boolean }) {
    const where = [`u.role = '${Role.OFFICER}'`];
    if (f.scope || f.departmentId) where.push(this.worksInSql(f));
    if (query.isActive !== undefined) where.push(`u."isActive" = :isActive`);
    const search = query.search?.trim();
    if (search) where.push('(u."fullName" ILIKE :search OR u.email ILIKE :search)');
    return this.list(f, query, where.join(' AND '), ['"createdAt"', 'DESC'], {
      isActive: query.isActive,
      search: search && `%${escapeLike(search)}%`,
    });
  }

  /**
   * Everybody whose work matters: the active officers, and anybody else with reports in the selection.
   * Those are heads who took a report or case themselves, and disabled accounts with work to hand over.
   */
  workers(f: AnalyticsFilter, query: ListQuery): Promise<PaginatedResult<OfficerRow>> {
    const officers = f.officerId ? 'FALSE' : `(u."isActive" AND ${this.worksInSql(f, true)})`;
    const where = `(${officers} OR u.id = :officerId OR s.assigned > 0 OR k."activeCases" > 0)`;
    return this.list(f, query, where, ['workload', 'DESC'], { officerId: f.officerId ?? null });
  }

  /** The numbers of one person. */
  async one(id: string, f: AnalyticsFilter): Promise<OfficerStats> {
    const { items } = await this.list(
      { ...f, officerId: id },
      { page: 1, limit: 1 },
      'u.id = :id',
      ['id', 'ASC'],
      { id },
    );
    const {
      assigned,
      active,
      resolved,
      rejected,
      resolutionRate,
      averageResolutionHours,
      activeCases,
      finishedCases,
      workload,
    } = items[0];
    return {
      assigned,
      active,
      resolved,
      rejected,
      resolutionRate,
      averageResolutionHours,
      activeCases,
      finishedCases,
      workload,
    };
  }

  /** An active membership in the scope and, if chosen, in the department of the filter. */
  private worksInSql(f: AnalyticsFilter, asOfficer = false): string {
    const parts = ['m."userId" = u.id', 'm."isActive"', 'd."isActive"'];
    if (asOfficer) parts.push(`m."membershipRole" = '${MembershipRole.OFFICER}'`);
    if (f.scope) parts.push('d.id = ANY(:scope::uuid[])');
    if (f.departmentId) parts.push('d.id = :departmentId');
    return `EXISTS (SELECT 1 FROM department_memberships m JOIN departments d ON d.id = m."departmentId"
                     WHERE ${parts.join(' AND ')})`;
  }

  private async list(
    f: AnalyticsFilter,
    query: ListQuery,
    where: string,
    fallbackSort: [string, 'ASC' | 'DESC'],
    params: Record<string, unknown>,
  ): Promise<PaginatedResult<OfficerRow>> {
    const [column, order] = parseSort(query.sort, SORTABLE, fallbackSort);
    const rows = await namedQuery<OfficerRow & { total: number }>(
      this.dataSource,
      `WITH results AS (
         SELECT r."assignedOfficerId" AS id, count(*)::int AS assigned,
                (count(*) FILTER (WHERE r.status::text <> ALL(:final)))::int AS active,
                (count(*) FILTER (WHERE ${isResolvedSql('r')}))::int AS resolved,
                (count(*) FILTER (WHERE r.status = 'REJECTED'))::int AS rejected,
                ${resolutionRateSql('r')} AS "resolutionRate",
                ${averageHoursSql('r', 'assignedAt')} AS "averageResolutionHours"
           FROM reports r
          WHERE r."assignedOfficerId" IS NOT NULL AND ${reportsSql(f)} AND ${betweenSql('r."createdAt"', f)}
          GROUP BY 1
       ), led AS (
         SELECT c."assignedOfficerId" AS id,
                (count(*) FILTER (WHERE c.status::text = ANY(:openCases)))::int AS "activeCases",
                (count(*) FILTER (WHERE c.status::text <> ALL(:openCases)))::int AS "finishedCases"
           FROM cases c
          WHERE ${casesSql(f)} AND ${betweenSql('c."createdAt"', f)}
          GROUP BY 1
       ), loads AS (
         SELECT r."assignedOfficerId" AS id, count(*)::int AS workload
           FROM reports r LEFT JOIN cases c ON c.id = r."caseId"
          WHERE r."deletedAt" IS NULL AND ${isWorkloadSql('r', 'c')}
          GROUP BY 1
       )
       SELECT u.id, u."fullName", u.email, u.role, u."isActive", u."createdAt",
              COALESCE(s.assigned, 0) AS assigned, COALESCE(s.active, 0) AS active,
              COALESCE(s.resolved, 0) AS resolved, COALESCE(s.rejected, 0) AS rejected,
              s."resolutionRate", s."averageResolutionHours",
              COALESCE(k."activeCases", 0) AS "activeCases", COALESCE(k."finishedCases", 0) AS "finishedCases",
              COALESCE(l.workload, 0) AS workload,
              count(*) OVER ()::int AS total
         FROM users u
         LEFT JOIN results s ON s.id = u.id
         LEFT JOIN led k ON k.id = u.id
         LEFT JOIN loads l ON l.id = u.id
        WHERE ${where}
        ORDER BY ${column} ${order} NULLS LAST, "fullName", id
        LIMIT :limit OFFSET :offset`,
      {
        ...f,
        ...params,
        final: FINAL_REPORT_STATUSES,
        openCases: OPEN_CASE_STATUSES,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      },
    );
    if (rows.length === 0 && query.page > 1) {
      // Behind the last page: no row carries the total, but the client still needs it.
      const first = { ...query, page: 1, limit: 1 };
      const { total } = await this.list(f, first, where, fallbackSort, params);
      return new PaginatedResult<OfficerRow>([], total, query.page, query.limit);
    }
    const departments = await this.departmentsOf(rows.map((r) => r.id));
    return new PaginatedResult(
      rows.map(({ total: _total, ...row }) => ({
        ...row,
        departments: toUserDepartments(departments.get(row.id) ?? []),
      })),
      rows[0]?.total ?? 0,
      query.page,
      query.limit,
    );
  }

  private async departmentsOf(userIds: string[]): Promise<Map<string, DepartmentMembership[]>> {
    const byUser = new Map<string, DepartmentMembership[]>(userIds.map((id) => [id, []]));
    if (userIds.length === 0) return byUser;
    const memberships = await this.dataSource
      .getRepository(DepartmentMembership)
      .createQueryBuilder('m')
      .innerJoinAndSelect('m.department', 'd', 'd.isActive = true')
      .where('m.isActive = true AND m.userId = ANY(:userIds)', { userIds })
      .getMany();
    memberships.forEach((m) => byUser.get(m.userId)?.push(m));
    return byUser;
  }
}
