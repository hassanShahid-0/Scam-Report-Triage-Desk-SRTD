import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { departmentIdsOf, managedDepartmentIds } from '../common/department-scope';
import { CaseSeverity, CaseStatus, ReportStatus, Role } from '../common/enums';
import { AuthUser } from '../common/types';

/*
 * The scope and the filters of all statistics, in one place, as SQL conditions:
 *  - Scope: admins all departments, heads the departments they head, officers the totals of their own
 *    departments. Withdrawn reports never count.
 *  - Every filter applies to every number. A filter about cases limits reports to those in such a
 *    case, and a filter about reports limits cases to those that contain such a report.
 *  - The dates limit what was submitted (or opened) in that time. Only "resolved per week/month" uses
 *    the closing date, because it answers another question.
 */

export interface AnalyticsFilter {
  /** Departments whose numbers the user may see; null = all. */
  scope: string[] | null;
  departmentId?: string;
  scamTypeId?: string;
  officerId?: string;
  reportStatus?: ReportStatus[];
  caseStatus?: CaseStatus[];
  severity?: CaseSeverity[];
  /** Calendar days (YYYY-MM-DD) in the time zone of the database, both included. */
  from?: string;
  to?: string;
}

/** Heads supervise only the departments they head, even if they are an officer in another one. */
export function analyticsScope(user: AuthUser): string[] | null {
  return user.role === Role.HEAD ? managedDepartmentIds(user) : departmentIdsOf(user);
}

/** Checks the filters against the rights of the user. */
export function analyticsFilter(
  query: Omit<AnalyticsFilter, 'scope'>,
  user: AuthUser,
): AnalyticsFilter {
  const scope = analyticsScope(user);
  if (query.departmentId && scope && !scope.includes(query.departmentId)) {
    throw new ForbiddenException('You can only see the numbers of your own departments');
  }
  if (query.officerId && user.role === Role.OFFICER && query.officerId !== user.id) {
    throw new ForbiddenException('Only heads can see the numbers of another officer');
  }
  if (query.from && query.to && query.from > query.to) {
    throw new BadRequestException(['from: The first day must not be after the last day']);
  }
  const { departmentId, scamTypeId, officerId, from, to } = query;
  const some = <T>(values?: T[]) => (values?.length ? values : undefined);
  return {
    scope,
    departmentId,
    scamTypeId,
    officerId,
    from,
    to,
    reportStatus: some(query.reportStatus),
    caseStatus: some(query.caseStatus),
    severity: some(query.severity),
  };
}

/** Only the departments the user may see: the condition without any filter. */
export function scopeSql(alias: string, f: AnalyticsFilter): string {
  return f.scope ? `${alias}."departmentId" = ANY(:scope::uuid[])` : 'TRUE';
}

/** Dates are compared as days of the session time zone, the same one that date_trunc() uses. */
export function betweenSql(column: string, f: Pick<AnalyticsFilter, 'from' | 'to'>): string {
  const parts = [];
  if (f.from) parts.push(`${column} >= :from::date`);
  if (f.to) parts.push(`${column} < :to::date + 1`);
  return parts.join(' AND ') || 'TRUE';
}

/** Conditions of a report `r`, without the dates. */
export function reportsSql(f: AnalyticsFilter, r = 'r'): string {
  const parts = [`${r}."deletedAt" IS NULL`, scopeSql(r, f)];
  if (f.departmentId) parts.push(`${r}."departmentId" = :departmentId`);
  if (f.scamTypeId) parts.push(`${r}."scamTypeId" = :scamTypeId`);
  if (f.officerId) parts.push(`${r}."assignedOfficerId" = :officerId`);
  if (f.reportStatus) parts.push(`${r}.status::text = ANY(:reportStatus)`);
  if (f.caseStatus || f.severity) {
    const inCase = [`fc.id = ${r}."caseId"`];
    if (f.caseStatus) inCase.push('fc.status::text = ANY(:caseStatus)');
    if (f.severity) inCase.push('fc.severity::text = ANY(:severity)');
    parts.push(`EXISTS (SELECT 1 FROM cases fc WHERE ${inCase.join(' AND ')})`);
  }
  return parts.join(' AND ');
}

/** Conditions of a case `c`, without the dates. */
export function casesSql(f: AnalyticsFilter, c = 'c'): string {
  const parts = [scopeSql(c, f)];
  if (f.departmentId) parts.push(`${c}."departmentId" = :departmentId`);
  if (f.officerId) parts.push(`${c}."assignedOfficerId" = :officerId`);
  if (f.caseStatus) parts.push(`${c}.status::text = ANY(:caseStatus)`);
  if (f.severity) parts.push(`${c}.severity::text = ANY(:severity)`);
  if (f.scamTypeId || f.reportStatus) {
    const contains = [`fr."caseId" = ${c}.id`, `fr."deletedAt" IS NULL`];
    if (f.scamTypeId) contains.push(`fr."scamTypeId" = :scamTypeId`);
    if (f.reportStatus) contains.push('fr.status::text = ANY(:reportStatus)');
    parts.push(`EXISTS (SELECT 1 FROM reports fr WHERE ${contains.join(' AND ')})`);
  }
  return parts.join(' AND ');
}
