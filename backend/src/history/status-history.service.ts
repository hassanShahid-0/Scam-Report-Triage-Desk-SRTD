import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { CaseStatusHistory } from '../cases/entities/case-status-history.entity';
import { Case } from '../cases/entities/case.entity';
import { CaseStatus, ReportStatus } from '../common/enums';
import { FINAL_REPORT_STATUSES } from '../common/lifecycle';
import { ReportStatusHistory } from '../reports/entities/report-status-history.entity';
import { Report } from '../reports/entities/report.entity';

/**
 * The only place that writes a report or case status. It saves the record, its end dates and one
 * history row together, always inside the caller's transaction.
 */
@Injectable()
export class StatusHistoryService {
  constructor(private readonly dataSource: DataSource) {}

  /** First history row of a new report (null -> SUBMITTED). */
  async reportCreated(manager: EntityManager, report: Report, actorId: string): Promise<void> {
    await this.addReportRow(manager, report.id, null, report.status, actorId, null);
  }

  /** Saves the report with its new status. `reason` is shown to the reporter. */
  async moveReport(
    manager: EntityManager,
    report: Report,
    to: ReportStatus,
    actorId: string,
    reason: string | null = null,
  ): Promise<void> {
    const from = report.status;
    if (from !== to) {
      report.status = to;
      report.resolvedAt = FINAL_REPORT_STATUSES.includes(to) ? new Date() : null;
      if (report.resolvedAt) {
        report.headReviewAt = null; // nothing left for the head to decide
        report.headReviewReason = null;
      }
    }
    await manager.save(report);
    if (from !== to) await this.addReportRow(manager, report.id, from, to, actorId, reason);
  }

  /** First history row of a new case (null -> OPEN). */
  async caseCreated(manager: EntityManager, entity: Case, actorId: string): Promise<void> {
    await this.addCaseRow(manager, entity.id, null, entity.status, actorId);
  }

  async moveCase(
    manager: EntityManager,
    entity: Case,
    to: CaseStatus,
    actorId: string,
  ): Promise<void> {
    const from = entity.status;
    if (from !== to) {
      entity.status = to;
      if (to === CaseStatus.RESOLVED) entity.resolvedAt = new Date();
      else if (to === CaseStatus.CLOSED) entity.closedAt = new Date();
      else entity.resolvedAt = null; // reopened
    }
    await manager.save(entity);
    if (from !== to) await this.addCaseRow(manager, entity.id, from, to, actorId);
  }

  // ------------------------------------------------------------------ reading
  reportHistory(reportId: string): Promise<ReportStatusHistory[]> {
    return this.dataSource.getRepository(ReportStatusHistory).find({
      where: { reportId },
      relations: { changedBy: true },
      order: { createdAt: 'ASC' },
    });
  }

  caseHistory(caseId: string): Promise<CaseStatusHistory[]> {
    return this.dataSource.getRepository(CaseStatusHistory).find({
      where: { caseId },
      relations: { changedBy: true },
      order: { createdAt: 'ASC' },
    });
  }

  private async addReportRow(
    manager: EntityManager,
    reportId: string,
    previousStatus: ReportStatus | null,
    newStatus: ReportStatus,
    changedById: string,
    reason: string | null,
  ): Promise<void> {
    await manager.insert(ReportStatusHistory, {
      reportId,
      previousStatus,
      newStatus,
      changedById,
      reason,
    });
  }

  private async addCaseRow(
    manager: EntityManager,
    caseId: string,
    previousStatus: CaseStatus | null,
    newStatus: CaseStatus,
    changedById: string,
  ): Promise<void> {
    await manager.insert(CaseStatusHistory, { caseId, previousStatus, newStatus, changedById });
  }
}
