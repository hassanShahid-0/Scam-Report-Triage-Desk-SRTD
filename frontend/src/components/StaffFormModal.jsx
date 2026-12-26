import { useEffect, useState } from 'react';
import { getFieldErrors } from '../api/client';
import { headsApi, officersApi } from '../api/endpoints';
import { useNotify } from '../hooks/useNotify';
import { validateEmail, validatePassword } from '../utils/validation';
import ConfirmationModal from './ConfirmationModal';
import FormField from './FormField';

const KINDS = {
  officer: { api: officersApi, title: 'Add an officer', name: 'officer' },
  head: { api: headsApi, title: 'Add a department head', name: 'department head' },
};

/**
 * Creates or edits the account of an officer (heads and admins) or a department head (admins).
 * There is no role field, because the API decides the role from the endpoint.
 * person: the account to edit, from GET /officers/:id or /heads/:id; without it a new one is created.
 * departments: the ones the user may put this person into.
 */
export default function StaffFormModal({ show, kind, person = null, departments, onClose, onSaved }) {
  const notify = useNotify();
  const { api, title, name } = KINDS[kind];
  const [form, setForm] = useState({ fullName: '', email: '', password: '', departmentIds: [] });
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  // A head may work with an officer of another head as well. Then the account is not theirs to change.
  const canEditAccount = !person || person.canEditAccount;
  const only = !person && departments.length === 1 ? departments[0] : null;
  const elsewhere = person?.departments.filter((d) => !departments.some((own) => own.id === d.id)) ?? [];

  useEffect(() => {
    if (!show) return;
    const position = { officer: 'OFFICER', head: 'HEAD' }[kind];
    setForm({
      fullName: person?.fullName ?? '',
      email: person?.email ?? '',
      password: '',
      departmentIds: person?.departments.filter((d) => d.membershipRole === position && departments.some((own) => own.id === d.id)).map((d) => d.id) ?? [],
    });
    setErrors({});
    setShowPassword(false);
    // Only when the dialog opens: typed text must survive a refresh of the page behind it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  const change = (field, value) => {
    setForm({ ...form, [field]: value });
    setErrors({ ...errors, [field]: undefined });
  };
  const set = (field) => (e) => change(field, e.target.value);
  const toggle = (id, checked) => change('departmentIds', checked ? [...form.departmentIds, id] : form.departmentIds.filter((d) => d !== id));

  const submit = async () => {
    const fullName = form.fullName.trim();
    const email = form.email.trim();
    const departmentIds = only ? [only.id] : form.departmentIds;
    const next = {};
    if (canEditAccount) {
      if (fullName.length < 2 || fullName.length > 100) next.fullName = 'Enter the full name (2 to 100 characters)';
      next.email = validateEmail(email);
      if (!person || form.password) next.password = validatePassword(form.password);
    }
    if (departmentIds.length === 0) next.departmentIds = 'Choose at least one department';
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const account = canEditAccount && { fullName, email, ...(form.password && { password: form.password }) };
    setBusy(true);
    try {
      const saved = await (person ? api.update(person.id, { ...account, departmentIds }) : api.create({ ...account, departmentIds }));
      notify.success(person ? `The account of ${saved.fullName} is saved.` : `Account created. ${saved.fullName} can log in as ${saved.email}.`);
      onSaved(saved);
    } catch (err) {
      const fields = getFieldErrors(err);
      if (err.response?.status === 409) {
        // Either the email is taken or the person still has open work in a department they would leave.
        const field = /email/i.test(err.response.data.message) ? 'email' : 'departmentIds';
        fields[field] = err.response.data.message;
      }
      setErrors(fields);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmationModal show={show} title={person ? `Edit ${person.fullName}` : title} confirmLabel={person ? 'Save changes' : 'Create account'} confirmVariant="primary" busy={busy} onCancel={onClose} onConfirm={submit}>
      {canEditAccount ? (
        <>
          <FormField name="fullName" label="Full name" required maxLength={100} autoComplete="off" value={form.fullName} onChange={set('fullName')} error={errors.fullName} />
          <FormField name="email" type="email" label="Email" required maxLength={160} autoComplete="off" value={form.email} onChange={set('email')} error={errors.email} />
          <FormField name="password" type={showPassword ? 'text' : 'password'} label={person ? 'New password (optional)' : 'First password'} required={!person} maxLength={72} autoComplete="new-password" value={form.password} onChange={set('password')} error={errors.password}
            hint={person ? 'Leave it empty to keep the current one. A new password logs this person out everywhere.' : 'At least 8 characters, with a letter and a digit. Give it to the person privately; they can change it on their profile page.'} />
          <div className="form-check mb-3">
            <input className="form-check-input" type="checkbox" id="staff-show-password" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
            <label className="form-check-label" htmlFor="staff-show-password">Show the password</label>
          </div>
        </>
      ) : (
        <p className="small">{person.fullName} also works in {elsewhere.map((d) => d.name).join(' and ')}. Only an admin can change the name, email and password.</p>
      )}
      {only ? (
        <p className="mb-0">Department: <strong>{only.name}</strong></p>
      ) : (
        <fieldset aria-describedby={errors.departmentIds ? 'staff-departments-error' : undefined}>
          <legend className="form-label fw-semibold fs-6">{kind === 'head' ? 'Heads these departments' : 'Works in these departments'}</legend>
          {departments.map((d) => (
            <div className="form-check" key={d.id}>
              <input className="form-check-input" type="checkbox" id={`staff-dept-${d.id}`} checked={form.departmentIds.includes(d.id)} onChange={(e) => toggle(d.id, e.target.checked)} />
              <label className="form-check-label" htmlFor={`staff-dept-${d.id}`}>{d.name}</label>
            </div>
          ))}
          {errors.departmentIds && <div id="staff-departments-error" className="invalid-feedback d-block" role="alert">{errors.departmentIds}</div>}
          {person && <div className="form-text">Before the {name} can leave a department, their open reports and cases there need somebody else.</div>}
        </fieldset>
      )}
    </ConfirmationModal>
  );
}
