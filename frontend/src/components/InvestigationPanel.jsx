import { useState } from 'react';
import { reportsApi } from '../api/endpoints';
import { useNotify } from '../hooks/useNotify';
import { REPORT_STATUS } from '../utils/constants';
import { formatDateTime } from '../utils/format';
import TextDialog from './TextDialog';

const MOVES = {
  UNDER_REVIEW: { label: 'Start investigation', icon: 'search', button: 'btn-primary' },
  CLOSED: { label: 'Resolve report', icon: 'check2-circle', button: 'btn-success', title: 'Resolve', variant: 'success' },
  REJECTED: { label: 'Reject report', icon: 'x-circle', button: 'btn-outline-danger', title: 'Reject', variant: 'danger' },
};
const STEP = {
  SUBMITTED: 'New report. Start the investigation when you begin to work on it. From then on the reporter can no longer change it.',
  UNDER_REVIEW: 'Under investigation. Link it to a case when it belongs to other reports, or finish it here.',
  LINKED: 'This report follows its case. To change its status, change the case or unlink the report there.',
  CLOSED: 'This report is finished.',
  REJECTED: 'This report is finished.',
};

/** The next steps with a report, and the question of an officer to the department head. */
export default function InvestigationPanel({ report, dialog, setDialog, onChanged }) {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  const moves = report.allowedStatusTransitions ?? [];
  const close = () => setDialog(null);

  const move = async (status, statusReason) => {
    await reportsApi.updateStatus(report.id, { status, statusReason });
    notify.success(`${report.referenceNo} is now ${REPORT_STATUS[status].label.toLowerCase()}.`);
    close();
    onChanged();
  };

  const start = async () => {
    setBusy(true);
    try {
      await move('UNDER_REVIEW');
    } catch {
      /* toast from the API layer */
    } finally {
      setBusy(false);
    }
  };

  const ask = async (reason) => {
    await reportsApi.askHead(report.id, reason);
    notify.success('Your department head was asked for a decision.');
    close();
    onChanged();
  };

  const answer = async (text) => {
    await reportsApi.answerOfficer(report.id, text);
    notify.success('Answer saved as an internal note.');
    close();
    onChanged();
  };

  const finishing = MOVES[dialog];
  return (
    <section className="panel mb-4" aria-labelledby="investigation-title">
      <div className="panel-head"><h2 id="investigation-title">Investigation</h2></div>
      <div className="panel-body">
        {report.headReview && (
          <div className="alert alert-warning py-2 small" role="status">
            <strong>Waiting for the department head</strong> since {formatDateTime(report.headReview.at)}: {report.headReview.reason}
            {report.canAnswerReview && (
              <div className="mt-2"><button type="button" className="btn btn-sm btn-primary" onClick={() => setDialog('answer')}>Answer the officer</button></div>
            )}
          </div>
        )}
        <p className="small text-muted-strong mb-3">{STEP[report.status]}</p>
        <div className="d-flex flex-wrap gap-2">
          {moves.map((status) => (
            <button key={status} type="button" className={`btn btn-sm ${MOVES[status].button}`} disabled={busy} onClick={() => (status === 'UNDER_REVIEW' ? start() : setDialog(status))}>
              <i className={`bi bi-${MOVES[status].icon}`} aria-hidden="true" />{MOVES[status].label}
            </button>
          ))}
          {report.canAskHead && (
            <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setDialog('ask')}>
              <i className="bi bi-arrow-up-circle" aria-hidden="true" />Ask the department head
            </button>
          )}
        </div>
      </div>

      <TextDialog show={!!finishing} title={`${finishing?.title} ${report.referenceNo}?`} label="Reason" hint="The reporter will see this." field="statusReason"
        confirmLabel={finishing?.label} confirmVariant={finishing?.variant} onSubmit={(reason) => move(dialog, reason)} onClose={close}>
        <p className="small">This is final: a finished report cannot be opened again.</p>
      </TextDialog>
      <TextDialog show={dialog === 'ask'} title="Ask the department head" label="What should the head decide?" hint="Only staff can see this." field="reason"
        confirmLabel="Send to head" onSubmit={ask} onClose={close}>
        <p className="small">Use this when you cannot decide alone, for example when a similar report belongs to another department. The report stays with you.</p>
      </TextDialog>
      <TextDialog show={dialog === 'answer'} title="Answer the officer" label="Your decision" hint="Saved as an internal note." field="answer"
        confirmLabel="Save answer" onSubmit={answer} onClose={close}>
        {report.headReview && <p className="small"><strong>Question:</strong> {report.headReview.reason}</p>}
      </TextDialog>
    </section>
  );
}
