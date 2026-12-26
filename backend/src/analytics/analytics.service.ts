import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CaseSeverity, CaseStatus, IndicatorType, ReportStatus } from '../common/enums';
import {
  FINAL_REPORT_STATUSES,
  OPEN_CASE_STATUSES,
  UNTRIAGED_REPORT_STATUSES,
} from '../common/lifecycle';
import { namedQuery } from '../common/utils/named-query';
import { isWorkloadSql } from '../common/workload';
import { AnalyticsFilter, betweenSql, casesSql, reportsSql, scopeSql } from './analytics-filter';
import { AnalyticsPeriod } from './dto/analytics-query.dto';
import { averageHoursSql, isResolvedSql, resolutionRateSql } from './rates';

export interface ReportTotals {
  total: number;
  open: number;
  newReports: number;
  inProgress: number;
  unassigned: number;
  resolved: number;
  rejected: number;
  flagged: number;
  totalLoss: number;
  resolutionRate: number | null;
  averageResolutionHours: number | null;
}

export interface DepartmentRow {
  id: string;
  name: string;
  isActive: boolean;
  isOther: boolean;
  total: number;
  open: number;
  unassigned: number;
  resolved: number;
  rejected: number;
  totalLoss: number;
  resolutionRate: number | null;
  averageResolutionHours: number | null;
  activeCases: number;
  resolvedCases: number;
  /** Active accounts, whatever the filters say. */
  officers: number;
  /** Reports in work now (rule of automatic assignment), whatever the filters say. */
  workload: number;
}

export interface SeriesPoint {
  /** First day of the week (Monday) or month. */
  start: string;
  created: number;
  resolved: number;
}

/** `few`: without a start date the chart shows at least this much; `most`: and never more than this. */
const STEPS = {
  [AnalyticsPeriod.WEEK]: { unit: 'week', step: '1 week', few: '7 weeks', most: '119 weeks' },
  [AnalyticsPeriod.MONTH]: { unit: 'month', step: '1 month', few: '5 months', most: '119 months' },
};
const MOST_PERIODS = 120;
const DAYS = { [AnalyticsPeriod.WEEK]: 7, [AnalyticsPeriod.MONTH]: 28 };

/** Aggregation queries for the analytics screen. Scope and filters: analytics-filter.ts. */
@Injectable()
export class AnalyticsService {
  constructor(private readonly dataSource: DataSource) {}

  // ------------------------------------------------------------------ reports
  async reports(f: AnalyticsFilter, period: AnalyticsPeriod) {
    const [totals, byStatus, byDepartment, byScamType, series] = await Promise.all([
      this.reportTotals(f),
      this.countBy(Object.values(ReportStatus), 'r.status', 'reports r', this.submitted(f), f),
      this.query<{ id: string; name: string; count: number }>(
        `SELECT d.id, d.name, count(*)::int AS count
           FROM reports r JOIN departments d ON d.id = r."departmentId"
          WHERE ${this.submitted(f)} GROUP BY d.id ORDER BY count DESC, d.name`,
        f,
      ),
      this.query<{ id: string; name: string; count: number }>(
        `SELECT t.id, t.name, count(*)::int AS count
           FROM reports r JOIN scam_types t ON t.id = r."scamTypeId"
          WHERE ${this.submitted(f)} GROUP BY t.id ORDER BY count DESC, t.name`,
        f,
      ),
      this.series(f, period, {
        from: 'reports r',
        where: reportsSql(f),
        created: 'r."createdAt"',
        // Rejected reports have an end date too, but they are not resolved.
        resolved: 'r."resolvedAt"',
        isResolved: isResolvedSql('r'),
      }),
    ]);
    return { period, totals, byStatus, byDepartment, byScamType, series };
  }

  async reportTotals(f: AnalyticsFilter): Promise<ReportTotals> {
    const [totals] = await this.query<ReportTotals>(
      `SELECT count(*)::int AS total,
              (count(*) FILTER (WHERE r.status::text <> ALL(:final)))::int AS open,
              (count(*) FILTER (WHERE r.status = 'SUBMITTED'))::int AS "newReports",
              (count(*) FILTER (WHERE r.status IN ('UNDER_REVIEW', 'LINKED')))::int AS "inProgress",
              (count(*) FILTER (WHERE r."assignedOfficerId" IS NULL
                                  AND r.status::text = ANY(:untriaged)))::int AS unassigned,
              (count(*) FILTER (WHERE ${isResolvedSql('r')}))::int AS resolved,
              (count(*) FILTER (WHERE r.status = 'REJECTED'))::int AS rejected,
              (count(*) FILTER (WHERE r.flagged))::int AS flagged,
              COALESCE(sum(r."amountLost"), 0)::float AS "totalLoss",
              ${resolutionRateSql('r')} AS "resolutionRate",
              ${averageHoursSql('r', 'createdAt')} AS "averageResolutionHours"
         FROM reports r WHERE ${this.submitted(f)}`,
      f,
    );
    return totals;
  }

  /** Submitted and closed reports of this and the previous week and month, for the dashboards. */
  async recent(f: AnalyticsFilter) {
    const count = (column: string, unit: string, back: number, only = 'TRUE') =>
      `(count(*) FILTER (WHERE ${only}
          AND ${column} >= date_trunc('${unit}', now()) - ${back} * interval '1 ${unit}'
          AND ${column} < date_trunc('${unit}', now()) - ${back - 1} * interval '1 ${unit}'))::int`;
    const both = (unit: string, back: number) =>
      `json_build_object('created', ${count('r."createdAt"', unit, back)},
                         'resolved', ${count('r."resolvedAt"', unit, back, isResolvedSql('r'))})`;
    const [row] = await this.query<Record<string, { created: number; resolved: number }>>(
      `SELECT ${both('week', 0)} AS "thisWeek", ${both('week', 1)} AS "lastWeek",
              ${both('month', 0)} AS "thisMonth", ${both('month', 1)} AS "lastMonth"
         FROM reports r WHERE ${reportsSql(f)}`,
      f,
    );
    return row;
  }

  // ------------------------------------------------------------------ cases
  async cases(f: AnalyticsFilter, period: AnalyticsPeriod) {
    const opened = `${casesSql(f)} AND ${betweenSql('c."createdAt"', f)}`;
    const [byStatus, severities, [duration], series] = await Promise.all([
      this.countBy(Object.values(CaseStatus), 'c.status', 'cases c', opened, f),
      this.query<{ severity: CaseSeverity; active: number; finished: number }>(
        `SELECT c.severity,
                (count(*) FILTER (WHERE c.status::text = ANY(:openCases)))::int AS active,
                (count(*) FILTER (WHERE c.status::text <> ALL(:openCases)))::int AS finished
           FROM cases c WHERE ${opened} GROUP BY 1`,
        f,
      ),
      this.query<{ hours: number | null }>(
        `SELECT round((avg(extract(epoch FROM c."resolvedAt" - c."createdAt")) / 3600)::numeric, 1)::float AS hours
           FROM cases c WHERE ${opened}`,
        f,
      ),
      this.series(f, period, {
        from: 'cases c',
        where: casesSql(f),
        created: 'c."createdAt"',
        resolved: 'c."resolvedAt"',
        isResolved: 'TRUE', // only resolved and closed cases have this date
      }),
    ]);
    const bySeverity = Object.values(CaseSeverity).map((severity) => {
      const row = severities.find((s) => s.severity === severity);
      const { active, finished } = row ?? { active: 0, finished: 0 };
      return { severity, active, finished, total: active + finished };
    });
    const sum = (key: 'active' | 'finished') => bySeverity.reduce((n, s) => n + s[key], 0);
    return {
      period,
      totals: {
        total: sum('active') + sum('finished'),
        active: sum('active'),
        resolved: sum('finished'),
        averageResolutionHours: duration.hours,
      },
      byStatus,
      bySeverity,
      series,
    };
  }

  // ------------------------------------------------------------------ departments
  /** One row per department in the scope, also those without reports. */
  departments(f: AnalyticsFilter) {
    return this.query<DepartmentRow>(
      `SELECT d.id, d.name, d."isActive", d."isOther",
              COALESCE(r.total, 0) AS total, COALESCE(r.open, 0) AS open,
              COALESCE(r.unassigned, 0) AS unassigned, COALESCE(r.resolved, 0) AS resolved,
              COALESCE(r.rejected, 0) AS rejected, COALESCE(r."totalLoss", 0) AS "totalLoss",
              r."resolutionRate", r."averageResolutionHours",
              COALESCE(c.active, 0) AS "activeCases", COALESCE(c.finished, 0) AS "resolvedCases",
              COALESCE(m.officers, 0) AS officers, COALESCE(w.workload, 0) AS workload
         FROM departments d
         LEFT JOIN (
           SELECT r."departmentId" AS id, count(*)::int AS total,
                  (count(*) FILTER (WHERE r.status::text <> ALL(:final)))::int AS open,
                  (count(*) FILTER (WHERE r."assignedOfficerId" IS NULL
                                      AND r.status::text = ANY(:untriaged)))::int AS unassigned,
                  (count(*) FILTER (WHERE ${isResolvedSql('r')}))::int AS resolved,
                  (count(*) FILTER (WHERE r.status = 'REJECTED'))::int AS rejected,
                  sum(r."amountLost")::float AS "totalLoss",
                  ${resolutionRateSql('r')} AS "resolutionRate",
                  ${averageHoursSql('r', 'createdAt')} AS "averageResolutionHours"
             FROM reports r WHERE ${this.submitted(f)} GROUP BY 1) r ON r.id = d.id
         LEFT JOIN (
           SELECT c."departmentId" AS id,
                  (count(*) FILTER (WHERE c.status::text = ANY(:openCases)))::int AS active,
                  (count(*) FILTER (WHERE c.status::text <> ALL(:openCases)))::int AS finished
             FROM cases c WHERE ${casesSql(f)} AND ${betweenSql('c."createdAt"', f)} GROUP BY 1) c ON c.id = d.id
         LEFT JOIN (
           SELECT m."departmentId" AS id, count(*)::int AS officers
             FROM department_memberships m JOIN users u ON u.id = m."userId"
            WHERE m."isActive" AND u."isActive" AND m."membershipRole" = 'OFFICER' GROUP BY 1) m ON m.id = d.id
         LEFT JOIN (
           SELECT r."departmentId" AS id, count(*)::int AS workload
             FROM reports r LEFT JOIN cases c ON c.id = r."caseId"
            WHERE r."deletedAt" IS NULL AND r."assignedOfficerId" IS NOT NULL AND ${isWorkloadSql('r', 'c')}
            GROUP BY 1) w ON w.id = d.id
        WHERE ${f.scope ? 'd.id = ANY(:scope::uuid[])' : 'TRUE'}
          AND ${f.departmentId ? 'd.id = :departmentId' : `(d."isActive" OR r.total > 0)`}
        ORDER BY total DESC, d.name`,
      f,
    );
  }

  // ------------------------------------------------------------------ details and losses
  /** Phone numbers, accounts and websites that occur in most reports. Always masked. */
  indicators(f: AnalyticsFilter, limit: number) {
    return this.query<{
      id: string;
      type: IndicatorType;
      maskedValue: string;
      reportCount: number;
      totalLoss: number;
    }>(
      `SELECT i.id, i.type, i."maskedValue", count(*)::int AS "reportCount",
              COALESCE(sum(r."amountLost"), 0)::float AS "totalLoss"
         FROM indicators i
         JOIN report_indicators ri ON ri."indicatorId" = i.id
         JOIN reports r ON r.id = ri."reportId"
        WHERE ${this.submitted(f)} AND r.status <> 'REJECTED'
        GROUP BY i.id
       HAVING count(*) > 1
        ORDER BY "reportCount" DESC, "totalLoss" DESC, i.id
        LIMIT :limit`,
      f,
      { limit },
    );
  }

  async losses(f: AnalyticsFilter) {
    const [[totals], byScamType] = await Promise.all([
      this.query<{ totalLoss: number; reportsWithLoss: number; averageLoss: number | null }>(
        `SELECT COALESCE(sum(r."amountLost"), 0)::float AS "totalLoss",
                (count(*) FILTER (WHERE r."amountLost" > 0))::int AS "reportsWithLoss",
                round(avg(r."amountLost") FILTER (WHERE r."amountLost" > 0), 2)::float AS "averageLoss"
           FROM reports r WHERE ${this.submitted(f)}`,
        f,
      ),
      this.query<{ id: string; name: string; reportCount: number; totalLoss: number }>(
        `SELECT t.id, t.name, count(*)::int AS "reportCount", sum(r."amountLost")::float AS "totalLoss"
           FROM reports r JOIN scam_types t ON t.id = r."scamTypeId"
          WHERE ${this.submitted(f)} GROUP BY t.id ORDER BY "totalLoss" DESC, t.name`,
        f,
      ),
    ]);
    return { ...totals, byScamType };
  }

  // ------------------------------------------------------------------ helpers
  /** The reports of the selection, by the day they were submitted. */
  private submitted(f: AnalyticsFilter): string {
    return `${reportsSql(f)} AND ${betweenSql('r."createdAt"', f)}`;
  }

  private query<T>(sql: string, f: AnalyticsFilter, extra: Record<string, unknown> = {}) {
    return namedQuery<T>(this.dataSource, sql, {
      ...f,
      final: FINAL_REPORT_STATUSES,
      untriaged: UNTRIAGED_REPORT_STATUSES,
      openCases: OPEN_CASE_STATUSES,
      ...extra,
    });
  }

  /** { STATUS: count } with every status, also those with 0. */
  private async countBy<K extends string>(
    keys: K[],
    column: string,
    from: string,
    where: string,
    f: AnalyticsFilter,
  ): Promise<Record<K, number>> {
    const rows = await this.query<{ key: K; count: number }>(
      `SELECT ${column} AS key, count(*)::int AS count FROM ${from} WHERE ${where} GROUP BY 1`,
      f,
    );
    const counts = new Map(rows.map((r) => [r.key, r.count]));
    return Object.fromEntries(keys.map((k) => [k, counts.get(k) ?? 0])) as Record<K, number>;
  }

  /**
   * Created and resolved per week or month. PostgreSQL makes the list of periods, so weeks without
   * data are 0 and not missing, and all dates use the same time zone. Without a start date the chart
   * starts at the first record the user may see, which is the same for reports and cases.
   */
  private series(
    f: AnalyticsFilter,
    period: AnalyticsPeriod,
    source: { from: string; where: string; created: string; resolved: string; isResolved: string },
  ): Promise<SeriesPoint[]> {
    this.assertNotTooLong(f, period);
    const { unit, step, few, most } = STEPS[period];
    const perPeriod = (column: string, only: string) =>
      `SELECT date_trunc('${unit}', ${column})::date AS start, count(*)::int AS n
         FROM ${source.from} WHERE ${source.where} AND ${only} AND ${betweenSql(column, f)} GROUP BY 1`;
    const first = `(SELECT least((SELECT min(r."createdAt") FROM reports r WHERE ${scopeSql('r', f)}),
                                 (SELECT min(c."createdAt") FROM cases c WHERE ${scopeSql('c', f)})))`;
    return this.query<SeriesPoint>(
      `WITH edge AS (
         SELECT date_trunc('${unit}', ${f.to ? 'least(:to::date, current_date)' : 'current_date'}::timestamp) AS last,
                date_trunc('${unit}', ${f.from ? ':from::date' : `COALESCE(${first}, now())`}::timestamp) AS first
       ), periods AS (
         SELECT p::date AS start
           FROM edge, generate_series(
             ${f.from ? 'first' : `greatest(least(first, last - interval '${few}'), last - interval '${most}')`},
             last, interval '${step}') p
       ), created AS (${perPeriod(source.created, 'TRUE')}),
          resolved AS (${perPeriod(source.resolved, source.isResolved)})
       SELECT to_char(p.start, 'YYYY-MM-DD') AS start,
              COALESCE(created.n, 0) AS created, COALESCE(resolved.n, 0) AS resolved
         FROM periods p LEFT JOIN created USING (start) LEFT JOIN resolved USING (start)
        ORDER BY 1`,
      f,
    );
  }

  /** A chosen range is never cut off silently. */
  private assertNotTooLong(f: AnalyticsFilter, period: AnalyticsPeriod): void {
    if (!f.from) return;
    const days = (Date.parse(f.to ?? new Date().toISOString()) - Date.parse(f.from)) / 86_400_000;
    if (days / DAYS[period] > MOST_PERIODS) {
      const advice = period === AnalyticsPeriod.WEEK ? ', or show months' : '';
      throw new BadRequestException([
        `from: Choose at most ${period === AnalyticsPeriod.WEEK ? '2' : '9'} years${advice}`,
      ]);
    }
  }
}
