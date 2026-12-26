import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDate, formatMoney, plural } from '../utils/format';
import { MatchBadge } from './Badges';
import ErrorState from './ErrorState';
import IndicatorTag from './IndicatorTag';
import LinkCaseDialog from './LinkCaseDialog';
import RelatedReportModal from './RelatedReportModal';
import ScoreRing from './ScoreRing';
import Spinner from './Spinner';
import StatusBadge from './StatusBadge';

const LINKABLE = ['SUBMITTED', 'UNDER_REVIEW'];

/** One similar report: how similar, why, and what became of it. */
function Match({ match: m, report, onView, onAskHead }) {
  return (
    <li className="border-top pt-3 mt-3">
      <div className="entry-head">
        <div className="min-w-0">
          <span className="ref-no">{m.report.referenceNo}</span>
          {!m.restricted && <span className="ms-2">{m.report.title}</span>}
        </div>
        <MatchBadge score={m.score} level={m.level} />
      </div>
      {!m.restricted && (
        <>
          <div className="d-flex flex-wrap gap-2 align-items-center small my-2">
            <StatusBadge status={m.report.status} />
            {m.report.case ? <Link to={`/cases/${m.report.case.id}`}>{m.report.case.caseNumber}</Link> : <span className="text-muted-strong">No case</span>}
            <span className="text-muted-strong">Submitted {formatDate(m.report.createdAt)}</span>
            <span className="amount text-muted-strong">{formatMoney(m.report.amountLost)}</span>
            {m.report.department?.id !== report.department.id && <span className="text-muted-strong">{m.report.department?.name}</span>}
          </div>
          <p className="small mb-2">
            {m.report.scamType?.name}{' '}
            <span className="text-muted-strong">({m.sameScamType ? 'same scam type' : 'other scam type'})</span>
          </p>
        </>
      )}
      <div>{m.sharedIndicators.map((s) => <IndicatorTag key={s.id} indicator={s} showFull shared />)}</div>
      <p className="footnote mb-2">{m.reasons.join(', ')}</p>
      {m.restricted ? (
        <p className="small text-muted-strong mb-0">
          <i className="bi bi-lock me-1" aria-hidden="true" />
          Handled by {m.report.department?.name}. You are not a member, so only the shared details are shown.{' '}
          {onAskHead && <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={onAskHead}>Ask your head</button>}
        </p>
      ) : m.canOpen ? (
        <Link to={`/reports/${m.report.id}`} className="btn btn-sm btn-outline-secondary">View related report<span className="visually-hidden"> {m.report.referenceNo}</span></Link>
      ) : (
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => onView(m.report)}>
          View related report<span className="visually-hidden"> {m.report.referenceNo}</span>
        </button>
      )}
    </li>
  );
}

/**
 * Staff-only panel: reports that share details with this one, with the live score. It never links
 * anything by itself: the officer looks at the related reports, then opens a new case or chooses an
 * existing one. Of a report in another department the API sends only the number, the department and
 * what is shared; onAskHead (if given) asks the department head to look at it.
 * matches: result of useApi with GET /reports/:id/matches, which the page also needs for its picture.
 */
export default function MatchPanel({ report, matches, onChanged, onAskHead }) {
  const { data, error, loading, refetch } = matches;
  const [linking, setLinking] = useState(false);
  const [viewed, setViewed] = useState(null);
  const sharedIds = useMemo(() => new Set(data?.matches.flatMap((m) => m.sharedIndicators.map((s) => s.id)) ?? []), [data]);

  if (loading && !data) return <div className="panel"><Spinner label="Checking for related reports…" /></div>;
  if (error) return <div className="panel"><ErrorState error={error} onRetry={refetch} /></div>;
  if (!data) return null;

  const level = data.liveScore >= 50 ? 'High similarity' : data.liveScore >= 20 ? 'Medium similarity' : data.liveScore ? 'Low similarity' : 'No matches found';
  const canLink = report.canTriage && !report.caseId && LINKABLE.includes(report.status) && !report.department.isOther;
  // Only reports the user may open can go into a new case, and a case belongs to one department.
  const candidates = data.matches.filter((m) => m.canOpen && !m.report.case && LINKABLE.includes(m.report.status) && m.report.department?.id === report.department.id);
  const shared = data.matches[0]?.sharedIndicators[0];
  const newCase = {
    departmentId: report.department.id,
    severity: data.liveScore >= 50 ? 'HIGH' : 'MEDIUM',
    title: shared ? `Reports sharing ${shared.maskedValue}` : '',
    reports: [report, ...candidates.map((m) => ({ ...m.report, matchScore: m.score, matchLevel: m.level }))]
      .map(({ id, referenceNo, title, matchScore, matchLevel }) => ({ id, referenceNo, title, matchScore, matchLevel })),
    chosen: [report.id],
  };

  return (
    <section className="panel" aria-labelledby="match-title">
      <div className="panel-head">
        <h2 id="match-title">Similar reports</h2>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={refetch} disabled={loading}>
          <i className="bi bi-arrow-clockwise" aria-hidden="true" />
          Recheck
        </button>
      </div>
      <div className="panel-body">
        <div className="d-flex align-items-center gap-3 mb-3">
          <ScoreRing score={data.liveScore} size="5rem" />
          <div>
            <h3 className="h6 mb-1">{level}</h3>
            <p className="small text-muted-strong mb-0">{data.matches.length ? `${plural(data.matches.length, 'other report')} share${data.matches.length === 1 ? 's' : ''} something with this one.` : 'This one stands alone so far.'}</p>
          </div>
        </div>
        <details className="footnote mb-3">
          <summary>How the score is calculated</summary>
          Score from shared details (phone/account/wallet +50, website +40, email +30, handle +20) plus same scam type (+10), dates within 14 days (+5)
          {data.trigramEnabled ? ' and similar wording (+10)' : ''}.
          {data.snapshotScore !== data.liveScore && <> Score at submission: {data.snapshotScore}.</>}
        </details>

        {data.matches.length > 0 && (
          <p className="alert alert-light border py-2 small mb-3">
            <i className="bi bi-info-circle me-1" aria-hidden="true" />
            Shared details do not prove that it is the same scammer. Compare the reports before you link them.
          </p>
        )}

        {report.case && (
          <p className="alert alert-info py-2 small mb-3">
            Already in <Link to={`/cases/${report.caseId}`}>{report.case.caseNumber}</Link>.
          </p>
        )}
        {data.suggestedCase && canLink && (
          <p className="small mb-3">
            A similar report is in <Link to={`/cases/${data.suggestedCase.id}`}>{data.suggestedCase.caseNumber}</Link> — {data.suggestedCase.title}{' '}
            <StatusBadge kind="case" status={data.suggestedCase.status} />
          </p>
        )}
        {canLink && (
          <div className="d-flex flex-wrap gap-2 mb-3">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setLinking(true)}>
              <i className="bi bi-link-45deg" aria-hidden="true" />
              Link to existing case
            </button>
            <Link to="/cases/new" state={newCase} className="btn btn-outline-primary btn-sm">
              <i className="bi bi-folder-plus" aria-hidden="true" />
              Create new case
            </Link>
          </div>
        )}

        {data.matches.length === 0 ? (
          <p className="text-muted-strong small mb-0">No other report shares a phone number, account, website, email or handle with this one.</p>
        ) : (
          <ul className="list-unstyled mb-0">
            {data.matches.map((m) => <Match key={m.report.referenceNo} match={m} report={report} onView={setViewed} onAskHead={onAskHead} />)}
          </ul>
        )}

        {data.indicators.length > 0 && (
          <div className="mt-3 pt-3 border-top">
            <div className="small fw-semibold mb-1">This report&apos;s details</div>
            {data.indicators.map((i) => (
              <IndicatorTag key={i.id} indicator={i} showFull shared={sharedIds.has(i.id)} />
            ))}
          </div>
        )}
      </div>

      <LinkCaseDialog show={linking} report={report} suggested={data.suggestedCase} onClose={() => setLinking(false)}
        onLinked={() => { setLinking(false); onChanged?.(); }} />
      <RelatedReportModal report={report} related={viewed} onClose={() => setViewed(null)} />
    </section>
  );
}
