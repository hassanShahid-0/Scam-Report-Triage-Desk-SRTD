import { ForbiddenException } from '@nestjs/common';
import { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { MembershipRole, Role } from './enums';
import { AuthUser } from './types';

/*
 * Department rules, in one place:
 *  - ADMIN: every department.
 *  - OFFICER and HEAD: departments where they have an active membership.
 *  - HEAD (of at least one department): also the shared OTHER department, which has no members.
 *  - REPORTER: no department access at all; reporters are limited to their own reports by ownership.
 */

/** Departments the user may read, or null for "no limit" (admin). */
export function departmentIdsOf(user: AuthUser): string[] | null {
  return user.role === Role.ADMIN ? null : user.departments.map((d) => d.id);
}

export function canAccessDepartment(user: AuthUser, departmentId: string): boolean {
  return departmentIdsOf(user)?.includes(departmentId) ?? true;
}

export function assertDepartmentAccess(user: AuthUser, departmentId: string): void {
  if (!canAccessDepartment(user, departmentId)) {
    throw new ForbiddenException('This record belongs to a department you are not a member of');
  }
}

/** Heads manage only the departments they head; being an officer there is not enough. */
export function managesDepartment(user: AuthUser, departmentId: string): boolean {
  if (user.role === Role.ADMIN) return true;
  return (
    user.role === Role.HEAD &&
    user.departments.some((d) => d.id === departmentId && d.membershipRole === MembershipRole.HEAD)
  );
}

/** Departments a head may assign work in. Admins manage all of them, so ask only for heads. */
export function managedDepartmentIds(user: AuthUser): string[] {
  return user.departments.filter((d) => managesDepartment(user, d.id)).map((d) => d.id);
}

export function assertManagesDepartment(user: AuthUser, departmentId: string): void {
  if (!managesDepartment(user, departmentId)) {
    throw new ForbiddenException('Only the head of this department can do this');
  }
}

/** Limits a list query to the user's departments. A user without departments gets no rows. */
export function limitToDepartments<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  column: string,
  user: AuthUser,
): SelectQueryBuilder<T> {
  const ids = departmentIdsOf(user);
  return ids ? qb.andWhere(`${column} = ANY(:scopeIds)`, { scopeIds: ids }) : qb;
}
