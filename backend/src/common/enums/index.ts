export enum Role {
  /** Scam victim. The only role that public registration can create. */
  REPORTER = 'REPORTER',
  /** Case officer. Created by a department head. */
  OFFICER = 'OFFICER',
  /** Department head. Created by the super admin. */
  HEAD = 'HEAD',
  /** Super admin. Created only by the admin seed script. */
  ADMIN = 'ADMIN',
}

/** What a user does inside ONE department (a head of one department can be an officer in another). */
export enum MembershipRole {
  OFFICER = 'OFFICER',
  HEAD = 'HEAD',
}

export enum AssignmentType {
  /** Chosen by the system. */
  AUTOMATIC = 'AUTOMATIC',
  /** First officer chosen by a head or admin. */
  MANUAL = 'MANUAL',
  /** Replaces an officer who was already assigned. */
  REASSIGNMENT = 'REASSIGNMENT',
}

export enum RiskLevel {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
}

export enum ContactMethod {
  CALL = 'CALL',
  SMS = 'SMS',
  WHATSAPP = 'WHATSAPP',
  EMAIL = 'EMAIL',
  SOCIAL = 'SOCIAL',
  WEBSITE = 'WEBSITE',
  OTHER = 'OTHER',
}

export enum ReportStatus {
  SUBMITTED = 'SUBMITTED',
  UNDER_REVIEW = 'UNDER_REVIEW',
  LINKED = 'LINKED',
  CLOSED = 'CLOSED',
  REJECTED = 'REJECTED',
}

export enum IndicatorType {
  PHONE = 'PHONE',
  BANK_ACCOUNT = 'BANK_ACCOUNT',
  WALLET = 'WALLET',
  URL = 'URL',
  EMAIL = 'EMAIL',
  SOCIAL_HANDLE = 'SOCIAL_HANDLE',
}

export enum CaseSeverity {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export enum CaseStatus {
  OPEN = 'OPEN',
  INVESTIGATING = 'INVESTIGATING',
  ESCALATED = 'ESCALATED',
  RESOLVED = 'RESOLVED',
  CLOSED = 'CLOSED',
}

export enum ActionType {
  ACCOUNT_FREEZE_REQUESTED = 'ACCOUNT_FREEZE_REQUESTED',
  ESCALATED_TO_POLICE = 'ESCALATED_TO_POLICE',
  ESCALATED_TO_BANK = 'ESCALATED_TO_BANK',
  PLATFORM_TAKEDOWN_REQUESTED = 'PLATFORM_TAKEDOWN_REQUESTED',
  VICTIM_CONTACTED = 'VICTIM_CONTACTED',
  ADVISORY_ISSUED = 'ADVISORY_ISSUED',
}

export enum ActionStatus {
  PENDING = 'PENDING',
  DONE = 'DONE',
}

export enum AuditAction {
  CREATE = 'CREATE',
  UPDATE = 'UPDATE',
  DELETE = 'DELETE',
}

export enum MatchLevel {
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  NONE = 'NONE',
}
