import { CaseAction } from '../actions/action.entity';
import { AuditLog } from '../audit/audit-log.entity';
import { CaseStatusHistory } from '../cases/entities/case-status-history.entity';
import { Case } from '../cases/entities/case.entity';
import { DepartmentMembership } from '../departments/entities/department-membership.entity';
import { Department } from '../departments/entities/department.entity';
import { Indicator } from '../indicators/indicator.entity';
import { InternalNote } from '../notes/internal-note.entity';
import { Evidence } from '../reports/entities/evidence.entity';
import { ReportAssignment } from '../reports/entities/report-assignment.entity';
import { ReportStatusHistory } from '../reports/entities/report-status-history.entity';
import { Report } from '../reports/entities/report.entity';
import { ScamType } from '../scam-types/scam-type.entity';
import { User } from '../users/user.entity';

/** Explicit list (no glob) so the same config works on Windows, Linux, ts-node and dist. */
export const ENTITIES = [
  User,
  Department,
  DepartmentMembership,
  ScamType,
  Report,
  ReportAssignment,
  ReportStatusHistory,
  Indicator,
  Evidence,
  Case,
  CaseStatusHistory,
  CaseAction,
  InternalNote,
  AuditLog,
];
