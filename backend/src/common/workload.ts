import { ReportStatus } from './enums';
import { OPEN_CASE_STATUSES, UNTRIAGED_REPORT_STATUSES } from './lifecycle';

const list = (values: string[]) => values.map((v) => `'${v}'`).join(', ');

/**
 * The workload of an officer: reports that still need a decision, and linked reports while their case
 * is open. Automatic assignment, dashboards and workload lists all use this one condition, so that
 * they always show the same number.
 *
 * `r` and `c` are the aliases of the report and of its case (LEFT JOIN). Constants only, no user input.
 */
export const isWorkloadSql = (r: string, c: string): string =>
  `(${r}.status IN (${list(UNTRIAGED_REPORT_STATUSES)})
    OR (${r}.status = '${ReportStatus.LINKED}' AND ${c}.status IN (${list(OPEN_CASE_STATUSES)})))`;
