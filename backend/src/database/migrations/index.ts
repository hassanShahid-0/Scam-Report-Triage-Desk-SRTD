import { InitialSchema1797057078497 } from './1797057078497-InitialSchema';
import { AuditAppendOnly1797057100000 } from './1797057100000-AuditAppendOnly';
import { DepartmentsAndRoles1798020000000 } from './1798020000000-DepartmentsAndRoles';
import { OtherDepartmentAndRouting1798120000000 } from './1798120000000-OtherDepartmentAndRouting';
import { InvestigationAndIntelligence1798200000000 } from './1798200000000-InvestigationAndIntelligence';
import { ManagementAndAnalytics1798300000000 } from './1798300000000-ManagementAndAnalytics';

/** Explicit, ordered migration list (works on every OS without glob patterns). */
export const MIGRATIONS = [
  InitialSchema1797057078497,
  AuditAppendOnly1797057100000,
  DepartmentsAndRoles1798020000000,
  OtherDepartmentAndRouting1798120000000,
  InvestigationAndIntelligence1798200000000,
  ManagementAndAnalytics1798300000000,
];
