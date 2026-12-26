import { SetMetadata } from '@nestjs/common';

export type ScopedResource = 'report' | 'case' | 'action' | 'department';

export interface DepartmentScope {
  resource: ScopedResource;
  /** Route parameter that holds the record id. */
  param: string;
}

export const DEPARTMENT_SCOPE_KEY = 'departmentScope';

/** The record named by the route parameter must belong to one of the user's departments (DepartmentScopeGuard). */
export const DepartmentScoped = (resource: ScopedResource, param = 'id') =>
  SetMetadata(DEPARTMENT_SCOPE_KEY, { resource, param } satisfies DepartmentScope);
