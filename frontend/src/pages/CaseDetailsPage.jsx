import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getFieldErrors } from '../api/client';
import { casesApi, reportsApi } from '../api/endpoints';
import { MatchBadge } from '../components/Badges';
import CaseEditModal from '../components/CaseEditModal';
import ConfirmationModal from '../components/ConfirmationModal';
import CopyButton from '../components/CopyButton';
import FormField from '../components/FormField';
import IndicatorTag from '../components/IndicatorTag';
import InternalNotes from '../components/InternalNotes';
import LinkGraph from '../components/LinkGraph';
import PageError from '../components/PageError';
import PageHeader from '../components/PageHeader';
import ProgressSteps from '../components/ProgressSteps';
import ReportTimeline from '../components/ReportTimeline';
import SeverityBadge from '../components/SeverityBadge';
import { PageSkeleton } from '../components/Skeleton';
import Spinner from '../components/Spinner';
import StatStrip from '../components/StatStrip';
import StatusBadge from '../components/StatusBadge';
import { useApi } from '../hooks/useApi';
import { useDebounce } from '../hooks/useDebounce';
import { useNotify } from '../hooks/useNotify';
import { ACTION_TYPES, CASE_STATUS } from '../utils/constants';
import { formatDate, formatDateTime, formatMoney, formatMoneyShort, plural } from '../utils/format';

const BACK = { to: '/cases', label: 'Cases' };
const GRAPH_MAX = 8; // reports in the picture; the list below has all of them
const MOVE_LABEL = {
  INVESTIGATING: 'Start investigating',
  ESCALATED: 'Escalate',
  RESOLVED: 'Mark resolved',
  CLOSED: 'Close case',
};

function LinkReportPicker({ caseData, onLinked }) {
  const notify = useNotify();
  const [term, setTerm] = useState('');
  const search = useDebounce(term, 350);
  const [busyId, setBusyId] = useState(null);
  const results = useApi(
    () => reportsApi.list({ unlinked: true, departmentId: caseData.department.id, status: 'SUBMITTED,UNDER_REVIEW', search: search || undefined, limit: 6, sort: '-matchScore' }),
    [search, caseData.reports.length],
  );
  const candidates = results.data?.data ?? [];

  const link = async (report) => {
    setBusyId(report.id);
    try {
      await casesApi.linkReport(caseData.id, report.id);
      notify.success(`${report.referenceNo} linked to ${caseData.caseNumber}.`);
      onLinked();
    } catch {
      /* 409 toast from the API layer (e.g. another officer linked it first) */
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="border-top pt-3 mt-3">
      <label htmlFor="link-search" className="form-label fw-semibold">Link another report</label>
      <input id="link-search" type="search" className="form-control mb-2" placeholder="Search by reference, title, phone or account" value={term} onChange={(e) => setTerm(e.target.value)} />
      {results.loading && !results.data ? (
        <Spinner small label="Searching…" />
      ) : candidates.length === 0 ? (
        <p className="small text-muted-strong mb-0">None of the reports you can open is waiting for a case.</p>
      ) : (
        <ul className="list-group">
          {candidates.map((r) => (
            <li key={r.id} className="list-group-item d-flex flex-wrap justify-content-between align-items-center gap-2">
              <span className="min-w-0">
                <Link to={`/reports/${r.id}`} className="ref-no me-2">{r.referenceNo}</Link>
                <span className="small">{r.title}</span>
                <span className="ms-2"><MatchBadge score={r.matchScore} level={r.matchLevel} /></span>
              </span>
              <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => link(r)} disabled={busyId === r.id}>
                Link<span className="visually-hidden"> {r.referenceNo}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ActionsPanel({ caseData, onChanged }) {
  const notify = useNotify();
  const readOnly = caseData.status === 'CLOSED' || !caseData.canEdit;
  const blank = { type: 'ACCOUNT_FREEZE_REQUESTED', note: '', status: 'PENDING', visibleToReporter: true };
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const add = async (e) => {
    e.preventDefault();
    if (form.note.trim().length < 3) {
      setErrors({ note: 'Describe what was done (at least 3 characters)' });
      return;
    }
    setBusy(true);
    try {
      await casesApi.addAction(caseData.id, { ...form, note: form.note.trim() });
      notify.success(`${ACTION_TYPES[form.type]} recorded.`);
      setForm(blank);
      setErrors({});
      onChanged();
    } catch (err) {
      setErrors(getFieldErrors(err));
    } finally {
      setBusy(false);
    }
  };

  const patch = async (action, body, message) => {
    try {
      await casesApi.updateAction(action.id, body);
      notify.success(message);
      onChanged();
    } catch {
      /* toast from API layer */
    }
  };

  return (
    <section className="panel" aria-labelledby="actions-title">
      <div className="panel-head"><h2 id="actions-title">Actions</h2><span className="small text-muted-strong">Simulation: nothing is sent to real institutions</span></div>
      <div className="panel-body">
        {caseData.actions.length === 0 ? (
          <p className="small text-muted-strong">No actions recorded yet.</p>
        ) : (
          <ol className="timeline mb-4" aria-label="Actions on this case">
            {caseData.actions.map((a) => (
              <li key={a.id} className="kind-ACTION">
                <span className="dot"><i className="bi bi-lightning-charge" aria-hidden="true" /></span>
                <div className="d-flex flex-wrap gap-2 align-items-center">
                  <span className="t-title">{ACTION_TYPES[a.type]}</span>
                  <StatusBadge kind="action" status={a.status} />
                  <span className={`badge ${a.visibleToReporter ? 'bg-info' : 'bg-secondary'}`}>
                    <i className={`bi ${a.visibleToReporter ? 'bi-eye' : 'bi-eye-slash'} me-1`} aria-hidden="true" />
                    {a.visibleToReporter ? 'Visible to reporters' : 'Internal'}
                  </span>
                </div>
                <div className="t-meta">{formatDateTime(a.createdAt)} by {a.performedBy?.fullName}{a.completedAt && <>, done {formatDateTime(a.completedAt)}</>}</div>
                <p className="t-detail">{a.note}</p>
                {!readOnly && (
                  <div className="d-flex flex-wrap gap-2 mt-1">
                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => patch(a, { status: a.status === 'DONE' ? 'PENDING' : 'DONE' }, a.status === 'DONE' ? 'Action reopened.' : 'Action marked done.')}>
                      {a.status === 'DONE' ? 'Reopen' : 'Mark done'}
                    </button>
                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => patch(a, { visibleToReporter: !a.visibleToReporter }, a.visibleToReporter ? 'Hidden from reporters.' : 'Now visible to reporters.')}>
                      {a.visibleToReporter ? 'Hide from reporters' : 'Show to reporters'}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}

        {readOnly ? (
          <p className="small text-muted-strong mb-0">
            {caseData.canEdit ? 'The case is closed, so no further actions can be added.' : 'The officers of this case and the department head record the actions.'}
          </p>
        ) : (
          <form onSubmit={add} noValidate className="border-top pt-3">
            <h3 className="h6">Record an action</h3>
            <div className="row">
              <div className="col-md-7">
                <FormField name="actionType" as="select" label="Action" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}
                  options={Object.entries(ACTION_TYPES).map(([value, label]) => ({ value, label }))} />
              </div>
              <div className="col-md-5">
                <FormField name="actionStatus" as="select" label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}
                  options={[{ value: 'PENDING', label: 'Pending' }, { value: 'DONE', label: 'Done' }]} />
              </div>
            </div>
            <FormField name="note" as="textarea" rows={2} label="Note" required value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} error={errors.note} />
            <div className="form-check mb-3">
              <input className="form-check-input" type="checkbox" id="action-visible" checked={form.visibleToReporter} onChange={(e) => setForm({ ...form, visibleToReporter: e.target.checked })} />
              <label className="form-check-label" htmlFor="action-visible">Show this action on the reporters&apos; timelines</label>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
              Record action
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

export default function CaseDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const notify = useNotify();
  const { data: c, error, loading, refetch } = useApi(() => casesApi.get(id), [id]);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(null); // { kind: 'delete' | 'close' | 'unlink', report? }
  const [busy, setBusy] = useState(false);

  if (loading && !c) return <PageSkeleton label="Loading the case…" />;
  if (error) return <PageError error={error} onRetry={refetch} what="case" back={BACK} />;

  const readOnly = c.status === 'CLOSED' || !c.canEdit;
  const shared = new Set(c.sharedIndicators.map((s) => s.id));
  const connected = c.reports
    .map((r) => ({ key: r.id, title: r.referenceNo, note: r.title, to: r.canOpen ? `/reports/${r.id}` : undefined, details: r.indicators.map((i) => i.id).filter((id) => shared.has(id)) }))
    .filter((r) => r.details.length > 0)
    .slice(0, GRAPH_MAX);
  const notMine = 'The officers of this case and the department head can change it.';

  const move = async (status) => {
    setBusy(true);
    try {
      await casesApi.update(c.id, { status });
      notify.success(`${c.caseNumber} is now ${CASE_STATUS[status].label.toLowerCase()}.`);
      setConfirm(null);
      refetch();
    } catch {
      /* 409 toast */
    } finally {
      setBusy(false);
    }
  };

  const save = async (form) => {
    await casesApi.update(c.id, form);
    notify.success('Case details saved.');
    setEditing(false);
    refetch();
  };

  const runConfirm = async () => {
    setBusy(true);
    try {
      if (confirm.kind === 'delete') {
        await casesApi.remove(c.id);
        notify.success(`${c.caseNumber} deleted. Its reports are back under review.`);
        navigate('/cases');
        return;
      }
      if (confirm.kind === 'unlink') {
        await casesApi.unlinkReport(c.id, confirm.report.id);
        notify.success(`${confirm.report.referenceNo} unlinked and back under review.`);
      }
      if (confirm.kind === 'close') {
        await casesApi.update(c.id, { status: 'CLOSED' });
        notify.success(`${c.caseNumber} closed.`);
      }
      setConfirm(null);
      refetch();
    } catch {
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title={<>{c.caseNumber}<CopyButton text={c.caseNumber} label="case number" /></>} subtitle={c.title} back={BACK}>
        {!readOnly && (
          <button type="button" className="btn btn-outline-primary" onClick={() => setEditing(true)}>
            <i className="bi bi-pencil" aria-hidden="true" />Edit details
          </button>
        )}
        {c.canDelete && (
          <button type="button" className="btn btn-outline-danger" onClick={() => setConfirm({ kind: 'delete' })}>
            <i className="bi bi-trash" aria-hidden="true" />Delete
          </button>
        )}
      </PageHeader>

      <ProgressSteps statuses={CASE_STATUS} steps={['OPEN', 'INVESTIGATING', ...(c.status === 'ESCALATED' ? ['ESCALATED'] : []), 'RESOLVED', 'CLOSED']} status={c.status} label="Where this case stands" />
      <StatStrip label="Numbers of this case" items={[
        { label: 'Linked reports', count: c.stats.reportCount, tone: 'ink' },
        { label: 'Reported loss', count: formatMoneyShort(c.stats.totalLoss), tone: 'flagged' },
        { label: 'Shared details', count: c.sharedIndicators.length, tone: 'linked' },
        { label: 'Actions', count: c.stats.actionCount, note: c.stats.pendingActions ? `${c.stats.pendingActions} pending` : undefined, tone: 'done' },
      ]} />

      <div className="row g-4">
        <div className="col-12 col-xl-7">
          <section className="panel mb-4" aria-labelledby="status-title">
            <div className="panel-head">
              <h2 id="status-title">Status</h2>
              <div className="d-flex gap-2"><SeverityBadge severity={c.severity} /><StatusBadge kind="case" status={c.status} /></div>
            </div>
            <div className="panel-body">
              {c.allowedTransitions.length > 0 ? (
                <div className="d-flex flex-wrap gap-2 mb-3">
                  {c.allowedTransitions.map((s) => (
                    <button key={s} type="button" className={`btn btn-sm ${s === 'CLOSED' ? 'btn-outline-dark' : 'btn-outline-primary'}`} disabled={busy}
                      onClick={() => (s === 'CLOSED' ? setConfirm({ kind: 'close' }) : move(s))}>
                      {s === 'INVESTIGATING' && c.status === 'RESOLVED' ? 'Reopen investigation' : s === 'INVESTIGATING' && c.status === 'ESCALATED' ? 'Return to investigating' : MOVE_LABEL[s]}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="small text-muted-strong">{c.canEdit ? 'This case is closed. Its record is kept for reference.' : notMine}</p>
              )}
              <dl className="facts">
                <dt>Department</dt><dd>{c.department.name}</dd>
                <dt>Officer in charge</dt><dd>{c.assignedOfficer?.fullName}</dd>
                <dt>Opened</dt><dd>{formatDate(c.createdAt)} by {c.createdBy?.fullName}</dd>
                {c.resolvedAt && (<><dt>Resolved</dt><dd>{formatDate(c.resolvedAt)}</dd></>)}
                {c.closedAt && (<><dt>Closed</dt><dd>{formatDate(c.closedAt)}</dd></>)}
              </dl>
              {c.summary && <p className="mt-3 mb-0" style={{ maxWidth: '75ch' }}>{c.summary}</p>}
            </div>
          </section>

          {connected.length > 0 && (
            <section className="panel mb-4" aria-labelledby="connections-title">
              <div className="panel-head"><h2 id="connections-title">What connects these reports</h2>{connected.length === GRAPH_MAX && <span className="small text-muted-strong">The first {GRAPH_MAX}</span>}</div>
              <div className="panel-body">
                <LinkGraph label="Details shared by two or more reports of this case" reports={connected}
                  details={c.sharedIndicators.map((s) => ({ id: s.id, type: s.type, value: s.value ?? s.maskedValue }))} />
                <p className="footnote mt-3 mb-0">Point at a detail to see which reports contain it.</p>
              </div>
            </section>
          )}

          <section className="panel mb-4" aria-labelledby="reports-title">
            <div className="panel-head"><h2 id="reports-title">Linked reports</h2><span className="small text-muted-strong">{plural(c.reports.length, 'report')}</span></div>
            <div className="panel-body">
              {c.reports.length === 0 ? (
                <p className="small text-muted-strong">No reports linked yet.</p>
              ) : (
                <ul className="list-unstyled mb-0">
                  {c.reports.map((r) => (
                    <li key={r.id} className="border-top py-2">
                      <div className="entry-head">
                        <span className="min-w-0">
                          {r.canOpen ? <Link to={`/reports/${r.id}`} className="ref-no me-2">{r.referenceNo}</Link> : <span className="ref-no me-2">{r.referenceNo}</span>}{r.title}
                        </span>
                        {!readOnly && (
                          <button type="button" className="btn btn-sm btn-link text-danger p-0" onClick={() => setConfirm({ kind: 'unlink', report: r })}>
                            Unlink<span className="visually-hidden"> {r.referenceNo}</span>
                          </button>
                        )}
                      </div>
                      <div className="meta-line">
                        <span>{r.reporter?.fullName ?? <><i className="bi bi-lock me-1" aria-hidden="true" />{r.assignedOfficer ? `Report of ${r.assignedOfficer.fullName}` : 'Not your report'}</>}</span>
                        <span>{r.scamType?.name}</span>
                        <span>{formatDate(r.incidentDate)}</span>
                        <span className="amount">{formatMoney(r.amountLost)}</span>
                        <StatusBadge status={r.status} />
                      </div>
                      <div className="mt-1">{r.indicators.map((i) => <IndicatorTag key={i.id} indicator={i} showFull shared={shared.has(i.id)} />)}</div>
                    </li>
                  ))}
                </ul>
              )}
              {c.canLink && <LinkReportPicker caseData={c} onLinked={refetch} />}
            </div>
          </section>
          <ActionsPanel caseData={c} onChanged={refetch} />
        </div>

        <div className="col-12 col-xl-5">
          <InternalNotes api={casesApi} id={c.id} canWrite={!readOnly} version={c.timeline.length} onAdded={refetch} />
          <section className="panel" aria-labelledby="timeline-title">
            <div className="panel-head"><h2 id="timeline-title">Case timeline</h2></div>
            <div className="panel-body"><ReportTimeline events={c.timeline} label="Case history" /></div>
          </section>
        </div>
      </div>

      <CaseEditModal show={editing} caseData={c} onClose={() => setEditing(false)} onSaved={save} />

      <ConfirmationModal
        show={!!confirm}
        title={confirm?.kind === 'delete' ? `Delete ${c.caseNumber}?` : confirm?.kind === 'close' ? `Close ${c.caseNumber}?` : `Unlink ${confirm?.report?.referenceNo}?`}
        confirmLabel={confirm?.kind === 'delete' ? 'Delete case' : confirm?.kind === 'close' ? 'Close case' : 'Unlink report'}
        confirmVariant={confirm?.kind === 'close' ? 'dark' : 'danger'}
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={runConfirm}
      >
        {confirm?.kind === 'delete' && <p className="mb-0">The case has no actions, so it can be deleted. Its {c.stats.reportCount} linked report(s) go back to &quot;Under review&quot;.</p>}
        {confirm?.kind === 'close' && <p className="mb-0">Closing is final. {c.stats.reportCount > 0 && `The linked reports (${c.stats.reportCount}) will be closed too, and their reporters will see that.`}</p>}
        {confirm?.kind === 'unlink' && <p className="mb-0">The report goes back to &quot;Under review&quot; and can be linked to another case.</p>}
      </ConfirmationModal>
    </>
  );
}
