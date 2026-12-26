import { Injectable } from '@nestjs/common';
import { EntityManager, IsNull } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AssignmentType, AuditAction, MembershipRole } from '../common/enums';
import { isWorkloadSql } from '../common/workload';
import { Department } from '../departments/entities/department.entity';
import { ReportAssignment } from './entities/report-assignment.entity';
import { Report } from './entities/report.entity';
import { OfficerLoad, chooseOfficer } from './officer-choice';

/** Gives a new report to the least busy officer of its department. Always runs in the caller's transaction. */
@Injectable()
export class AutoAssignmentService {
  constructor(private readonly audit: AuditService) {}

  /**
   * Returns the chosen officer, or null when the report has to wait for a head: it is in the OTHER
   * department, or the department has no active officer.
   */
  async assign(
    manager: EntityManager,
    report: Report,
    department: Department,
  ): Promise<OfficerLoad | null> {
    if (department.isOther) return null;
    const officer = chooseOfficer(await this.lockedOfficers(manager, department.id));
    if (!officer) return null;

    const assignment = await manager.save(
      manager.create(ReportAssignment, {
        reportId: report.id,
        assignedOfficerId: officer.id,
        departmentId: department.id,
        assignedById: null,
        assignmentType: AssignmentType.AUTOMATIC,
        assignmentReason: `Lowest workload in the department (${officer.workload} active)`,
      }),
    );
    report.assignedOfficerId = officer.id;
    report.assignedAt = assignment.assignedAt;
    await manager.update(
      Report,
      { id: report.id },
      { assignedOfficerId: officer.id, assignedAt: assignment.assignedAt },
    );
    await this.audit.record(manager, {
      actor: null,
      action: AuditAction.UPDATE,
      entityType: 'Report',
      entityId: report.id,
      departmentId: department.id,
      summary: `System assigned ${report.referenceNo} to ${officer.fullName}`,
      changes: {
        assignedOfficerId: { old: null, new: officer.id },
        assignmentType: { old: null, new: AssignmentType.AUTOMATIC },
        assignmentReason: { old: null, new: assignment.assignmentReason },
      },
    });
    return officer;
  }

  /** Ends the current assignment, if there is one. Uses the database clock, like assignedAt. */
  async release(manager: EntityManager, reportId: string): Promise<void> {
    await manager.update(
      ReportAssignment,
      { reportId, endedAt: IsNull() },
      { endedAt: () => 'clock_timestamp()' },
    );
  }

  /**
   * Two reports that arrive together must not both see the same "least busy" officer. The first
   * query locks the officers' rows until the transaction ends; the second one starts after the lock
   * is granted, so it counts everything that earlier transactions assigned. Locking the officers and
   * not the department matters because one officer can work in several departments. The fixed order
   * prevents deadlocks, and NO KEY UPDATE does not block rows that only refer to the officer.
   */
  private async lockedOfficers(
    manager: EntityManager,
    departmentId: string,
  ): Promise<OfficerLoad[]> {
    const locked: { id: string }[] = await manager.query(
      `SELECT u.id
         FROM department_memberships m
         JOIN users u ON u.id = m."userId"
        WHERE m."departmentId" = $1 AND m."isActive" AND m."membershipRole" = $2 AND u."isActive"
        ORDER BY u.id
          FOR NO KEY UPDATE OF u
          FOR SHARE OF m`,
      [departmentId, MembershipRole.OFFICER],
    );
    if (locked.length === 0) return [];
    return manager.query(
      `SELECT u.id, u."fullName",
              (SELECT count(*)::int
                 FROM reports r
                 LEFT JOIN cases c ON c.id = r."caseId"
                WHERE r."assignedOfficerId" = u.id AND r."deletedAt" IS NULL
                  AND ${isWorkloadSql('r', 'c')}) AS workload,
              (SELECT max(a."assignedAt")
                 FROM report_assignments a
                WHERE a."assignedOfficerId" = u.id) AS "lastAssignedAt"
         FROM users u
        WHERE u.id = ANY($1::uuid[])`,
      [locked.map((o) => o.id)],
    );
  }
}
