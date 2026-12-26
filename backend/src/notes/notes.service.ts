import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { Case } from '../cases/entities/case.entity';
import { assertDepartmentAccess } from '../common/department-scope';
import { AuditAction, CaseStatus } from '../common/enums';
import { AuthUser } from '../common/types';
import { RecordAccessService } from '../departments/record-access.service';
import { Report } from '../reports/entities/report.entity';
import { lockReport } from '../reports/lock-report';
import { InternalNote } from './internal-note.entity';

/** Internal investigation notes on reports and cases. Reporters never reach this service. */
@Injectable()
export class NotesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: RecordAccessService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------ reading
  async ofReport(reportId: string, user: AuthUser) {
    const report = await this.dataSource.getRepository(Report).findOneBy({ id: reportId });
    if (!report) throw new NotFoundException('Report not found');
    await this.access.assertReport(user, report);
    return this.list({ reportId });
  }

  /** Everybody who can read the case can read its notes, so earlier investigations stay useful. */
  async ofCase(caseId: string, user: AuthUser) {
    const entity = await this.dataSource.getRepository(Case).findOneBy({ id: caseId });
    if (!entity) throw new NotFoundException('Case not found');
    assertDepartmentAccess(user, entity.departmentId);
    return this.list({ caseId });
  }

  async latestOfReport(reportId: string): Promise<string | null> {
    const note = await this.dataSource
      .getRepository(InternalNote)
      .findOne({ where: { reportId }, order: { createdAt: 'DESC' } });
    return note?.body ?? null;
  }

  // ------------------------------------------------------------------ writing
  addToReport(reportId: string, body: string, user: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const report = await lockReport(manager, reportId);
      await this.access.assertReport(user, report, manager);
      return this.saveForReport(manager, report, body, user);
    });
  }

  addToCase(caseId: string, body: string, user: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const entity = await manager.findOne(Case, {
        where: { id: caseId },
        lock: { mode: 'pessimistic_read' },
      });
      if (!entity) throw new NotFoundException('Case not found');
      await this.access.assertWorksOn(user, entity, manager);
      if (entity.status === CaseStatus.CLOSED) {
        throw new ConflictException('Notes cannot be added to a CLOSED case');
      }
      const note = await this.save(manager, { caseId }, body, user);
      await this.recordAudit(manager, 'Case', entity, entity.caseNumber, user);
      return note;
    });
  }

  /** For callers that already locked the report and checked the access. */
  async saveForReport(manager: EntityManager, report: Report, body: string, user: AuthUser) {
    const note = await this.save(manager, { reportId: report.id }, body, user);
    await this.recordAudit(manager, 'Report', report, report.referenceNo, user);
    return note;
  }

  // ------------------------------------------------------------------ helpers
  private async list(owner: { reportId: string } | { caseId: string }) {
    const notes = await this.dataSource.getRepository(InternalNote).find({
      where: owner,
      relations: { author: true },
      order: { createdAt: 'DESC' },
    });
    return notes.map((n) => this.toView(n, n.author ?? null));
  }

  private async save(
    manager: EntityManager,
    owner: { reportId: string } | { caseId: string },
    body: string,
    user: AuthUser,
  ) {
    const note = await manager.save(
      manager.create(InternalNote, { ...owner, body, authorId: user.id }),
    );
    return this.toView(note, user);
  }

  private toView(note: InternalNote, author: { id: string; fullName: string } | null) {
    return {
      id: note.id,
      body: note.body,
      author: author ? { id: author.id, fullName: author.fullName } : null,
      createdAt: note.createdAt,
    };
  }

  /** The log says that a note was added, but never what it says. */
  private recordAudit(
    manager: EntityManager,
    entityType: 'Report' | 'Case',
    owner: { id: string; departmentId: string },
    number: string,
    user: AuthUser,
  ) {
    return this.audit.record(manager, {
      actor: user,
      action: AuditAction.UPDATE,
      entityType,
      entityId: owner.id,
      departmentId: owner.departmentId,
      summary: `${user.fullName} added an internal note to ${number}`,
      changes: { officerNotesUpdated: { old: false, new: true } },
    });
  }
}
