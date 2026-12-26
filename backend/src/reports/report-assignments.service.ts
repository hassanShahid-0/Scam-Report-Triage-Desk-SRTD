import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { assertManagesDepartment, managesDepartment } from '../common/department-scope';
import { AssignmentType, AuditAction, Role } from '../common/enums';
import { FINAL_REPORT_STATUSES } from '../common/lifecycle';
import { AuthUser } from '../common/types';
import { DepartmentScopeService } from '../departments/department-scope.service';
import { DepartmentsService } from '../departments/departments.service';
import { Department } from '../departments/entities/department.entity';
import { RecordAccessService } from '../departments/record-access.service';
import { IndicatorsService } from '../indicators/indicators.service';
import { MatchingService } from '../indicators/matching.service';
import { NotesService } from '../notes/notes.service';
import { User } from '../users/user.entity';
import { AutoAssignmentService } from './auto-assignment.service';
import {
  AnswerReviewDto,
  AssignReportDto,
  EscalateReportDto,
  MoveReportDto,
} from './dto/assignment.dto';
import { ReportAssignment } from './entities/report-assignment.entity';
import { Report } from './entities/report.entity';
import { lockReport } from './lock-report';
import { isWaitingForOfficer } from './report.mapper';

/** Who works on a report: officer assignment and moves between departments (heads and admins). */
@Injectable()
export class ReportAssignmentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly scope: DepartmentScopeService,
    private readonly departments: DepartmentsService,
    private readonly indicators: IndicatorsService,
    private readonly matching: MatchingService,
    private readonly automatic: AutoAssignmentService,
    private readonly access: RecordAccessService,
    private readonly notes: NotesService,
    private readonly audit: AuditService,
  ) {}

  /**
   * The first officer is a MANUAL assignment; replacing one is a REASSIGNMENT and needs a reason.
   * With departmentId the report first moves to that department. That is the normal way out of the
   * OTHER queue, whose reports cannot have an officer.
   */
  async assign(reportId: string, dto: AssignReportDto, user: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const report = await lockReport(manager, reportId);
      this.assertMayDecide(user, report);
      this.assertOpen(report, 'assigned');
      const target = await this.targetDepartment(manager, report, dto.departmentId, user);
      if (!target && report.assignedOfficerId === dto.assignedOfficerId) {
        throw new ConflictException('The report is already assigned to this officer');
      }
      const officer = await this.scope.activeMember(
        manager,
        dto.assignedOfficerId,
        target?.id ?? report.departmentId,
      );
      const previous = report.assignedOfficerId
        ? await manager.findOne(User, { where: { id: report.assignedOfficerId } })
        : null;
      if (previous && !dto.reason) {
        throw new BadRequestException(['reason: A reason is required to reassign a report']);
      }

      if (target) await this.changeDepartment(manager, report, target, dto.reason ?? null, user);
      else await this.automatic.release(manager, report.id);
      const assignment = await manager.save(
        manager.create(ReportAssignment, {
          reportId: report.id,
          assignedOfficerId: officer.id,
          departmentId: report.departmentId,
          assignedById: user.id,
          assignmentType: previous ? AssignmentType.REASSIGNMENT : AssignmentType.MANUAL,
          assignmentReason: dto.reason ?? null,
        }),
      );
      report.assignedOfficerId = officer.id;
      report.assignedAt = assignment.assignedAt;
      this.decidedByStaff(report);
      await manager.save(report);

      await this.audit.record(manager, {
        actor: user,
        action: AuditAction.UPDATE,
        entityType: 'Report',
        entityId: report.id,
        departmentId: report.departmentId,
        summary: previous
          ? `${user.fullName} reassigned ${report.referenceNo} from ${previous.fullName} to ${officer.fullName}`
          : `${user.fullName} assigned ${report.referenceNo} to ${officer.fullName}`,
        changes: {
          assignedOfficerId: { old: previous?.id ?? null, new: officer.id },
          assignmentType: { old: null, new: assignment.assignmentType },
          ...(dto.reason && { assignmentReason: { old: null, new: dto.reason } }),
        },
      });
    });
    return (await this.history(reportId, user))[0];
  }

  /** All assignments of a report, newest first. */
  async history(reportId: string, user: AuthUser) {
    const report = await this.dataSource.getRepository(Report).findOneBy({ id: reportId });
    if (!report) throw new NotFoundException('Report not found');
    await this.access.assertReport(user, report);

    const rows = await this.dataSource.getRepository(ReportAssignment).find({
      where: { reportId },
      relations: { assignedOfficer: true, assignedBy: true, department: true },
      order: { assignedAt: 'DESC' },
    });
    return rows.map((a) => ({
      id: a.id,
      reportId: a.reportId,
      assignmentType: a.assignmentType,
      assignmentReason: a.assignmentReason,
      assignedOfficer: { id: a.assignedOfficerId, fullName: a.assignedOfficer?.fullName ?? null },
      assignedBy: a.assignedBy ? { id: a.assignedBy.id, fullName: a.assignedBy.fullName } : null,
      department: { id: a.departmentId, name: a.department?.name ?? null },
      assignedAt: a.assignedAt,
      endedAt: a.endedAt,
    }));
  }

  /**
   * Hands a report to another department. The officer is released, because they belong to the old
   * department. The audit entry stays with the old department, whose members lose sight of the report.
   */
  async moveToDepartment(reportId: string, dto: MoveReportDto, user: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const report = await lockReport(manager, reportId);
      this.assertMayDecide(user, report);
      this.assertOpen(report, 'moved');
      if (report.departmentId === dto.departmentId) {
        throw new ConflictException('The report is already in this department');
      }
      const target = await this.departments.activeDepartment(manager, dto.departmentId);
      await this.changeDepartment(manager, report, target, dto.reason, user);
      return {
        id: report.id,
        referenceNo: report.referenceNo,
        department: { id: target.id, name: target.name },
      };
    });
  }

  /**
   * A head cannot decide about a waiting report (for example, no department of theirs fits) and
   * leaves it to an admin. It stays in the queue, but only an admin can assign or move it now.
   */
  async escalate(reportId: string, dto: EscalateReportDto, user: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const report = await lockReport(manager, reportId);
      assertManagesDepartment(user, report.departmentId);
      if (!isWaitingForOfficer(report)) {
        throw new ConflictException('Only a waiting report without an officer can be escalated');
      }
      if (report.escalatedAt) throw new ConflictException('The report is already escalated');

      report.escalatedAt = new Date();
      report.escalationReason = dto.reason;
      report.staffRouted = true;
      await manager.save(report);
      await this.audit.record(manager, {
        actor: user,
        action: AuditAction.UPDATE,
        entityType: 'Report',
        entityId: report.id,
        departmentId: report.departmentId,
        summary: `${user.fullName} escalated ${report.referenceNo} to the admin`,
        changes: { escalationReason: { old: null, new: dto.reason } },
      });
      return {
        id: report.id,
        referenceNo: report.referenceNo,
        escalation: { at: report.escalatedAt, reason: report.escalationReason },
      };
    });
  }

  /**
   * An officer asks the head of the department for a decision, for example because a match belongs to
   * another department and only the head can move the report. The officer keeps working on it.
   */
  async askHead(reportId: string, dto: EscalateReportDto, user: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const report = await lockReport(manager, reportId);
      await this.access.assertReport(user, report, manager);
      if (managesDepartment(user, report.departmentId)) {
        throw new ConflictException('You decide about this report yourself');
      }
      this.assertOpen(report, 'escalated');
      if (report.headReviewAt) throw new ConflictException('The head was already asked');

      report.headReviewAt = new Date();
      report.headReviewReason = dto.reason;
      await manager.save(report);
      await this.audit.record(manager, {
        actor: user,
        action: AuditAction.UPDATE,
        entityType: 'Report',
        entityId: report.id,
        departmentId: report.departmentId,
        summary: `${user.fullName} asked the department head to decide about ${report.referenceNo}`,
        changes: { headReviewReason: { old: null, new: dto.reason } },
      });
      return {
        id: report.id,
        referenceNo: report.referenceNo,
        headReview: { at: report.headReviewAt, reason: report.headReviewReason },
      };
    });
  }

  /** The head (or an admin) answers. The answer becomes an internal note, so the officer can read it. */
  async answerOfficer(reportId: string, dto: AnswerReviewDto, user: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const report = await lockReport(manager, reportId);
      assertManagesDepartment(user, report.departmentId);
      if (!report.headReviewAt) throw new ConflictException('No officer is waiting for an answer');

      const question = report.headReviewReason;
      report.headReviewAt = null;
      report.headReviewReason = null;
      await manager.save(report);
      await this.audit.record(manager, {
        actor: user,
        action: AuditAction.UPDATE,
        entityType: 'Report',
        entityId: report.id,
        departmentId: report.departmentId,
        summary: `${user.fullName} answered the officer of ${report.referenceNo}`,
        changes: { headReviewReason: { old: question, new: null } },
      });
      return this.notes.saveForReport(
        manager,
        report,
        `Answer to "${question}": ${dto.answer}`,
        user,
      );
    });
  }

  // ------------------------------------------------------------------ helpers
  /** The department to move to before assigning, or null when the report stays where it is. */
  private async targetDepartment(
    manager: EntityManager,
    report: Report,
    departmentId: string | undefined,
    user: AuthUser,
  ): Promise<Department | null> {
    const source = await manager.findOneByOrFail(Department, { id: report.departmentId });
    const id = departmentId ?? source.id;
    if (id === source.id) {
      if (!source.isOther) return null;
      throw new BadRequestException([
        'departmentId: Choose the department that will handle this report',
      ]);
    }
    const target = await this.departments.activeDepartment(manager, id);
    if (target.isOther) {
      throw new BadRequestException(['departmentId: The OTHER department has no officers']);
    }
    if (!managesDepartment(user, target.id)) {
      throw new ForbiddenException(
        'You can only choose officers of departments you head. Move the report or escalate it to an admin',
      );
    }
    return target;
  }

  /** Moves the report, releases its officer and writes the audit entry of the old department. */
  private async changeDepartment(
    manager: EntityManager,
    report: Report,
    target: Department,
    reason: string | null,
    user: AuthUser,
  ): Promise<void> {
    if (report.caseId) {
      throw new ConflictException('Unlink the report from its case before moving it');
    }
    const source = await manager.findOneByOrFail(Department, { id: report.departmentId });
    const previousOfficerId = report.assignedOfficerId;
    if (!reason && !source.isOther) {
      throw new BadRequestException(['reason: A reason is required to move a report']);
    }
    await this.automatic.release(manager, report.id);
    report.departmentId = target.id;
    report.assignedOfficerId = null;
    report.assignedAt = null;
    report.headReviewAt = null;
    report.headReviewReason = null;
    this.decidedByStaff(report);
    await manager.save(report);
    // A suggested case must come from the department that now owns the report.
    report.indicators = await this.indicators.ofReport(manager, report.id);
    await this.matching.applySnapshot(manager, report);

    await this.audit.record(manager, {
      actor: user,
      action: AuditAction.UPDATE,
      entityType: 'Report',
      entityId: report.id,
      departmentId: source.id,
      summary: `${user.fullName} moved ${report.referenceNo} from ${source.name} to ${target.name}`,
      changes: {
        departmentId: { old: source.id, new: target.id },
        ...(previousOfficerId && { assignedOfficerId: { old: previousOfficerId, new: null } }),
        ...(reason && { assignmentReason: { old: null, new: reason } }),
      },
    });
  }

  private decidedByStaff(report: Report): void {
    report.staffRouted = true;
    report.escalatedAt = null;
    report.escalationReason = null;
  }

  private assertMayDecide(user: AuthUser, report: Report): void {
    assertManagesDepartment(user, report.departmentId);
    if (report.escalatedAt && isWaitingForOfficer(report) && user.role !== Role.ADMIN) {
      throw new ForbiddenException('This report was escalated: only an admin can route it now');
    }
  }

  private assertOpen(report: Report, what: string): void {
    if (FINAL_REPORT_STATUSES.includes(report.status)) {
      throw new ConflictException(`A ${report.status} report can no longer be ${what}`);
    }
  }
}
