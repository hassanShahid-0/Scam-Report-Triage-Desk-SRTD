import { ReportStatus } from '../common/enums';

/*
 * Two figures that appear in many places, defined once (constants only, no user input):
 *  - Resolution rate: closed reports as a percentage of ALL reports, so waiting and rejected reports
 *    lower it. Rejected and withdrawn reports are never successes. Null when there are no reports.
 *  - Average resolution time: only closed reports, in hours. For an officer it starts when they got
 *    the report, for a department when the report was submitted.
 */

export const isResolvedSql = (r: string): string => `${r}.status = '${ReportStatus.CLOSED}'`;

export const resolutionRateSql = (r: string): string =>
  `round(100.0 * count(*) FILTER (WHERE ${isResolvedSql(r)}) / NULLIF(count(*), 0), 1)::float`;

export const averageHoursSql = (r: string, startColumn: 'createdAt' | 'assignedAt'): string =>
  `round((avg(extract(epoch FROM ${r}."resolvedAt" - ${r}."${startColumn}"))
     FILTER (WHERE ${isResolvedSql(r)}) / 3600)::numeric, 1)::float`;
