import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { reportsApi } from '../api/endpoints';
import AssignmentPanel from '../components/AssignmentPanel';
import { MatchBadge } from '../components/Badges';
import BankWarning from '../components/BankWarning';
import ConfirmationModal from '../components/ConfirmationModal';
import ConnectionsPanel from '../components/ConnectionsPanel';
import CopyButton from '../components/CopyButton';
import EvidencePanel from '../components/EvidencePanel';
import IndicatorTag from '../components/IndicatorTag';
import InternalNotes from '../components/InternalNotes';
import InvestigationPanel from '../components/InvestigationPanel';
import MatchPanel from '../components/MatchPanel';
import PageError from '../components/PageError';
import PageHeader from '../components/PageHeader';
import ReportProgress from '../components/ReportProgress';
import ReportTimeline from '../components/ReportTimeline';
import { PageSkeleton } from '../components/Skeleton';
import StatusBadge from '../components/StatusBadge';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useNotify } from '../hooks/useNotify';
import { CONTACT_METHODS } from '../utils/constants';
import { formatDate, formatDateTime, formatMoney } from '../utils/format';

export default function ReportDetailsPage() {
  const { id } = useParams();
  const { isStaff } = useAuth();
  const notify = useNotify();
  const navigate = useNavigate();
  const back = { to: '/reports', label: isStaff ? 'Reports' : 'My reports' };
  const { data: report, error, loading, refetch } = useApi(() => reportsApi.get(id), [id]);
  // Only staff see similar reports. The score changes with the status and the case.
  const matches = useApi(() => (isStaff && report ? reportsApi.matches(report.id) : Promise.resolve(null)), [isStaff, report?.id, report?.status, report?.caseId]);
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dialog, setDialog] = useState(null); // open dialog of the investigation panel

  if (loading && !report) return <PageSkeleton label="Loading the report…" />;
  if (error) return <PageError error={error} onRetry={refetch} what="report" back={back} />;

  const remove = async () => {
    setDeleting(true);
    try {
      await reportsApi.remove(report.id);
      notify.success(isStaff ? `${report.referenceNo} deleted.` : `${report.referenceNo} withdrawn.`);
      navigate('/reports');
    } catch {
      setDeleting(false);
      setConfirm(false);
    }
  };

  const canUpload = !['REJECTED', 'CLOSED'].includes(report.status) && (!isStaff || report.canTriage);

  return (
    <>
      <PageHeader title={<>{report.referenceNo}<CopyButton text={report.referenceNo} label="reference number" /></>} subtitle={report.title} back={back}>
        {report.canEdit && (
          <Link to={`/reports/${report.id}/edit`} className="btn btn-outline-primary">
            <i className="bi bi-pencil" aria-hidden="true" />Edit
          </Link>
        )}
        {(report.canWithdraw || (isStaff && report.canDelete)) && (
          <button type="button" className="btn btn-outline-danger" onClick={() => setConfirm(true)}>
            <i className="bi bi-trash" aria-hidden="true" />
            {isStaff ? 'Delete' : 'Withdraw'}
          </button>
        )}
      </PageHeader>

      <ReportProgress status={report.status} inCase={!!report.case} />

      <div className="row g-4">
        <div className={isStaff ? 'col-12 col-xl-7' : 'col-12 col-lg-8'}>
          {report.statusReason && ['REJECTED', 'CLOSED'].includes(report.status) && (
            <div className={`alert ${report.status === 'REJECTED' ? 'alert-danger' : 'alert-success'} mb-4`} role="status">
              <strong>{report.status === 'REJECTED' ? 'Why this report was rejected' : 'Why this report was closed'}</strong>
              <p className="mb-0">{report.statusReason}</p>
            </div>
          )}
          {isStaff && matches.data && <ConnectionsPanel report={report} matches={matches.data.matches} />}
          <section className="panel mb-4" aria-labelledby="details-title">
            <div className="panel-head">
              <h2 id="details-title">Report details</h2>
              <div className="d-flex gap-2 align-items-center">
                {isStaff && <MatchBadge score={report.matchScore} level={report.matchLevel} />}
                <StatusBadge status={report.status} />
              </div>
            </div>
            <div className="panel-body">
              <dl className="facts mb-3">
                <dt>Scam type</dt><dd>{report.scamType?.name}</dd>
                <dt>Contacted by</dt><dd>{CONTACT_METHODS[report.contactMethod]}</dd>
                <dt>Happened on</dt><dd>{formatDate(report.incidentDate)}</dd>
                <dt>Money lost</dt><dd className="amount">{formatMoney(report.amountLost)}</dd>
                <dt>Submitted</dt><dd>{formatDateTime(report.createdAt)}</dd>
                {report.resolvedAt && (<><dt>Finished</dt><dd>{formatDateTime(report.resolvedAt)}</dd></>)}
                {!isStaff && report.department && (<><dt>Handled by</dt><dd>{report.department.name}</dd></>)}
                {isStaff && report.reporter && (<><dt>Reporter</dt><dd>{report.reporter.fullName} <span className="text-muted-strong small">({report.reporter.email})</span></dd></>)}
                {report.case && (
                  <>
                    <dt>Case</dt>
                    <dd>
                      {isStaff ? <Link to={`/cases/${report.caseId}`}>{report.case.caseNumber}</Link> : report.case.caseNumber}{' '}
                      <StatusBadge kind="case" status={report.case.status} />
                    </dd>
                  </>
                )}
              </dl>
              <h3 className="h6">What happened</h3>
              <p style={{ whiteSpace: 'pre-line', maxWidth: '75ch' }}>{report.description}</p>
              <h3 className="h6">Scammer details</h3>
              {report.indicators.length ? (
                <div>{report.indicators.map((i) => <IndicatorTag key={i.id} indicator={i} showFull={isStaff} />)}</div>
              ) : (
                <p className="small text-muted-strong mb-0">None given.</p>
              )}
              {!isStaff && report.indicators.length > 0 && <p className="footnote mt-1 mb-0">Numbers are partly hidden here for privacy.{report.canEdit ? ' Open Edit to see them in full.' : ''}</p>}
            </div>
          </section>

          <EvidencePanel report={report} canUpload={canUpload} onUploaded={refetch} />

          <section className="panel" aria-labelledby="timeline-title">
            <div className="panel-head"><h2 id="timeline-title">History</h2></div>
            <div className="panel-body"><ReportTimeline events={report.timeline} /></div>
          </section>
        </div>

        <div className={isStaff ? 'col-12 col-xl-5' : 'col-12 col-lg-4'}>
          {isStaff ? (
            <>
              <AssignmentPanel report={report} onChanged={refetch} />
              {(report.canTriage || report.canAnswerReview) && <InvestigationPanel report={report} dialog={dialog} setDialog={setDialog} onChanged={refetch} />}
              <InternalNotes api={reportsApi} id={report.id} canWrite={report.canTriage} version={report.timeline.length} onAdded={refetch} />
              <MatchPanel report={report} matches={matches} onChanged={refetch} onAskHead={report.canAskHead ? () => setDialog('ask') : undefined} />
            </>
          ) : (
            <>
              <section className="panel" aria-labelledby="next-title">
                <div className="panel-head"><h2 id="next-title">What happens next</h2></div>
                <div className="panel-body small">
                  <ol className="ps-3 mb-3">
                    <li className="mb-2">A case officer reviews your report and compares it with earlier reports.</li>
                    <li className="mb-2">If other people reported the same scammer, the reports are grouped into a case.</li>
                    <li>Steps such as freeze requests appear in the history as they happen.</li>
                  </ol>
                  <p className="mb-0">Keep your reference number <strong>{report.referenceNo}</strong> for any follow-up with your bank.</p>
                </div>
              </section>
              {report.amountLost > 0 && report.status === 'SUBMITTED' && <BankWarning className="mt-4" />}
            </>
          )}
        </div>
      </div>

      <ConfirmationModal
        show={confirm}
        title={isStaff ? `Delete ${report.referenceNo}?` : `Withdraw ${report.referenceNo}?`}
        confirmLabel={isStaff ? 'Delete report' : 'Withdraw report'}
        busy={deleting}
        onCancel={() => setConfirm(false)}
        onConfirm={remove}
      >
        <p className="mb-0">
          {isStaff
            ? 'The report will be removed from lists, dashboards and matching. This is recorded in the audit log.'
            : 'The report will be removed and officers will no longer see it. You can file a new report at any time.'}
        </p>
      </ConfirmationModal>
    </>
  );
}
