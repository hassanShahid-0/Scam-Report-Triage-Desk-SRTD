import { ForbiddenException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Case } from '../cases/entities/case.entity';
import {
  assertDepartmentAccess,
  canAccessDepartment,
  managesDepartment,
} from '../common/department-scope';
import { assertCanOpenReport } from '../common/report-access';
import { isDepartmentRole } from '../common/roles';
import { AuthUser } from '../common/types';
import { Report } from '../reports/entities/report.entity';

type CaseOwner = Pick<Case, 'id' | 'departmentId' | 'assignedOfficerId'>;

/** The access checks that need the database: the officer of a report's case, and the officers who work on a case. */
@Injectable()
export class RecordAccessService {
  constructor(private readonly dataSource: DataSource) {}

  /** 403 unless this member of staff may open the report (see common/report-access.ts). */
  async assertReport(
    user: AuthUser,
    report: Pick<Report, 'departmentId' | 'assignedOfficerId' | 'caseId'>,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<void> {
    const entity = report.caseId
      ? await manager.findOne(Case, {
          where: { id: report.caseId },
          select: { id: true, assignedOfficerId: true },
        })
      : null;
    assertCanOpenReport(user, { ...report, caseOfficerId: entity?.assignedOfficerId ?? null });
  }

  /**
   * Who may change a case: the officer who leads it, officers with an own report in it, and the heads
   * of the department. The other members of the department can only read it.
   */
  async worksOn(
    user: AuthUser,
    entity: CaseOwner,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<boolean> {
    if (!isDepartmentRole(user.role) || !canAccessDepartment(user, entity.departmentId))
      return false;
    if (this.leads(user, entity)) return true;
    return manager.exists(Report, { where: { caseId: entity.id, assignedOfficerId: user.id } });
  }

  /** The officer in charge and the heads of the department also decide who is in charge. */
  leads(user: AuthUser, entity: CaseOwner): boolean {
    return entity.assignedOfficerId === user.id || managesDepartment(user, entity.departmentId);
  }

  async assertWorksOn(user: AuthUser, entity: CaseOwner, manager?: EntityManager): Promise<void> {
    assertDepartmentAccess(user, entity.departmentId);
    if (!(await this.worksOn(user, entity, manager))) {
      throw new ForbiddenException(
        'Only the officer of this case, officers with a report in it and the department head can change it',
      );
    }
  }
}
