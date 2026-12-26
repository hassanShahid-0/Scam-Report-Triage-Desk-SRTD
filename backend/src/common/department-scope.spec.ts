import { ForbiddenException } from '@nestjs/common';
import {
  assertDepartmentAccess,
  assertManagesDepartment,
  canAccessDepartment,
  departmentIdsOf,
  limitToDepartments,
  managesDepartment,
} from './department-scope';
import { MembershipRole, Role } from './enums';
import { AuthUser } from './types';

/** User with memberships given as { departmentId: membershipRole }. */
const user = (role: Role, memberships: Record<string, MembershipRole> = {}): AuthUser => ({
  id: 'user',
  fullName: 'Test User',
  email: 'user@srtd.test',
  tokenVersion: 0,
  role,
  departments: Object.entries(memberships).map(([id, membershipRole]) => ({
    id,
    name: id,
    isDefault: false,
    isOther: false,
    membershipRole,
  })),
});
const { HEAD, OFFICER } = MembershipRole;

describe('department rules', () => {
  it.each([
    ['an admin', user(Role.ADMIN), true, true],
    ['the head of the department', user(Role.HEAD, { a: HEAD }), true, true],
    ['a head who is only an officer there', user(Role.HEAD, { a: OFFICER, b: HEAD }), true, false],
    ['an officer of the department', user(Role.OFFICER, { a: OFFICER }), true, false],
    ['an officer of another department', user(Role.OFFICER, { b: OFFICER }), false, false],
    ['the head of another department', user(Role.HEAD, { b: HEAD }), false, false],
    ['an officer without a department', user(Role.OFFICER), false, false],
    ['a reporter', user(Role.REPORTER), false, false],
  ])('%s: read %#', (_who, who, mayRead, mayManage) => {
    expect(canAccessDepartment(who, 'a')).toBe(mayRead);
    expect(managesDepartment(who, 'a')).toBe(mayManage);
    if (!mayRead) expect(() => assertDepartmentAccess(who, 'a')).toThrow(ForbiddenException);
    if (!mayManage) expect(() => assertManagesDepartment(who, 'a')).toThrow(ForbiddenException);
  });

  it('a list query is limited to the own departments, and to nothing without a department', () => {
    const query = { andWhere: jest.fn().mockReturnThis() };
    limitToDepartments(query as never, 'r.departmentId', user(Role.OFFICER, { a: OFFICER }));
    expect(query.andWhere).toHaveBeenLastCalledWith('r.departmentId = ANY(:scopeIds)', {
      scopeIds: ['a'],
    });
    limitToDepartments(query as never, 'r.departmentId', user(Role.OFFICER));
    expect(query.andWhere).toHaveBeenLastCalledWith(expect.any(String), { scopeIds: [] });
  });

  it('only an admin has no limit', () => {
    const query = { andWhere: jest.fn() };
    limitToDepartments(query as never, 'r.departmentId', user(Role.ADMIN));
    expect(query.andWhere).not.toHaveBeenCalled();
    expect(departmentIdsOf(user(Role.ADMIN))).toBeNull();
    expect(departmentIdsOf(user(Role.REPORTER))).toEqual([]);
  });
});
