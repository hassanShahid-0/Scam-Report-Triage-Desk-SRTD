import { useEffect, useState } from 'react';
import { getFieldErrors } from '../api/client';
import { caseTitleError } from '../utils/validation';
import CaseFields from './CaseFields';
import ConfirmationModal from './ConfirmationModal';

/** Edits title, summary, severity and officer of a case. onSaved(form) saves; it may throw an API error. */
export default function CaseEditModal({ show, caseData, onClose, onSaved }) {
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!show) return;
    setForm({ title: caseData.title, summary: caseData.summary ?? '', severity: caseData.severity, assignedOfficerId: caseData.assignedOfficer?.id });
    setErrors({});
    // Only when the dialog opens: a reload in the background must not throw away what somebody types.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  const submit = async () => {
    const title = caseTitleError(form.title);
    setErrors({ title });
    if (title) return;
    setBusy(true);
    try {
      await onSaved({ ...form, title: form.title.trim(), summary: form.summary.trim() });
    } catch (err) {
      setErrors(getFieldErrors(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmationModal show={show} title={`Edit ${caseData.caseNumber}`} confirmLabel="Save changes" confirmVariant="primary" busy={busy} onCancel={onClose} onConfirm={submit}>
      <CaseFields form={form} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} errors={errors} caseData={caseData} canChangeOfficer={caseData.canChangeOfficer} />
    </ConfirmationModal>
  );
}
