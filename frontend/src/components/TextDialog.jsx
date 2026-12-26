import { useEffect, useState } from 'react';
import { getErrorMessage, getFieldErrors } from '../api/client';
import ConfirmationModal from './ConfirmationModal';
import FormField from './FormField';

/** Dialog that asks for one text (a reason or an answer). `field` is the name the API uses in its error messages. */
export default function TextDialog({ show, title, children, label, hint, field, confirmLabel, confirmVariant = 'primary', onSubmit, onClose }) {
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setText('');
    setError(null);
  }, [show]);

  const submit = async () => {
    if (text.trim().length < 3) {
      setError('Write at least 3 characters');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(text.trim());
    } catch (err) {
      setError(getFieldErrors(err)[field] ?? getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmationModal show={show} title={title} confirmLabel={confirmLabel} confirmVariant={confirmVariant} busy={busy} onCancel={onClose} onConfirm={submit}>
      {children}
      <FormField name="dialog-text" as="textarea" rows={3} label={label} required maxLength={500} hint={hint} value={text} error={error}
        onChange={(e) => { setText(e.target.value); setError(null); }} />
    </ConfirmationModal>
  );
}
