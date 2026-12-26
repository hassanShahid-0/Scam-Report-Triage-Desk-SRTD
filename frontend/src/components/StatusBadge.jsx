import { ACTION_STATUS, CASE_STATUS, REPORT_STATUS } from '../utils/constants';
import { Badge } from './Badges';

const STATUS = { report: REPORT_STATUS, case: CASE_STATUS, action: ACTION_STATUS };

/** Status of a report, a case (kind="case") or an action (kind="action"). */
export default function StatusBadge({ status, kind = 'report' }) {
  return <Badge meta={STATUS[kind][status]} fallback={status} />;
}
