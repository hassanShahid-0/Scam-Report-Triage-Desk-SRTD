import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isUUID } from 'class-validator';
import { DepartmentScopeService } from '../../departments/department-scope.service';
import { DEPARTMENT_SCOPE_KEY, DepartmentScope } from '../decorators/department-scoped.decorator';
import { assertDepartmentAccess } from '../department-scope';
import { ReportOwner, assertCanOpenReport } from '../report-access';
import { isDepartmentRole } from '../roles';
import { AuthUser } from '../types';

/**
 * Global guard, runs after JwtAuthGuard and RolesGuard. On routes marked @DepartmentScoped(...)
 * an officer or head gets 403 when the record belongs to another department, before the handler runs.
 * For reports, an officer also needs to be the one who works on it (common/report-access.ts).
 *
 * Services check again on the locked row, because the record can move between this check and the change.
 */
@Injectable()
export class DepartmentScopeGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly scope: DepartmentScopeService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.getAllAndOverride<DepartmentScope | undefined>(
      DEPARTMENT_SCOPE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!rule) return true;

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthUser | undefined;
    // Admins see every department; reporters are limited by ownership checks in the services.
    if (!user || !isDepartmentRole(user.role)) return true;

    const id = request.params?.[rule.param];
    if (!isUUID(id)) return true; // ParseUUIDPipe answers with 400

    const owner = await this.scope.ownerOf(rule.resource, id);
    if (!owner) return true; // unknown record: the service answers with 404
    if (rule.resource === 'report') assertCanOpenReport(user, owner as ReportOwner);
    else assertDepartmentAccess(user, owner.departmentId);
    return true;
  }
}
