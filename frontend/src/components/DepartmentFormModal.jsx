import { useEffect, useState } from 'react';
import { getFieldErrors } from '../api/client';
import { departmentsApi } from '../api/endpoints';
import { useNotify } from '../hooks/useNotify';
import Alert from './Alert';
import ConfirmationModal from './ConfirmationModal';
import FormField from './FormField';

/** Super admin: add a department, or edit the given one. */
export default function DepartmentFormModal({ show, department, onClose, onSaved }) {
  const notify = useNotify();
  const [form, setForm] = useState({ name: '', description: '', isActive: true });
  const [errors, setErrors] = useState({});
  const [conflict, setConflict] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!show) return;
    setForm({ name: department?.name ?? '', description: department?.description ?? '', isActive: department?.isActive ?? true });
    setErrors({});
    setConflict(null);
  }, [show, department]);

  const set = (field) => (e) => {
    setForm({ ...form, [field]: e.target.value });
    setErrors({ ...errors, [field]: undefined });
  };

  const submit = async () => {
    const name = form.name.trim();
    if (name.length < 3 || name.length > 100) return setErrors({ name: 'Name must be 3 to 100 characters' });
    const body = { name, description: form.description.trim() };
    setBusy(true);
    setConflict(null);
    try {
      const saved = department
        ? await departmentsApi.update(department.id, { ...body, isActive: form.isActive })
        : await departmentsApi.create(body);
      notify.success(department ? `"${name}" saved.` : `"${name}" added.`);
      onSaved(saved);
    } catch (err) {
      setErrors(getFieldErrors(err));
      if (err.response?.status === 409) setConflict(err.response.data.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmationModal show={show} title={department ? `Edit "${department.name}"` : 'Add a department'} confirmLabel={department ? 'Save changes' : 'Add department'}
      confirmVariant="primary" busy={busy} onCancel={onClose} onConfirm={submit}>
      {conflict && <Alert variant="warning">{conflict}</Alert>}
      <FormField name="name" label="Name" required maxLength={100} value={form.name} onChange={set('name')} error={errors.name} />
      <FormField name="description" as="textarea" rows={2} label="Description" maxLength={500} value={form.description} onChange={set('description')} error={errors.description} />
      {department && (
        <div className="form-check form-switch">
          <input className="form-check-input" type="checkbox" role="switch" id="department-active" checked={form.isActive} disabled={department.isDefault || department.isOther} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
          <label className="form-check-label" htmlFor="department-active">Active</label>
          <div className="form-text">
            {department.isDefault || department.isOther ? 'This department always stays active, because new reports can arrive here at any time.' : 'An inactive department gets no new reports, and its members can no longer open its records.'}
          </div>
        </div>
      )}
    </ConfirmationModal>
  );
}
