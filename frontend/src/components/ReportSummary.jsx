import { Link } from 'react-router-dom';
import { reportsApi, scamTypesApi } from '../api/endpoints';
import { useApi } from '../hooks/useApi';
import { CONTACT_METHODS } from '../utils/constants';
import { formatDate, formatMoney, plural } from '../utils/format';
import ErrorState from './ErrorState';
import IndicatorTag from './IndicatorTag';
import Spinner from './Spinner';

/** What was reported, short enough for a dialog: enough to decide which department should handle it. */
export default function ReportSummary({ id, link = true }) {
  const { data, error, loading, refetch } = useApi(() => Promise.all([reportsApi.get(id), scamTypesApi.list()]), [id]);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (loading || data?.[0].id !== id) return <Spinner label="Loading the report…" />;
  const [r, types] = data;
  const usual = types.find((t) => t.id === r.scamType?.id)?.department;
  const contact = r.contactMethod === 'OTHER' ? '' : `, by ${CONTACT_METHODS[r.contactMethod]}`;
  return (
    <div className="report-summary">
      <div className="d-flex flex-wrap justify-content-between gap-2 mb-2">
        <h3 className="mb-0">{r.title}</h3>
        {link && <Link to={`/reports/${r.id}`} className="small">Open the full report</Link>}
      </div>
      {r.escalation && <p className="note small"><strong>Why a head escalated it:</strong> {r.escalation.reason}</p>}
      <p className="report-text">{r.description}</p>
      <dl className="facts small mb-2">
        <dt>Scam type</dt><dd>{r.scamType?.name}{usual && <span className="text-muted-strong"> (usually {usual.name})</span>}</dd>
        <dt>Happened</dt><dd>{formatDate(r.incidentDate)}{contact}</dd>
        <dt>Money lost</dt><dd className="amount">{formatMoney(r.amountLost)}</dd>
        <dt>Evidence</dt><dd>{r.evidence.length ? plural(r.evidence.length, 'file') : 'None'}</dd>
      </dl>
      {r.indicators.map((i) => <IndicatorTag key={i.id} indicator={i} showFull />)}
    </div>
  );
}
