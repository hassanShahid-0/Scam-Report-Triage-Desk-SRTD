import { useEffect, useState } from 'react';
import { casesApi } from '../api/endpoints';
import { useApi } from '../hooks/useApi';
import { useDebounce } from '../hooks/useDebounce';
import { useNotify } from '../hooks/useNotify';
import ConfirmationModal from './ConfirmationModal';
import Spinner from './Spinner';
import StatusBadge from './StatusBadge';

const LINKABLE_CASES = 'OPEN,INVESTIGATING,ESCALATED,RESOLVED';

/** Links a report to a case of its department. The officer always chooses the case and confirms. */
export default function LinkCaseDialog({ show, report, suggested, onClose, onLinked }) {
  const notify = useNotify();
  const [term, setTerm] = useState('');
  const search = useDebounce(term, 350);
  const [chosen, setChosen] = useState(null);
  const [busy, setBusy] = useState(false);
  const results = useApi(
    () => (show ? casesApi.list({ departmentId: report.department.id, status: LINKABLE_CASES, search: search || undefined, limit: 6, sort: '-updatedAt' }) : Promise.resolve(null)),
    [show, report.department.id, search],
  );

  useEffect(() => {
    setTerm('');
    setChosen(null);
  }, [show]);

  const found = results.data?.data ?? [];
  const usable = suggested && suggested.status !== 'CLOSED' ? suggested : null;
  const cases = usable && !search ? [usable, ...found.filter((c) => c.id !== usable.id)] : found;

  const link = async () => {
    setBusy(true);
    try {
      await casesApi.linkReport(chosen.id, report.id);
      notify.success(`${report.referenceNo} linked to ${chosen.caseNumber}.`);
      onLinked();
    } catch {
      /* 409 toast from the API layer (e.g. somebody linked it first) */
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmationModal show={show} title={`Link ${report.referenceNo} to a case`} confirmLabel={chosen ? `Link to ${chosen.caseNumber}` : 'Link'} confirmVariant="primary"
      confirmDisabled={!chosen} busy={busy} onCancel={onClose} onConfirm={link}>
      <label htmlFor="case-search" className="form-label fw-semibold">Find a case in {report.department.name}</label>
      <input id="case-search" type="search" className="form-control mb-3" placeholder="Case number or title" value={term} onChange={(e) => { setTerm(e.target.value); setChosen(null); }} />
      {results.loading && !results.data ? (
        <Spinner small label="Searching…" />
      ) : cases.length === 0 ? (
        <p className="small text-muted-strong mb-0">No case found that is still open for reports.</p>
      ) : (
        <fieldset>
          <legend className="visually-hidden">Cases</legend>
          {cases.map((c) => (
            <div key={c.id} className="form-check border-top py-2">
              <input className="form-check-input" type="radio" name="case" id={`case-${c.id}`} checked={chosen?.id === c.id} onChange={() => setChosen(c)} />
              <label className="form-check-label" htmlFor={`case-${c.id}`}>
                <span className="ref-no me-2">{c.caseNumber}</span>{c.title} <StatusBadge kind="case" status={c.status} />
                {c.id === usable?.id && <span className="badge bg-secondary ms-1">Suggested by matching</span>}
              </label>
            </div>
          ))}
        </fieldset>
      )}
    </ConfirmationModal>
  );
}
