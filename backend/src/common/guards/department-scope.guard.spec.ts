import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DepartmentScopeService, RecordOwner } from '../../departments/department-scope.service';
import { DepartmentScoped } from '../decorators/department-scoped.decorator';
import { MembershipRole, Role } from '../enums';
import { DepartmentScopeGuard } from './department-scope.guard';

const RECORD = '7f3c1a52-0b6e-4d1c-9a55-123456789012';

class Routes {
  @DepartmentScoped('report')
  scoped() {}
  @DepartmentScoped('case')
  scopedCase() {}
  open() {}
}

describe('DepartmentScopeGuard', () => {
  const ownerOf = jest.fn<Promise<RecordOwner | null>, [string, string]>();
  const owner = (assignedOfficerId: string | null, caseOfficerId: string | null = null) => ({
    departmentId: 'dept-a',
    assignedOfficerId,
    caseOfficerId,
  });
  const guard = new DepartmentScopeGuard(new Reflector(), {
    ownerOf,
  } as unknown as DepartmentScopeService);

  beforeEach(() => ownerOf.mockReset().mockResolvedValue(owner('me')));

  const check = (role: Role, departments: string[], route: keyof Routes = 'scoped', id = RECORD) =>
    guard.canActivate({
      getHandler: () => Routes.prototype[route],
      getClass: () => Routes,
      switchToHttp: () => ({
        getRequest: () => ({
          params: { id },
          user: {
            id: 'me',
            role,
            departments: departments.map((d) => ({
              id: d,
              membershipRole: MembershipRole.OFFICER,
            })),
          },
        }),
      }),
    } as unknown as ExecutionContext);

  it('lets members of the department pass and stops everybody else with 403', async () => {
    await expect(check(Role.OFFICER, ['dept-b', 'dept-a'])).resolves.toBe(true);
    expect(ownerOf).toHaveBeenCalledWith('report', RECORD);
    await expect(check(Role.OFFICER, ['dept-b'])).rejects.toThrow(ForbiddenException);
    await expect(check(Role.HEAD, ['dept-b'])).rejects.toThrow(ForbiddenException);
    await expect(check(Role.OFFICER, [])).rejects.toThrow(ForbiddenException);
  });

  it('stops an officer who does not work on the report, but not on a case of the department', async () => {
    ownerOf.mockResolvedValue(owner('colleague'));
    await expect(check(Role.OFFICER, ['dept-a'])).rejects.toThrow('not assigned to you');
    await expect(check(Role.OFFICER, ['dept-a'], 'scopedCase')).resolves.toBe(true);
    ownerOf.mockResolvedValue(owner(null));
    await expect(check(Role.OFFICER, ['dept-a'])).rejects.toThrow(ForbiddenException);
    ownerOf.mockResolvedValue(owner('colleague', 'me')); // leads the case of this report
    await expect(check(Role.OFFICER, ['dept-a'])).resolves.toBe(true);
  });

  it('does not limit admins, and leaves reporters to the ownership check', async () => {
    await expect(check(Role.ADMIN, [])).resolves.toBe(true);
    await expect(check(Role.REPORTER, [])).resolves.toBe(true);
    expect(ownerOf).not.toHaveBeenCalled();
  });

  it('ignores routes without @DepartmentScoped', async () => {
    await expect(check(Role.OFFICER, [], 'open')).resolves.toBe(true);
    expect(ownerOf).not.toHaveBeenCalled();
  });

  it('leaves invalid ids (400) and unknown records (404) to the handler', async () => {
    await expect(check(Role.OFFICER, [], 'scoped', 'not-an-id')).resolves.toBe(true);
    ownerOf.mockResolvedValue(null);
    await expect(check(Role.OFFICER, [])).resolves.toBe(true);
  });
});
