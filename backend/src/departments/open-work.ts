import { EntityManager, Not } from 'typeorm';
import { Case } from '../cases/entities/case.entity';
import { CaseStatus } from '../common/enums';
import { FINAL_REPORT_STATUSES } from '../common/lifecycle';
import { Report } from '../reports/entities/report.entity';

/**
 * Unfinished reports and cases of a department, or of one person in it, as text:
 * "2 open report(s) and 1 open case(s)". Null when there are none.
 */
export async function openWork(
  manager: EntityManager,
  where: { departmentId: string; assignedOfficerId?: string },
): Promise<string | null> {
  const reports = await manager
    .createQueryBuilder(Report, 'r')
    .where(where)
    .andWhere('r.status <> ALL(:done)', { done: FINAL_REPORT_STATUSES })
    .getCount();
  // A RESOLVED case can be reopened and still has to be closed, so it counts as unfinished.
  const cases = await manager.count(Case, {
    where: { ...where, status: Not(CaseStatus.CLOSED) },
  });
  return reports + cases === 0 ? null : `${reports} open report(s) and ${cases} open case(s)`;
}
