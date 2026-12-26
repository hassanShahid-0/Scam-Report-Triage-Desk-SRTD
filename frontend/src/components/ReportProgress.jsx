import { REPORT_STATUS } from '../utils/constants';
import ProgressSteps from './ProgressSteps';

/** Where a report stands: submitted, under review, linked to a case, closed. A rejected one ends after the review. */
export default function ReportProgress({ status, inCase }) {
  const steps = status === 'REJECTED' ? ['SUBMITTED', 'UNDER_REVIEW', 'REJECTED'] : ['SUBMITTED', 'UNDER_REVIEW', ...(status === 'CLOSED' && !inCase ? [] : ['LINKED']), 'CLOSED'];
  return <ProgressSteps statuses={REPORT_STATUS} steps={steps} status={status} label="Where this report stands" />;
}
