import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { indicatorsApi } from '../api/endpoints';
import { RiskBadge } from '../components/Badges';
import EmptyState from '../components/EmptyState';
import ErrorState from '../components/ErrorState';
import FormField from '../components/FormField';
import IndicatorTag from '../components/IndicatorTag';
import PageError from '../components/PageError';
import PageHeader from '../components/PageHeader';
import Pagination from '../components/Pagination';
import SeverityBadge from '../components/SeverityBadge';
import { PageSkeleton } from '../components/Skeleton';
import Spinner from '../components/Spinner';
import StatStrip from '../components/StatStrip';
import StatusBadge from '../components/StatusBadge';
import { useApi } from '../hooks/useApi';
import { useNotify } from '../hooks/useNotify';
import { INDICATOR_TYPES, REPEATED_MIN_REPORTS, RISK_LEVEL } from '../utils/constants';
import { formatDate, formatDateTime, formatMoney } from '../utils/format';

/** A paginated list below the facts. `row` renders one entry; entries of other departments are limited by the API. */
function RelatedList({ id, title, load, row, rowKey, empty }) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const { data, error, loading, refetch } = useApi(() => load({ page, limit }), [page, limit]);
  return (
    <section className="panel mb-4" aria-labelledby={`${id}-title`}>
      <div className="panel-head"><h2 id={`${id}-title`}>{title}</h2>{data && <span className="small text-muted-strong">{data.meta.total}</span>}</div>
      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : data.data.length === 0 ? (
        <EmptyState title={empty} />
      ) : (
        <>
          <ul className="list-group list-group-flush" aria-busy={loading}>
            {data.data.map((entry) => <li key={rowKey(entry)} className="list-group-item px-3 py-2">{row(entry)}</li>)}
          </ul>
          {data.meta.total > 10 && <div className="px-3 pb-2"><Pagination meta={data.meta} onPageChange={setPage} onLimitChange={(n) => { setLimit(n); setPage(1); }} /></div>}
        </>
      )}
    </section>
  );
}

const Closed = ({ number, department }) => (
  <>
    <span className="ref-no">{number}</span>
    <div className="small text-muted-strong"><i className="bi bi-lock me-1" aria-hidden="true" />Handled by {department?.name}</div>
  </>
);

function RiskPanel({ indicator, onSaved }) {
  const notify = useNotify();
  const chosen = indicator.riskSource === 'MANUAL' ? indicator.riskLevel : '';
  const [level, setLevel] = useState(chosen);
  const [busy, setBusy] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      onSaved(await indicatorsApi.setRisk(indicator.id, level || null));
      notify.success('Risk level saved.');
    } catch {
      /* toast from the API layer */
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel mb-4" aria-labelledby="risk-title">
      <div className="panel-head"><h2 id="risk-title">Risk level</h2><RiskBadge level={indicator.riskLevel} /></div>
      <div className="panel-body">
        {indicator.canSetRisk ? (
          <form onSubmit={save}>
            <FormField name="riskLevel" as="select" label="Set by" value={level} onChange={(e) => setLevel(e.target.value)}
              options={[{ value: '', label: 'Automatic, from the number of reports' }, ...Object.entries(RISK_LEVEL).map(([value, label]) => ({ value, label: `Staff: ${label}` }))]}
              hint={`Automatic: 1 report is low, 2 are medium, ${REPEATED_MIN_REPORTS} or more are high.`} />
            <button type="submit" className="btn btn-sm btn-primary" disabled={busy || level === chosen}>Save risk level</button>
          </form>
        ) : (
          <p className="small text-muted-strong mb-0">
            {indicator.riskSource === 'MANUAL' ? 'Set by staff.' : 'Follows the number of reports.'} Officers who work on one of the reports can change it.
          </p>
        )}
      </div>
    </section>
  );
}

/** One phone number, account, website, email or handle with the reports and cases it appears in. */
export default function IndicatorDetailsPage() {
  const { id } = useParams();
  const { data: i, error, loading, refetch, setData } = useApi(() => indicatorsApi.get(id), [id]);
  const back = { to: '/intelligence', label: 'Scam intelligence' };

  if (loading && !i) return <PageSkeleton />;
  if (error) return <PageError error={error} onRetry={refetch} what="scammer detail" back={back} />;

  return (
    <>
      <PageHeader title={i.value ?? i.maskedValue} back={back}
        subtitle={`${INDICATOR_TYPES[i.type].label}. ${i.repeated ? `Repeated: it appears in ${i.reportCount} reports of ${i.reporterCount} different people.` : `Appears in ${i.reportCount} report${i.reportCount === 1 ? '' : 's'}.`}`}>
        {i.repeated && <span className="badge bg-warning fs-6">Repeated</span>}
      </PageHeader>
      <StatStrip label="Numbers" items={[
        { label: 'Reports', count: i.reportCount, tone: 'ink' },
        { label: 'Active reports', count: i.activeReportCount, tone: 'review' },
        { label: 'Resolved reports', count: i.resolvedReportCount, tone: 'done' },
        { label: 'Cases', count: i.caseCount, tone: 'linked' },
      ]} />
      <div className="row g-4">
        <div className="col-12 col-lg-8">
          <RelatedList key={`r-${id}`} id="reports" title="Reports" empty="No reports" load={(params) => indicatorsApi.reports(id, params)} rowKey={(m) => m.report.referenceNo}
            row={({ restricted, canOpen, report: r }) => (restricted ? <Closed number={r.referenceNo} department={r.department} /> : (
              <>
                <div className="entry-head">
                  <span className="min-w-0">{canOpen ? <Link to={`/reports/${r.id}`} className="ref-no me-2">{r.referenceNo}</Link> : <span className="ref-no me-2">{r.referenceNo}</span>}{r.title}</span>
                  <StatusBadge status={r.status} />
                </div>
                <div className="meta-line">
                  <span>{r.scamType?.name}</span>
                  <span>Submitted {formatDate(r.createdAt)}</span>
                  <span className="amount">{formatMoney(r.amountLost)}</span>
                  <span>{r.assignedOfficer?.fullName ?? 'Nobody yet'}</span>
                  {r.case && <Link to={`/cases/${r.case.id}`}>{r.case.caseNumber}</Link>}
                </div>
              </>
            ))} />
          <RelatedList key={`c-${id}`} id="cases" title="Cases" empty="In no case yet" load={(params) => indicatorsApi.cases(id, params)} rowKey={(m) => m.case.caseNumber}
            row={({ restricted, case: c }) => (restricted ? <Closed number={c.caseNumber} department={c.department} /> : (
              <>
                <Link to={`/cases/${c.id}`} className="ref-no me-2">{c.caseNumber}</Link>{c.title}
                <div className="d-flex flex-wrap gap-2 mt-1"><SeverityBadge severity={c.severity} /><StatusBadge kind="case" status={c.status} /></div>
              </>
            ))} />
        </div>
        <div className="col-12 col-lg-4">
          <section className="panel mb-4" aria-labelledby="facts-title">
            <div className="panel-head"><h2 id="facts-title">Facts</h2></div>
            <div className="panel-body">
              <IndicatorTag indicator={i} showFull />
              <dl className="facts mt-2">
                <dt>First report</dt><dd>{formatDateTime(i.firstReportedAt)}</dd>
                <dt>Last report</dt><dd>{formatDateTime(i.lastReportedAt)}</dd>
                <dt>Reported loss</dt><dd className="amount">{formatMoney(i.totalLoss)}</dd>
              </dl>
              {!i.value && <p className="footnote mt-3 mb-0">Only staff who work on one of these reports see the full value.</p>}
            </div>
          </section>
          <RiskPanel key={`${id}-${i.riskSource}-${i.riskLevel}`} indicator={i} onSaved={setData} />
        </div>
      </div>
    </>
  );
}
