import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { getErrorMessage, getFieldErrors } from '../api/client';
import { casesApi, reportsApi } from '../api/endpoints';
import { MatchBadge } from '../components/Badges';
import CaseFields from '../components/CaseFields';
import EmptyState from '../components/EmptyState';
import ErrorState from '../components/ErrorState';
import PageHeader from '../components/PageHeader';
import Spinner from '../components/Spinner';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useDebounce } from '../hooks/useDebounce';
import { useNotify } from '../hooks/useNotify';
import { caseTitleError } from '../utils/validation';

/** Reports of the department that are in no case yet; every tick is a decision of the officer. */
function ReportPicker({ departmentId, offered, chosen, onToggle }) {
  const [term, setTerm] = useState('');
  const search = useDebounce(term, 350);
  const found = useApi(
    () => reportsApi.list({ unlinked: true, departmentId, status: 'SUBMITTED,UNDER_REVIEW', search: search || undefined, limit: 8, sort: '-matchScore' }),
    [departmentId, search],
  );
  // Chosen reports stay at the top, also when they do not match the search.
  const rows = useMemo(() => {
    const listed = found.data?.data ?? [];
    const first = [...chosen, ...(search ? [] : offered)];
    const all = [...first, ...listed];
    return all.filter((r, i) => all.findIndex((x) => x.id === r.id) === i);
  }, [found.data, chosen, offered, search]);

  return (
    <section className="panel" aria-labelledby="picker-title">
      <div className="panel-head">
        <h2 id="picker-title">Reports in this case</h2>
        <span className="small text-muted-strong">{chosen.length} chosen</span>
      </div>
      <div className="panel-body">
        <label htmlFor="report-search" className="form-label fw-semibold">Find reports</label>
        <input id="report-search" type="search" className="form-control mb-3" placeholder="Reference, title, phone or account" value={term} onChange={(e) => setTerm(e.target.value)} />
        {found.loading && !found.data ? (
          <Spinner small label="Searching…" />
        ) : found.error ? (
          <ErrorState error={found.error} onRetry={found.refetch} />
        ) : rows.length === 0 ? (
          <p className="small text-muted-strong mb-0">No report without a case found.</p>
        ) : (
          <fieldset>
            <legend className="visually-hidden">Reports to link</legend>
            {rows.map((r) => (
              <div key={r.id} className="form-check border-top py-2">
                <input className="form-check-input" type="checkbox" id={`pick-${r.id}`} checked={chosen.some((c) => c.id === r.id)} onChange={() => onToggle(r)} />
                <label className="form-check-label" htmlFor={`pick-${r.id}`}>
                  <span className="ref-no me-2">{r.referenceNo}</span>{r.title}{' '}
                  {r.matchScore > 0 && <MatchBadge score={r.matchScore} level={r.matchLevel} />}
                </label>
              </div>
            ))}
          </fieldset>
        )}
        <p className="footnote mt-3 mb-0">You can leave this empty and link reports later. A report can be in one case only.</p>
      </div>
    </section>
  );
}

/** New case: blank, from one report or from several. The match panel of a report opens it with suggestions. */
export default function CaseCreatePage() {
  const { user } = useAuth();
  const notify = useNotify();
  const navigate = useNavigate();
  const { state } = useLocation();
  const departments = useMemo(() => user.departments.filter((d) => !d.isOther), [user]); // a case needs a real department
  const [form, setForm] = useState(() => ({
    title: state?.title ?? '',
    summary: '',
    severity: state?.severity ?? 'MEDIUM',
    assignedOfficerId: user.id,
    departmentId: state?.departmentId ?? (departments.find((d) => d.isDefault) ?? departments[0])?.id,
  }));
  const [chosen, setChosen] = useState(() => state?.reports?.filter((r) => state.chosen.includes(r.id)) ?? []);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const offered = form.departmentId === state?.departmentId ? state?.reports ?? [] : [];

  if (departments.length === 0) {
    return <div className="panel"><EmptyState icon="building" title="You are not a member of a department">A case belongs to a department. Ask your department head to add you.</EmptyState></div>;
  }

  const change = (patch) => {
    if (patch.departmentId) setChosen([]); // reports of the other department cannot be linked
    setForm((f) => ({ ...f, ...patch }));
  };
  const toggle = (report) => setChosen((list) => (list.some((r) => r.id === report.id) ? list.filter((r) => r.id !== report.id) : [...list, report]));

  const submit = async (e) => {
    e.preventDefault();
    const title = caseTitleError(form.title);
    setErrors({ title });
    if (title) return;
    setBusy(true);
    try {
      const created = await casesApi.create({
        ...form,
        title: form.title.trim(),
        summary: form.summary.trim() || undefined,
        reportIds: chosen.length ? chosen.map((r) => r.id) : undefined,
      });
      notify.success(`${created.caseNumber} opened with ${chosen.length} report${chosen.length === 1 ? '' : 's'}.`);
      navigate(`/cases/${created.id}`, { replace: true });
    } catch (err) {
      const fields = getFieldErrors(err);
      setErrors(Object.keys(fields).length ? fields : { form: getErrorMessage(err) });
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="New case" subtitle="Group reports that belong together, or open a blank case and add reports later." back={{ to: '/cases', label: 'Cases' }} />
      <form onSubmit={submit} noValidate>
        {errors.form && <div className="alert alert-danger" role="alert">No case was created. {errors.form}</div>}
        <div className="row g-4">
          <div className="col-12 col-lg-6">
            <section className="panel" aria-labelledby="case-title">
              <div className="panel-head"><h2 id="case-title">Case</h2></div>
              <div className="panel-body"><CaseFields form={form} onChange={change} errors={errors} departments={departments} /></div>
            </section>
          </div>
          <div className="col-12 col-lg-6">
            <ReportPicker key={form.departmentId} departmentId={form.departmentId} offered={offered} chosen={chosen} onToggle={toggle} />
          </div>
        </div>
        <div className="d-flex gap-2 mt-4">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
            {chosen.length ? `Open case with ${chosen.length} report${chosen.length === 1 ? '' : 's'}` : 'Open blank case'}
          </button>
          <Link to="/cases" className="btn btn-outline-secondary">Cancel</Link>
        </div>
      </form>
    </>
  );
}
