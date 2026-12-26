import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { getErrorMessage, getFieldErrors } from '../api/client';
import Alert from '../components/Alert';
import Avatar from '../components/Avatar';
import FormField from '../components/FormField';
import { useAuth } from '../hooks/useAuth';
import { useNotify } from '../hooks/useNotify';
import { focusFirstError, validateEmail } from '../utils/validation';
import AuthLayout from './AuthLayout';

/** Always while developing; a build shows them only for a demonstration (docker-compose.yml). */
const SHOW_DEMO_ACCOUNTS = import.meta.env.DEV || import.meta.env.VITE_SHOW_DEMO_ACCOUNTS === 'true';
const DEMO_PASSWORD = 'Demo@1234';
const DEMO_ACCOUNTS = [
  { role: 'Super admin', email: 'admin@srtd.test' },
  { role: 'Department head', email: 'head1@srtd.test' },
  { role: 'Case officer', email: 'officer1@srtd.test' },
  { role: 'Reporter', email: 'reporter1@srtd.test' },
];

export default function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const notify = useNotify();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [attempts, setAttempts] = useState(0); // failed ones: the key starts the shake again

  if (isAuthenticated) return <Navigate to="/dashboard" replace />;

  const onChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setErrors({ ...errors, [e.target.name]: undefined });
  };

  const submit = async ({ email, password }) => {
    const next = {};
    const emailError = validateEmail(email);
    if (emailError) next.email = emailError;
    if (!password) next.password = 'Enter your password';
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return focusFirstError(next);

    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      notify.success(`Welcome back, ${user.fullName.split(' ')[0]}.`);
      navigate(location.state?.from?.pathname ?? '/dashboard', { replace: true });
    } catch (err) {
      setErrors(getFieldErrors(err));
      setFormError(getErrorMessage(err));
      setAttempts((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const onSubmit = (e) => {
    e.preventDefault();
    submit(form);
  };

  const logInAs = (email) => {
    const account = { email, password: DEMO_PASSWORD };
    setForm(account);
    submit(account);
  };

  return (
    <AuthLayout>
      <h2 className="h2 mb-1">Log in</h2>
      <p className="text-muted-strong mb-4">Use the email and password you registered with.</p>
      {formError && <div key={attempts} className="is-wrong"><Alert>{formError}</Alert></div>}
      <form onSubmit={onSubmit} noValidate>
        <FormField name="email" type="email" label="Email" autoComplete="email" required value={form.email} onChange={onChange} error={errors.email} />
        <FormField name="password" type="password" label="Password" autoComplete="current-password" required value={form.password} onChange={onChange} error={errors.password} />
        <button type="submit" className="btn btn-primary w-100" disabled={submitting}>
          {submitting && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
          {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <p className="mt-4 mb-0">
        New here? <Link to="/register">Create a reporter account</Link>
      </p>
      {SHOW_DEMO_ACCOUNTS && (
        <section className="mt-4 pt-4 border-top" aria-labelledby="demo-title">
          <h3 id="demo-title" className="h6 mb-1">Try a demo account</h3>
          <p className="footnote mb-3">Synthetic data. The password of all of them is <code>{DEMO_PASSWORD}</code>.</p>
          <div className="demo-grid">
            {DEMO_ACCOUNTS.map(({ role, email }) => (
              <button key={email} type="button" onClick={() => logInAs(email)} disabled={submitting}>
                <Avatar name={role} size="2.1rem" />
                <span className="min-w-0"><strong>{role}</strong><small>{email}</small></span>
              </button>
            ))}
          </div>
        </section>
      )}
    </AuthLayout>
  );
}
