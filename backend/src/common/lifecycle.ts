import { CaseStatus, ReportStatus } from './enums';

/**
 * Report transitions an OFFICER may make through PATCH /reports/:id/status (Section 4.7).
 * LINKED is reached only by linking to a case; LINKED -> UNDER_REVIEW / CLOSED are
 * system transitions caused by unlinking, deleting or closing the case.
 */
export const OFFICER_REPORT_TRANSITIONS: Record<ReportStatus, ReportStatus[]> = {
  [ReportStatus.SUBMITTED]: [ReportStatus.UNDER_REVIEW, ReportStatus.REJECTED],
  [ReportStatus.UNDER_REVIEW]: [ReportStatus.REJECTED, ReportStatus.CLOSED],
  [ReportStatus.LINKED]: [],
  [ReportStatus.REJECTED]: [],
  [ReportStatus.CLOSED]: [],
};

export const STATUSES_REQUIRING_REASON: ReportStatus[] = [
  ReportStatus.REJECTED,
  ReportStatus.CLOSED,
];

/** A report in one of these is finished: resolvedAt is set and it can no longer be assigned or moved. */
export const FINAL_REPORT_STATUSES: ReportStatus[] = [ReportStatus.CLOSED, ReportStatus.REJECTED];

/** Cases that still need work. */
export const OPEN_CASE_STATUSES: CaseStatus[] = [
  CaseStatus.OPEN,
  CaseStatus.INVESTIGATING,
  CaseStatus.ESCALATED,
];

/** Statuses from which a report may be linked to a case. */
export const LINKABLE_REPORT_STATUSES: ReportStatus[] = [
  ReportStatus.SUBMITTED,
  ReportStatus.UNDER_REVIEW,
];

export const CASE_TRANSITIONS: Record<CaseStatus, CaseStatus[]> = {
  [CaseStatus.OPEN]: [CaseStatus.INVESTIGATING],
  [CaseStatus.INVESTIGATING]: [CaseStatus.ESCALATED, CaseStatus.RESOLVED],
  [CaseStatus.ESCALATED]: [CaseStatus.INVESTIGATING, CaseStatus.RESOLVED],
  [CaseStatus.RESOLVED]: [CaseStatus.CLOSED, CaseStatus.INVESTIGATING],
  [CaseStatus.CLOSED]: [],
};

export function canOfficerMoveReport(from: ReportStatus, to: ReportStatus): boolean {
  return OFFICER_REPORT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canMoveCase(from: CaseStatus, to: CaseStatus): boolean {
  return CASE_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Waiting for a decision. "Unassigned" always means: one of these and no officer yet. */
export const UNTRIAGED_REPORT_STATUSES: ReportStatus[] = [
  ReportStatus.SUBMITTED,
  ReportStatus.UNDER_REVIEW,
];
