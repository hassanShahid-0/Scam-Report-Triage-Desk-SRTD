import { useState } from 'react';
import { useNotify } from '../hooks/useNotify';
import ConfirmationModal from './ConfirmationModal';

/**
 * Asks before an account is disabled or enabled again. person: null, or { id, fullName, isActive }.
 * save(id, isActive): the API call, because heads and admins use different ones.
 */
export default function AccountStatusDialog({ person, save, onClose, onDone }) {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  const disable = person?.isActive;

  const submit = async () => {
    setBusy(true);
    try {
      await save(person.id, !disable);
      notify.success(`The account of ${person.fullName} is now ${disable ? 'disabled' : 'active'}.`);
      onDone();
    } catch {
      onClose(); // the API layer has shown why
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmationModal show={!!person} title={`${disable ? 'Disable' : 'Enable'} the account of ${person?.fullName}?`} confirmLabel={disable ? 'Disable account' : 'Enable account'}
      confirmVariant={disable ? 'danger' : 'primary'} busy={busy} onCancel={onClose} onConfirm={submit}>
      <p className="mb-0">
        {disable
          ? 'They are logged out at once and cannot log in again. Their open reports and cases stay assigned to them until a head gives them to somebody else.'
          : 'They can log in again with their old password.'}
      </p>
    </ConfirmationModal>
  );
}
