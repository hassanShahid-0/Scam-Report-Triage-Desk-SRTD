import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { CaseAction } from '../actions/action.entity';
import { AuditLog } from '../audit/audit-log.entity';
import { ActionStatus, AuditAction, CaseStatus } from '../common/enums';
import { ACTION_LABEL, TimelineEvent, oldestFirst, statusLabel } from '../common/timeline';
import { StatusHistoryService } from '../history/status-history.service';
import { Report } from '../reports/entities/report.entity';

type Changes = Record<string, { old: unknown; new: unknown }>;

/** The history of a case for staff: status, linked reports, actions, notes and edits, oldest first. */
@Injectable()
export class CaseTimelineService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly statusHistory: StatusHistoryService,
  ) {}

  /** `actions` are the actions of this case, loaded with performedBy. */
  async build(caseId: string, actions: CaseAction[]): Promise<TimelineEvent[]> {
    const [statuses, edits] = await Promise.all([
      this.statusHistory.caseHistory(caseId),
      this.dataSource.getRepository(AuditLog).find({
        where: [
          { entityType: 'Case', entityId: caseId, action: AuditAction.UPDATE },
          {
            entityType: 'CaseAction',
            entityId: In(actions.map((a) => a.id)),
            action: AuditAction.UPDATE,
          },
        ],
        relations: { actor: true },
      }),
    ]);
    const referenceNo = await this.referenceNumbers(edits);

    const events: TimelineEvent[] = statuses.map((row) => ({
      at: row.createdAt,
      kind: 'CASE',
      title:
        row.newStatus === CaseStatus.OPEN
          ? 'Case opened'
          : `Status changed to ${statusLabel(row.newStatus).toLowerCase()}`,
      status: row.newStatus,
      actor: row.changedBy?.fullName ?? 'System',
    }));
    for (const action of actions) {
      events.push({
        at: action.createdAt,
        kind: 'ACTION',
        title: ACTION_LABEL[action.type],
        detail: action.note,
        actor: action.performedBy?.fullName ?? null,
      });
    }
    for (const log of edits) {
      const changes = (log.changes ?? {}) as Changes;
      const entry = { at: log.createdAt, actor: log.actor?.fullName ?? 'System' };
      if (log.entityType === 'CaseAction') {
        const action = actions.find((a) => a.id === log.entityId) as CaseAction;
        let title = 'Action updated';
        if (changes.status) {
          title = changes.status.new === ActionStatus.DONE ? 'Action completed' : 'Action reopened';
        }
        events.push({ ...entry, kind: 'ACTION', title, detail: ACTION_LABEL[action.type] });
      } else if (changes.reportId) {
        const { old, new: added } = changes.reportId;
        const number = referenceNo.get(String(added ?? old)) ?? 'a report';
        const title = added ? `Report ${number} linked` : `Report ${number} unlinked`;
        events.push({ ...entry, kind: 'REPORT', title });
      } else if (changes.officerNotesUpdated) {
        events.push({ ...entry, kind: 'NOTE', title: 'Internal note added' });
      } else if (!changes.status) {
        const title = changes.assignedOfficerId ? 'Officer in charge changed' : 'Details updated';
        events.push({ ...entry, kind: 'CASE', title });
      }
    }
    return oldestFirst(events);
  }

  /** The audit log stores report ids; people know reports by their number. */
  private async referenceNumbers(logs: AuditLog[]): Promise<Map<string, string>> {
    const ids = logs
      .map((l) => (l.changes as Changes | null)?.reportId)
      .flatMap((c) => (c ? [c.new ?? c.old] : []))
      .map(String);
    if (ids.length === 0) return new Map();
    const reports = await this.dataSource.getRepository(Report).find({
      where: { id: In([...new Set(ids)]) },
      select: { id: true, referenceNo: true },
      withDeleted: true,
    });
    return new Map(reports.map((r) => [r.id, r.referenceNo]));
  }
}
