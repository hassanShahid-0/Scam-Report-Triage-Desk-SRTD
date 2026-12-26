import { reportsApi } from '../api/endpoints';
import { useApi } from '../hooks/useApi';
import { CONTACT_METHODS } from '../utils/constants';
import { formatDate, formatMoney } from '../utils/format';
import ConfirmationModal from './ConfirmationModal';
import ErrorState from './ErrorState';
import IndicatorTag from './IndicatorTag';
import Spinner from './Spinner';
import StatusBadge from './StatusBadge';

/** What a colleague's matching report says, for comparing. The API leaves out the victim, the evidence and the notes. */
export default function RelatedReportModal({ report, related, onClose }) {
  const { data, error, loading, refetch } = useApi(
    () => (related ? reportsApi.relatedReport(report.id, related.id) : Promise.resolve(null)),
    [report.id, related?.id],
  );
  const r = data?.report;
  return (
    <ConfirmationModal show={!!related} wide title={`Related report ${related?.referenceNo ?? ''}`} onCancel={onClose}>
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : loading || !r || r.id !== related?.id ? (
        <Spinner label="Loading the report…" />
      ) : (
        <>
          <p className="small text-muted-strong">
            <i className="bi bi-lock me-1" aria-hidden="true" />
            {r.assignedOfficer?.fullName ?? 'Nobody yet'} works on this report. You see what was reported, but not by whom.
          </p>
          <h3 className="h6">{r.title}</h3>
          <p style={{ whiteSpace: 'pre-line' }}>{r.description}</p>
          <dl className="facts mb-3">
            <dt>Status</dt><dd><StatusBadge status={r.status} /></dd>
            {r.statusReason && (<><dt>Reason</dt><dd>{r.statusReason}</dd></>)}
            {r.case && (<><dt>Case</dt><dd>{r.case.caseNumber} <StatusBadge kind="case" status={r.case.status} /></dd></>)}
            <dt>Scam type</dt><dd>{r.scamType?.name}</dd>
            <dt>Contacted by</dt><dd>{CONTACT_METHODS[r.contactMethod]}</dd>
            <dt>Happened on</dt><dd>{formatDate(r.incidentDate)}</dd>
            <dt>Submitted</dt><dd>{formatDate(r.createdAt)}</dd>
            <dt>Money lost</dt><dd className="amount">{formatMoney(r.amountLost)}</dd>
          </dl>
          <div>{r.indicators.map((i) => <IndicatorTag key={i.id} indicator={i} showFull shared={i.shared} />)}</div>
          <p className="footnote mb-0">Why it matches: {data.reasons.join(', ')} (score {data.score}).</p>
        </>
      )}
    </ConfirmationModal>
  );
}
