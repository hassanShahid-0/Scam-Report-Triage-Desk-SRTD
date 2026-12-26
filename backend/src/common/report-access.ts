import { ForbiddenException } from '@nestjs/common';
import { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import {
  assertDepartmentAccess,
  managedDepartmentIds,
  managesDepartment,
} from './department-scope';
import { Role } from './enums';
import { AuthUser } from './types';

/*
 * Who may open a report, in one place:
 *  - ADMIN: every report.
 *  - HEAD: every report of the departments they head (OTHER included).
 *  - OFFICER (and a head who is only an officer in that department): reports of their departments that
 *    are assigned to them, or that belong to a case they lead.
 *  - REPORTER: not covered here; reporters are limited to their own reports by ownership.
 *
 * Cases are less strict: everybody in the department can read them, to learn from earlier decisions.
 * RecordAccessService decides who may change one.
 */

export interface ReportOwner {
  departmentId: string;
  assignedOfficerId: string | null;
  /** Officer who leads the case of the report, if it has one. */
  caseOfficerId: string | null;
}

export function canOpenReport(user: AuthUser, report: ReportOwner): boolean {
  if (managesDepartment(user, report.departmentId)) return true;
  return (
    user.departments.some((d) => d.id === report.departmentId) &&
    (report.assignedOfficerId === user.id || report.caseOfficerId === user.id)
  );
}

export function assertCanOpenReport(user: AuthUser, report: ReportOwner): void {
  assertDepartmentAccess(user, report.departmentId);
  if (!canOpenReport(user, report)) {
    throw new ForbiddenException('This report is not assigned to you');
  }
}

/** The same rule as canOpenReport, as an SQL condition. Needs the parameters of reportAccessParams(). */
export function reportAccessSql(alias: string, user: AuthUser): string {
  if (user.role === Role.ADMIN) return 'TRUE';
  return `(${alias}."departmentId" = ANY(:managedIds) OR (
    ${alias}."departmentId" = ANY(:memberIds) AND (${alias}."assignedOfficerId" = :myId OR EXISTS (
      SELECT 1 FROM cases lead WHERE lead.id = ${alias}."caseId" AND lead."assignedOfficerId" = :myId))))`;
}

export function reportAccessParams(user: AuthUser) {
  return {
    managedIds: managedDepartmentIds(user),
    memberIds: user.departments.map((d) => d.id),
    myId: user.id,
  };
}

/** Limits a query on reports to the ones this member of staff may open. */
export function limitToReports<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  alias: string,
  user: AuthUser,
): SelectQueryBuilder<T> {
  return qb.andWhere(reportAccessSql(alias, user), reportAccessParams(user));
}
