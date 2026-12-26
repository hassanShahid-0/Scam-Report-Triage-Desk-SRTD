import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { CaseAction } from '../actions/action.entity';
import { analyticsFilter } from '../analytics/analytics-filter';
import { AnalyticsService } from '../analytics/analytics.service';
import { OfficerStatsService } from '../analytics/officer-stats.service';
import { AuditService } from '../audit/audit.service';
import { Case } from '../cases/entities/case.entity';
import { departmentIdsOf, limitToDepartments } from '../common/department-scope';
import { CaseSeverity, CaseStatus, ReportStatus, Role } from '../common/enums';
import {
  FINAL_REPORT_STATUSES,
  OPEN_CASE_STATUSES,
  UNTRIAGED_REPORT_STATUSES,
} from '../common/lifecycle';
import { limitToReports, reportAccessParams, reportAccessSql } from '../common/report-access';
import { MANAGER_ROLES, isDepartmentRole, isStaff } from '../common/roles';
import { ACTION_LABEL } from '../common/timeline';
import { AuthUser } from '../common/types';
import { namedQuery } from '../common/utils/named-query';
import { isWorkloadSql } from '../common/workload';
import { ReportAssignment } from '../reports/entities/report-assignment.entity';
import { ReportStatusHistory } from '../reports/entities/report-status-history.entity';
import { Report } from '../reports/entities/report.entity';

/** Read-only aggregation queries (withdrawn reports are excluded everywhere). */
@Injectable()
export class DashboardService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly analytics: AnalyticsService,
    private readonly officerStats: OfficerStatsService,
    private readonly audit: AuditService,
  ) {}

  async summary(user: AuthUser) {
    return isStaff(user.role) ? this.staffSummary(user) : this.reporterSummary(user);
  }

  /** Staff: the reports they may open. Reporters: their own reports. */
  private async countsByStatus(user: AuthUser) {
    const qb = this.dataSource
      .getRepository(Report)
      .createQueryBuilder('r')
      .select('r.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(r.amountLost), 0)', 'loss')
      .groupBy('r.status');
    if (isStaff(user.role)) limitToReports(qb, 'r', user);
    else qb.andWhere('r.reporterId = :me', { me: user.id });
    const rows: { status: ReportStatus; count: string; loss: string }[] = await qb.getRawMany();
    const counts = Object.fromEntries(Object.values(ReportStatus).map((s) => [s, 0])) as Record<
      ReportStatus,
      number
    >;
    let total = 0;
    let totalLoss = 0;
    rows.forEach((r) => {
      counts[r.status] = Number(r.count);
      total += Number(r.count);
      totalLoss += Number(r.loss);
    });
    return { counts, total, totalLoss };
  }

  private async staffSummary(user: AuthUser) {
    const { counts, total, totalLoss } = await this.countsByStatus(user);
    const newlyFlagged = await limitToReports(
      this.dataSource
        .getRepository(Report)
        .createQueryBuilder('r')
        .leftJoinAndSelect('r.scamType', 'st')
        .where('r.flagged')
        .andWhere('r.status IN (:...waiting)', { waiting: UNTRIAGED_REPORT_STATUSES })
        .orderBy('r.createdAt', 'DESC')
        .take(6),
      'r',
      user,
    ).getMany();
    // "toAssign" and "escalated" are the manual assignment queue of this user (GET /reports/unassigned),
    // "headReviews" the officers who wait for an answer. An admin manages every department.
    const managed = user.role === Role.ADMIN ? 'TRUE' : 'r."departmentId" = ANY(:managedIds)';
    const waiting = 'r.status::text = ANY(:waiting)';
    const [numbers] = await namedQuery<Record<string, number>>(
      this.dataSource,
      `SELECT count(*) FILTER (WHERE r.flagged)::int AS flagged,
              count(*) FILTER (WHERE r.flagged AND ${waiting})::int AS "newlyFlagged",
              count(*) FILTER (WHERE r."assignedOfficerId" IS NULL AND ${waiting})::int AS unassigned,
              count(*) FILTER (WHERE r."assignedOfficerId" IS NULL AND ${waiting} AND ${managed})::int AS "toAssign",
              count(*) FILTER (WHERE r."assignedOfficerId" IS NULL AND ${waiting} AND ${managed}
                                 AND r."escalatedAt" IS NOT NULL)::int AS escalated,
              count(*) FILTER (WHERE r."headReviewAt" IS NOT NULL AND ${managed})::int AS "headReviews",
              count(*) FILTER (WHERE r."assignedOfficerId" = :myId AND r."resolvedAt" IS NULL)::int AS "assignedToMe"
         FROM reports r
        WHERE r."deletedAt" IS NULL AND ${reportAccessSql('r', user)}`,
      { ...reportAccessParams(user), waiting: UNTRIAGED_REPORT_STATUSES },
    );

    const severityRows: { severity: CaseSeverity; count: string }[] = await limitToDepartments(
      this.dataSource
        .getRepository(Case)
        .createQueryBuilder('c')
        .select('c.severity', 'severity')
        .addSelect('COUNT(*)', 'count')
        .where('c.status IN (:...open)', { open: OPEN_CASE_STATUSES })
        .groupBy('c.severity'),
      'c.departmentId',
      user,
    ).getRawMany();
    const openCasesBySeverity = Object.fromEntries(
      Object.values(CaseSeverity).map((s) => [s, 0]),
    ) as Record<CaseSeverity, number>;
    severityRows.forEach((r) => (openCasesBySeverity[r.severity] = Number(r.count)));

    const caseStatusRows: { status: CaseStatus; count: string }[] = await limitToDepartments(
      this.dataSource
        .getRepository(Case)
        .createQueryBuilder('c')
        .select('c.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .groupBy('c.status'),
      'c.departmentId',
      user,
    ).getRawMany();
    const casesByStatus = Object.fromEntries(
      Object.values(CaseStatus).map((s) => [s, 0]),
    ) as Record<CaseStatus, number>;
    caseStatusRows.forEach((r) => (casesByStatus[r.status] = Number(r.count)));

    const recentActivity = await this.audit.latest(user, 8);

    return {
      role: user.role,
      reports: {
        total,
        byStatus: counts,
        ...numbers,
        totalLoss,
      },
      myWork: isDepartmentRole(user.role) ? await this.myWork(user) : null,
      management: MANAGER_ROLES.includes(user.role) ? await this.management(user) : null,
      cases: {
        open: Object.values(openCasesBySeverity).reduce((a, b) => a + b, 0),
        openBySeverity: openCasesBySeverity,
        byStatus: casesByStatus,
      },
      newlyFlaggedReports: newlyFlagged.map((r) => ({
        id: r.id,
        referenceNo: r.referenceNo,
        title: r.title,
        status: r.status,
        matchScore: r.matchScore,
        amountLost: r.amountLost,
        scamType: r.scamType?.name ?? null,
        createdAt: r.createdAt,
      })),
      recentActivity: recentActivity.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entityType,
        summary: a.summary,
        actor: a.actor?.fullName ?? 'System',
        createdAt: a.createdAt,
      })),
    };
  }

  /**
   * What a head or admin supervises: the departments they head, or all of them. The definitions are
   * the ones of the analytics screen, so both screens show the same numbers.
   */
  private async management(user: AuthUser) {
    const filter = analyticsFilter({}, user);
    const first = { page: 1, limit: 1 };
    const isAdmin = user.role === Role.ADMIN;
    const [reports, periods, busiest, officers, activeOfficers, [cases], people, [departments]] =
      await Promise.all([
        this.analytics.reportTotals(filter),
        this.analytics.recent(filter),
        this.officerStats.workers(filter, { page: 1, limit: 8, sort: '-workload' }),
        this.officerStats.accounts(filter, first),
        this.officerStats.accounts(filter, { ...first, isActive: true }),
        namedQuery<{ total: number; active: number; resolved: number }>(
          this.dataSource,
          `SELECT count(*)::int AS total,
                  (count(*) FILTER (WHERE c.status::text = ANY(:openCases)))::int AS active,
                  (count(*) FILTER (WHERE c.status::text <> ALL(:openCases)))::int AS resolved
             FROM cases c WHERE ${isAdmin ? 'TRUE' : 'c."departmentId" = ANY(:scope)'}`,
          { openCases: OPEN_CASE_STATUSES, scope: filter.scope },
        ),
        isAdmin ? this.accountsPerRole() : null,
        isAdmin
          ? namedQuery<{ total: number; active: number }>(
              this.dataSource,
              `SELECT count(*)::int AS total, (count(*) FILTER (WHERE "isActive"))::int AS active FROM departments`,
              {},
            )
          : [null],
      ]);
    return {
      reports,
      cases,
      /** Submitted and closed reports, this week and month and the ones before. */
      periods,
      officers: { total: officers.total, active: activeOfficers.total },
      workloads: busiest.items.map((o) => ({
        id: o.id,
        fullName: o.fullName,
        role: o.role,
        isActive: o.isActive,
        workload: o.workload,
        active: o.active,
        resolved: o.resolved,
      })),
      /** Admins only: accounts per role and departments, all and active. */
      people,
      departments,
    };
  }

  private async accountsPerRole(): Promise<Record<Role, { total: number; active: number }>> {
    const rows = await namedQuery<{ role: Role; total: number; active: number }>(
      this.dataSource,
      `SELECT role, count(*)::int AS total, (count(*) FILTER (WHERE "isActive"))::int AS active
         FROM users GROUP BY role`,
      {},
    );
    const none = { total: 0, active: 0 };
    const of = (role: Role) => {
      const { total, active } = rows.find((r) => r.role === role) ?? none;
      return { total, active };
    };
    return Object.fromEntries(Object.values(Role).map((role) => [role, of(role)])) as Record<
      Role,
      { total: number; active: number }
    >;
  }

  /**
   * The own work of an officer or head: reports assigned to them and cases they lead. The open reports
   * are the new ones (not started yet) plus the ones in progress. "current" is the number that
   * automatic assignment compares, so the officer can see why they do or do not get the next report.
   */
  private async myWork(user: AuthUser) {
    const mine = `r."assignedOfficerId" = :myId AND r."departmentId" = ANY(:memberIds) AND r."deletedAt" IS NULL`;
    const params = {
      ...reportAccessParams(user),
      finished: FINAL_REPORT_STATUSES,
      openCases: OPEN_CASE_STATUSES,
    };
    const [[reports], [cases], newest] = await Promise.all([
      namedQuery<Record<string, number>>(
        this.dataSource,
        `SELECT count(*)::int AS total,
                count(*) FILTER (WHERE r.status::text <> ALL(:finished))::int AS open,
                count(*) FILTER (WHERE r.status = 'SUBMITTED')::int AS "newlyAssigned",
                count(*) FILTER (WHERE r.status IN ('UNDER_REVIEW', 'LINKED'))::int AS "inProgress",
                count(*) FILTER (WHERE r.status = 'CLOSED')::int AS resolved,
                count(*) FILTER (WHERE r.status = 'REJECTED')::int AS rejected,
                count(*) FILTER (WHERE r.flagged AND r.status::text <> ALL(:finished))::int AS flagged,
                count(*) FILTER (WHERE ${isWorkloadSql('r', 'c')})::int AS current
           FROM reports r LEFT JOIN cases c ON c.id = r."caseId"
          WHERE ${mine}`,
        params,
      ),
      namedQuery<Record<string, number>>(
        this.dataSource,
        `SELECT count(*) FILTER (WHERE c.status::text = ANY(:openCases))::int AS active,
                count(*) FILTER (WHERE c.status::text <> ALL(:openCases))::int AS resolved
           FROM cases c
          WHERE c."assignedOfficerId" = :myId AND c."departmentId" = ANY(:memberIds)`,
        params,
      ),
      this.dataSource
        .getRepository(Report)
        .createQueryBuilder('r')
        .leftJoinAndSelect('r.scamType', 'st')
        .where(mine, params)
        .andWhere('r.status = :submitted', { submitted: ReportStatus.SUBMITTED })
        .orderBy('r.assignedAt', 'DESC')
        .take(6)
        .getMany(),
    ]);
    return {
      reports,
      cases,
      newlyAssignedReports: newest.map((r) => ({
        id: r.id,
        referenceNo: r.referenceNo,
        title: r.title,
        flagged: r.flagged,
        matchScore: r.matchScore,
        matchLevel: r.matchLevel,
        amountLost: r.amountLost,
        scamType: r.scamType?.name ?? null,
        assignedAt: r.assignedAt,
      })),
    };
  }

  private async reporterSummary(user: AuthUser) {
    const { counts, total, totalLoss } = await this.countsByStatus(user);
    const mine = await this.dataSource.getRepository(Report).find({
      where: { reporterId: user.id },
      relations: { scamType: true },
      order: { createdAt: 'DESC' },
    });
    const byId = new Map(mine.map((r) => [r.id, r]));
    const updates: {
      at: Date;
      reportId: string;
      referenceNo: string;
      title: string;
      text: string;
    }[] = [];

    if (mine.length) {
      const history = await this.dataSource.getRepository(ReportStatusHistory).find({
        where: { reportId: In(mine.map((r) => r.id)) },
        order: { createdAt: 'DESC' },
        take: 30,
      });
      for (const { reportId, newStatus, createdAt } of history) {
        const report = byId.get(reportId);
        if (!report) continue;
        let text = `Status changed to ${newStatus.replace('_', ' ').toLowerCase()}`;
        if (newStatus === ReportStatus.SUBMITTED) text = 'You submitted this report';
        if (newStatus === ReportStatus.LINKED) text = 'Linked to an investigation case';
        updates.push({
          at: createdAt,
          reportId,
          referenceNo: report.referenceNo,
          title: report.title,
          text,
        });
      }
      const assignments = await this.dataSource.getRepository(ReportAssignment).find({
        where: { reportId: In(mine.map((r) => r.id)) },
        order: { assignedAt: 'DESC' },
        take: 30,
      });
      for (const { reportId, assignedAt } of assignments) {
        const report = byId.get(reportId);
        if (!report) continue;
        const { referenceNo, title } = report;
        const text = 'Assigned to a case officer'; // never the name
        updates.push({ at: assignedAt, reportId, referenceNo, title, text });
      }
      const caseIds = [...new Set(mine.map((r) => r.caseId).filter((id): id is string => !!id))];
      if (caseIds.length) {
        const actions = await this.dataSource.getRepository(CaseAction).find({
          where: { caseId: In(caseIds), visibleToReporter: true },
          order: { createdAt: 'DESC' },
          take: 20,
        });
        for (const action of actions) {
          for (const report of mine.filter((r) => r.caseId === action.caseId)) {
            updates.push({
              at: action.createdAt,
              reportId: report.id,
              referenceNo: report.referenceNo,
              title: report.title,
              text: `${ACTION_LABEL[action.type]} (${action.status})`,
            });
          }
        }
      }
    }
    updates.sort((a, b) => b.at.getTime() - a.at.getTime());
    return {
      role: Role.REPORTER,
      reports: {
        total,
        byStatus: counts,
        totalLoss,
        // "Under investigation" is the part of the open reports that somebody is working on.
        open: counts.SUBMITTED + counts.UNDER_REVIEW + counts.LINKED,
        underInvestigation: counts.UNDER_REVIEW + counts.LINKED,
        resolved: counts.CLOSED,
        rejected: counts.REJECTED,
      },
      recentReports: mine.slice(0, 5).map((r) => ({
        id: r.id,
        referenceNo: r.referenceNo,
        title: r.title,
        status: r.status,
        scamType: r.scamType?.name ?? null,
        createdAt: r.createdAt,
      })),
      latestUpdates: updates.slice(0, 8),
    };
  }

  /** Totals of the user's departments. The full value of a detail is null for people who may not read it. */
  async hotspots(user: AuthUser, minReports = 3, weeks = 8) {
    const departmentIds = departmentIdsOf(user); // null = all departments
    const repeatedIndicators = await namedQuery<Record<string, string>>(
      this.dataSource,
      `SELECT i.id, i.type, i."maskedValue",
              CASE WHEN bool_or(${reportAccessSql('r', user)}) THEN i."normalizedValue" END AS value,
              COUNT(DISTINCT r.id)::int AS "reportCount",
              COUNT(DISTINCT r."reporterId")::int AS "reporterCount",
              COALESCE(SUM(r."amountLost"), 0)::float AS "totalLoss",
              MAX(r."createdAt") AS "lastSeen"
         FROM indicators i
         JOIN report_indicators ri ON ri."indicatorId" = i.id
         JOIN reports r ON r.id = ri."reportId" AND r."deletedAt" IS NULL
        WHERE :departmentIds::uuid[] IS NULL OR r."departmentId" = ANY(:departmentIds::uuid[])
        GROUP BY i.id
       HAVING COUNT(DISTINCT r.id) >= :minReports
        ORDER BY "reportCount" DESC, "totalLoss" DESC
        LIMIT 15`,
      { ...reportAccessParams(user), minReports, departmentIds },
    );

    const trendRows: { week: string; scamType: string; count: number }[] =
      await this.dataSource.query(
        `SELECT to_char(date_trunc('week', r."createdAt"), 'YYYY-MM-DD') AS week, st.name AS "scamType", COUNT(*)::int AS count
         FROM reports r
         JOIN scam_types st ON st.id = r."scamTypeId"
        WHERE r."deletedAt" IS NULL
          AND ($2::uuid[] IS NULL OR r."departmentId" = ANY($2::uuid[]))
          AND r."createdAt" >= date_trunc('week', now()) - (($1::int - 1) * INTERVAL '1 week')
        GROUP BY 1, 2
        ORDER BY 1`,
        [weeks, departmentIds],
      );
    // The list of weeks comes from the database as well. Made here in UTC, it missed the current week
    // for the first hours of a Monday wherever the database uses a time zone east of UTC.
    const weekRows: { week: string }[] = await this.dataSource.query(
      `SELECT to_char(w, 'YYYY-MM-DD') AS week
         FROM generate_series(date_trunc('week', now()) - ($1::int - 1) * INTERVAL '1 week',
                              date_trunc('week', now()), INTERVAL '1 week') w
        ORDER BY 1`,
      [weeks],
    );
    const weekLabels = weekRows.map((r) => r.week);
    const types = [...new Set(trendRows.map((r) => r.scamType))].sort();
    const series = types.map((type) => ({
      scamType: type,
      counts: weekLabels.map(
        (w) => trendRows.find((r) => r.week === w && r.scamType === type)?.count ?? 0,
      ),
    }));

    const lossByScamType: { scamType: string; reportCount: number; totalLoss: number }[] =
      await this.dataSource.query(
        `SELECT st.name AS "scamType", COUNT(r.id)::int AS "reportCount", COALESCE(SUM(r."amountLost"), 0)::float AS "totalLoss"
         FROM scam_types st
         LEFT JOIN reports r ON r."scamTypeId" = st.id AND r."deletedAt" IS NULL
              AND ($1::uuid[] IS NULL OR r."departmentId" = ANY($1::uuid[]))
        GROUP BY st.name
        ORDER BY "totalLoss" DESC, st.name`,
        [departmentIds],
      );

    return {
      minReports,
      repeatedIndicators,
      weeklyTrend: { weeks: weekLabels, series },
      lossByScamType,
    };
  }
}
