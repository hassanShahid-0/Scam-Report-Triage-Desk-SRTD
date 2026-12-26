import { headsApi, officersApi } from '../api/endpoints';
import { useManagedDepartments } from '../hooks/useDepartments';
import AccountStatusDialog from './AccountStatusDialog';
import StaffFormModal from './StaffFormModal';

/**
 * The dialogs behind the buttons "New", "Edit" and "Disable" for officers and heads.
 * dialog: null or { type: 'new' | 'edit' | 'status', person }.
 */
export default function StaffDialogs({ kind, dialog, onClose, onDone }) {
  const departments = useManagedDepartments();
  const { setStatus } = kind === 'head' ? headsApi : officersApi;
  const form = dialog?.type === 'new' || dialog?.type === 'edit';
  return (
    <>
      <StaffFormModal show={form} kind={kind} person={dialog?.type === 'edit' ? dialog.person : null} departments={departments} onClose={onClose} onSaved={onDone} />
      <AccountStatusDialog person={dialog?.type === 'status' ? dialog.person : null} save={setStatus} onClose={onClose} onDone={onDone} />
    </>
  );
}
