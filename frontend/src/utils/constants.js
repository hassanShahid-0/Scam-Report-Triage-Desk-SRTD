// Human-readable labels for API enums. Badges always show text (never colour alone).

/** Account roles. `short` is for the navigation bar. */
export const ROLES = {
  REPORTER: { label: 'Reporter', short: 'Reporter', badge: 'bg-secondary' },
  OFFICER: { label: 'Case officer', short: 'Case officer', badge: 'bg-info' },
  HEAD: { label: 'Department head', short: 'Head', badge: 'bg-primary' },
  ADMIN: { label: 'Super admin', short: 'Admin', badge: 'bg-dark' },
};
/** Officers and heads work on reports and cases; admins can read them and manage departments and accounts. */
export const STAFF_ROLES = ['OFFICER', 'HEAD', 'ADMIN'];

export const MEMBERSHIP_ROLES = { OFFICER: 'Officer', HEAD: 'Head' };

/** Options of the filter for accounts. */
export const ACCOUNT_STATUS = [
  { value: 'true', label: 'Active' },
  { value: 'false', label: 'Disabled' },
];

export const ASSIGNMENT_TYPES = { AUTOMATIC: 'Assigned automatically', MANUAL: 'Assigned', REASSIGNMENT: 'Reassigned' };

export const REPORT_STATUS = {
  SUBMITTED: { label: 'Submitted', variant: 'secondary', icon: 'inbox' },
  UNDER_REVIEW: { label: 'Under review', variant: 'info', icon: 'search' },
  LINKED: { label: 'Linked to case', variant: 'primary', icon: 'link-45deg' },
  CLOSED: { label: 'Closed', variant: 'success', icon: 'check2-circle' },
  REJECTED: { label: 'Rejected', variant: 'danger', icon: 'x-circle' },
};

/** Groups of statuses for filters and dashboard links (the API accepts a comma-separated list). */
export const REPORT_STATUS_GROUPS = {
  OPEN: { label: 'All open', value: 'SUBMITTED,UNDER_REVIEW,LINKED' },
  WAITING: { label: 'Waiting for a decision', value: 'SUBMITTED,UNDER_REVIEW' },
  INVESTIGATION: { label: 'Under investigation', value: 'UNDER_REVIEW,LINKED' },
};

/** The lists behind the numbers of the dashboards: the same filter, so that both always agree. */
export const REPORT_LISTS = {
  all: '/reports',
  open: `/reports?status=${REPORT_STATUS_GROUPS.OPEN.value}`,
  submitted: '/reports?status=SUBMITTED',
  unassigned: '/reports?unassigned=true',
  inProgress: `/reports?status=${REPORT_STATUS_GROUPS.INVESTIGATION.value}`,
  resolved: '/reports?status=CLOSED',
  rejected: '/reports?status=REJECTED',
  flagged: '/reports/flagged',
  flaggedWaiting: `/reports/flagged?status=${REPORT_STATUS_GROUPS.WAITING.value}`,
};

export const CASE_STATUS = {
  OPEN: { label: 'Open', variant: 'secondary', icon: 'folder2-open' },
  INVESTIGATING: { label: 'Investigating', variant: 'info', icon: 'search' },
  ESCALATED: { label: 'Escalated', variant: 'warning', icon: 'arrow-up-circle' },
  RESOLVED: { label: 'Resolved', variant: 'success', icon: 'check2-circle' },
  CLOSED: { label: 'Closed', variant: 'dark', icon: 'archive' },
};

export const CASE_STATUS_GROUPS = {
  ACTIVE: { label: 'All active', value: 'OPEN,INVESTIGATING,ESCALATED' },
  FINISHED: { label: 'Resolved or closed', value: 'RESOLVED,CLOSED' },
};

/** Select options of a status: the groups first, then every single one. */
export const statusOptions = (statuses, groups) => [
  ...Object.values(groups).map((g) => ({ value: g.value, label: g.label })),
  ...Object.entries(statuses).map(([value, { label }]) => ({ value, label })),
];

/**
 * The same as buttons: any, the most useful group, every single status. A link can choose another group
 * (`current`), then that one is added, so that there is always a marked button.
 */
export function statusTabs(statuses, groups, first, current) {
  const single = Object.entries(statuses).map(([value, { label }]) => ({ value, label }));
  const extra = Object.values(groups).filter((g) => g !== groups[first] && g.value === current);
  return [{ value: '', label: 'All' }, ...[groups[first], ...extra].map(({ value, label }) => ({ value, label })), ...single];
}

export const ACTION_STATUS = {
  PENDING: { label: 'Pending', variant: 'info', icon: 'hourglass-split' },
  DONE: { label: 'Done', variant: 'success', icon: 'check2' },
};

export const SEVERITY = {
  LOW: { label: 'Low', variant: 'secondary' },
  MEDIUM: { label: 'Medium', variant: 'info' },
  HIGH: { label: 'High', variant: 'warning' },
  CRITICAL: { label: 'Critical', variant: 'danger' },
};

export const RISK_LEVEL = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High' };
export const RISK_VARIANT = { LOW: 'secondary', MEDIUM: 'warning', HIGH: 'danger' };

/** A phone number, account or website in this many reports is highlighted (the API decides which ones). */
export const REPEATED_MIN_REPORTS = 3;

export const CONTACT_METHODS = {
  CALL: 'Phone call',
  SMS: 'SMS',
  WHATSAPP: 'WhatsApp',
  EMAIL: 'Email',
  SOCIAL: 'Social media',
  WEBSITE: 'Website',
  OTHER: 'Other',
};

export const CONTACT_ICONS = { CALL: 'telephone', SMS: 'chat-left-text', WHATSAPP: 'whatsapp', EMAIL: 'envelope', SOCIAL: 'people', WEBSITE: 'globe2', OTHER: 'three-dots' };

export const INDICATOR_TYPES = {
  PHONE: { label: 'Phone', icon: 'telephone', placeholder: 'e.g. 0300-123 4567' },
  BANK_ACCOUNT: { label: 'Bank account / IBAN', icon: 'bank', placeholder: 'e.g. PK36 SCBL 0000 0011 2345 6702' },
  WALLET: { label: 'Mobile wallet', icon: 'wallet2', placeholder: 'Wallet phone number or ID' },
  URL: { label: 'Website', icon: 'globe2', placeholder: 'e.g. fake-store.example/pay' },
  EMAIL: { label: 'Email', icon: 'envelope', placeholder: 'e.g. hr@fake-jobs.example' },
  SOCIAL_HANDLE: { label: 'Social handle', icon: 'at', placeholder: 'e.g. @fake_page or profile link' },
};

export const ACTION_TYPES = {
  ACCOUNT_FREEZE_REQUESTED: 'Account freeze requested',
  ESCALATED_TO_POLICE: 'Escalated to police',
  ESCALATED_TO_BANK: 'Escalated to bank',
  PLATFORM_TAKEDOWN_REQUESTED: 'Platform takedown requested',
  VICTIM_CONTACTED: 'Victim contacted',
  ADVISORY_ISSUED: 'Advisory issued',
};

export const AUDIT_ENTITY_TYPES = {
  Report: 'Report',
  Case: 'Case',
  CaseAction: 'Action',
  ScamType: 'Scam type',
  Evidence: 'Evidence',
  User: 'User',
  Department: 'Department',
  DepartmentMembership: 'Department member',
  Indicator: 'Scammer detail',
};

export const MAX_UPLOAD_MB = 5;
export const ALLOWED_UPLOAD_TYPES = ['image/png', 'image/jpeg', 'application/pdf'];
export const PAGE_SIZES = [10, 20, 50];

/** Colour themes. Their colours are in styles/_tokens.scss, those of the charts in components/Charts.jsx. */
export const THEMES = {
  light: { label: 'Light', icon: 'sun', note: 'Soft page, dark sidebar' },
  bright: { label: 'Bright', icon: 'palette2', note: 'White page, black buttons' },
  dark: { label: 'Dark', icon: 'moon-stars', note: 'Black page, easy on the eyes' },
};
