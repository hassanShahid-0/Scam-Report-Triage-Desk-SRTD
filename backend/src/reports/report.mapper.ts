import { canAccessDepartment, managesDepartment } from '../common/department-scope';
import {
  CASE_TRANSITIONS,
  FINAL_REPORT_STATUSES,
  OFFICER_REPORT_TRANSITIONS,
  UNTRIAGED_REPORT_STATUSES,
} from '../common/lifecycle';
import { Role } from '../common/enums';
import { canOpenReport } from '../common/report-access';
import { isDepartmentRole, isStaff } from '../common/roles';
import { AuthUser } from '../common/types';
import { Indicator } from '../indicators/indicator.entity';
import { Report } from './entities/report.entity';

/**
 * Explicit response mapping per role (data minimisation, Section 3):
 * - lists always show masked indicators;
 * - staff-only fields (officerNotes, flags, match score, assigned officer, reporter
 *   identity) are never included for reporters.
 */
export function toIndicatorView(indicator: Indicator, includeFullValue: boolean) {
  return {
    id: indicator.id,
    type: indicator.type,
    maskedValue: indicator.maskedValue,
    ...(includeFullValue ? { value: indicator.normalizedValue } : {}),
  };
}

/** Nobody works on it yet and nobody has decided about it. The same rule as the "unassigned" filter. */
export const isWaitingForOfficer = (report: Report): boolean =>
  !report.assignedOfficerId && UNTRIAGED_REPORT_STATUSES.includes(report.status);

export function toReportListItem(report: Report, user: AuthUser) {
  const base = {
    id: report.id,
    referenceNo: report.referenceNo,
    title: report.title,
    status: report.status,
    statusReason: report.statusReason,
    incidentDate: report.incidentDate,
    contactMethod: report.contactMethod,
    amountLost: report.amountLost,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
    scamType: report.scamType ? { id: report.scamType.id, name: report.scamType.name } : null,
    indicators: (report.indicators ?? []).map((i) => toIndicatorView(i, false)),
  };
  if (!isStaff(user.role)) return base;
  return {
    ...base,
    flagged: report.flagged,
    matchScore: report.matchScore,
    matchLevel: report.matchLevel,
    department: report.department
      ? {
          id: report.department.id,
          name: report.department.name,
          isOther: report.department.isOther,
        }
      : null,
    escalated: !!report.escalatedAt && isWaitingForOfficer(report),
    headReview: !!report.headReviewAt,
    assignedAt: report.assignedAt,
    assignedOfficer: report.assignedOfficer
      ? { id: report.assignedOfficer.id, fullName: report.assignedOfficer.fullName }
      : null,
    caseId: report.caseId,
    case: report.case
      ? { id: report.case.id, caseNumber: report.case.caseNumber, status: report.case.status }
      : null,
    reporter: report.reporter
      ? { id: report.reporter.id, fullName: report.reporter.fullName }
      : null,
  };
}

/**
 * A report seen from another record (a match or an indicator). `restricted`: it belongs to another
 * department, so only its number and department are given. `canOpen`: the user may open the full
 * report. Needs the relations department, scamType, assignedOfficer and case.
 */
export function toRelatedReport(report: Report, user: AuthUser) {
  const department = report.department
    ? { id: report.department.id, name: report.department.name }
    : null;
  if (!canAccessDepartment(user, report.departmentId)) {
    return {
      restricted: true,
      canOpen: false,
      report: { referenceNo: report.referenceNo, department },
    };
  }
  return {
    restricted: false,
    canOpen: canOpenReport(user, {
      ...report,
      caseOfficerId: report.case?.assignedOfficerId ?? null,
    }),
    report: {
      id: report.id,
      referenceNo: report.referenceNo,
      title: report.title,
      status: report.status,
      createdAt: report.createdAt,
      incidentDate: report.incidentDate,
      amountLost: report.amountLost,
      department,
      scamType: report.scamType ? { id: report.scamType.id, name: report.scamType.name } : null,
      assignedOfficer: report.assignedOfficer
        ? { id: report.assignedOfficer.id, fullName: report.assignedOfficer.fullName }
        : null,
      case: report.case
        ? { id: report.case.id, caseNumber: report.case.caseNumber, status: report.case.status }
        : null,
    },
  };
}

/** `latestNote` is only for staff; reporters must never receive it. */
export function toReportDetail(
  report: Report,
  user: AuthUser,
  timeline: unknown[],
  latestNote: string | null = null,
) {
  const staff = isStaff(user.role);
  const owner = report.reporterId === user.id;
  const base = {
    ...toReportListItem(report, user),
    description: report.description,
    indicators: (report.indicators ?? []).map((i) => toIndicatorView(i, staff || owner)),
    evidence: (report.evidence ?? [])
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((e) => ({
        id: e.id,
        originalName: e.originalName,
        mimeType: e.mimeType,
        sizeBytes: e.sizeBytes,
        createdAt: e.createdAt,
        uploadedBy: staff
          ? { id: e.uploadedById, fullName: e.uploadedBy?.fullName ?? null }
          : { label: e.uploadedById === user.id ? 'You' : 'Case officer' },
      })),
    canEdit: owner && report.status === 'SUBMITTED',
    canWithdraw: owner && report.status === 'SUBMITTED',
    resolvedAt: report.resolvedAt,
    timeline,
  };
  if (!staff) {
    return {
      ...base,
      department: report.department
        ? { id: report.department.id, name: report.department.name }
        : null,
      canChangeDepartment: base.canEdit && !report.staffRouted,
      case: report.case ? { caseNumber: report.case.caseNumber, status: report.case.status } : null,
    };
  }
  // Officers and heads work on reports; admins only read them.
  const worksOnReports = isDepartmentRole(user.role);
  const waiting = isWaitingForOfficer(report);
  const escalated = waiting && !!report.escalatedAt;
  const manages = managesDepartment(user, report.departmentId);
  const finished = FINAL_REPORT_STATUSES.includes(report.status);
  const canManage = manages && !finished && (!escalated || user.role === Role.ADMIN);
  return {
    ...base,
    canTriage: worksOnReports,
    canAssign: canManage,
    canMove: canManage && !report.caseId,
    canEscalate: canManage && waiting && user.role === Role.HEAD,
    escalation: escalated ? { at: report.escalatedAt, reason: report.escalationReason } : null,
    headReview: report.headReviewAt
      ? { at: report.headReviewAt, reason: report.headReviewReason }
      : null,
    canAskHead: !manages && !finished && !report.headReviewAt,
    canAnswerReview: manages && !!report.headReviewAt,
    /** The newest internal note; all of them come from GET /reports/:id/notes. */
    officerNotes: latestNote,
    suggestedCaseId: report.suggestedCaseId,
    suggestedCase: report.suggestedCase
      ? {
          id: report.suggestedCase.id,
          caseNumber: report.suggestedCase.caseNumber,
          title: report.suggestedCase.title,
          status: report.suggestedCase.status,
        }
      : null,
    reporter: report.reporter
      ? { id: report.reporter.id, fullName: report.reporter.fullName, email: report.reporter.email }
      : null,
    allowedStatusTransitions: worksOnReports ? OFFICER_REPORT_TRANSITIONS[report.status] : [],
    canDelete: worksOnReports && !report.caseId,
    caseAllowedTransitions: report.case ? CASE_TRANSITIONS[report.case.status] : [],
  };
}
