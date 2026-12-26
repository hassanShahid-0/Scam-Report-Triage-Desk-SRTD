import { Role } from './enums';

/** Everyone who works for the organisation. */
export const STAFF_ROLES: Role[] = [Role.OFFICER, Role.HEAD, Role.ADMIN];

/**
 * Roles that belong to departments and do the casework (triage, cases, actions).
 * ADMIN is left out on purpose: admins read everything and manage accounts, but do not investigate.
 */
export const DEPARTMENT_ROLES: Role[] = [Role.OFFICER, Role.HEAD];

/** Roles that supervise work: they assign reports and see their officers. */
export const MANAGER_ROLES: Role[] = [Role.HEAD, Role.ADMIN];

export const isStaff = (role: Role): boolean => STAFF_ROLES.includes(role);
export const isDepartmentRole = (role: Role): boolean => DEPARTMENT_ROLES.includes(role);
