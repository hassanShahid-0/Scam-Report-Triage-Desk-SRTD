import { ActionType } from './enums';

/** One line in the history of a report or a case. */
export interface TimelineEvent {
  at: Date;
  kind: 'REPORT' | 'CASE' | 'ACTION' | 'NOTE';
  title: string;
  detail?: string | null;
  status?: string | null;
  actor?: string | null;
}

const STATUS_LABEL: Record<string, string> = {
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under review',
  LINKED: 'Linked to case',
  CLOSED: 'Closed',
  REJECTED: 'Rejected',
  OPEN: 'Open',
  INVESTIGATING: 'Investigating',
  ESCALATED: 'Escalated',
  RESOLVED: 'Resolved',
};
export const statusLabel = (status: string): string => STATUS_LABEL[status] ?? status;

export const ACTION_LABEL: Record<ActionType, string> = {
  [ActionType.ACCOUNT_FREEZE_REQUESTED]: 'Account freeze requested',
  [ActionType.ESCALATED_TO_POLICE]: 'Escalated to police',
  [ActionType.ESCALATED_TO_BANK]: 'Escalated to bank',
  [ActionType.PLATFORM_TAKEDOWN_REQUESTED]: 'Platform takedown requested',
  [ActionType.VICTIM_CONTACTED]: 'Victim contacted',
  [ActionType.ADVISORY_ISSUED]: 'Advisory issued',
};

export const oldestFirst = (events: TimelineEvent[]): TimelineEvent[] =>
  events.sort((a, b) => a.at.getTime() - b.at.getTime());
