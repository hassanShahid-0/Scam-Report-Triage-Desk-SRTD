import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getErrorMessage, getFieldErrors } from '../api/client';
import { departmentsApi, reportsApi, scamTypesApi } from '../api/endpoints';
import Alert from '../components/Alert';
import BankWarning from '../components/BankWarning';
import ErrorState from '../components/ErrorState';
import PageHeader from '../components/PageHeader';
import { ReviewStep, ScamStep, ScammerStep, StoryStep } from '../components/ReportFormSteps';
import { PageSkeleton } from '../components/Skeleton';
import { useApi } from '../hooks/useApi';
import { useNotify } from '../hooks/useNotify';
import { focusFirstError, validateReport } from '../utils/validation';

const EMPTY = {
  title: '',
  scamTypeId: '',
  departmentId: '',
  description: '',
  incidentDate: '',
  contactMethod: '',
  amountLost: '',
  indicators: [],
};

/** The steps of the form, which fields they contain, and what is good to know there. */
const STEPS = [
  {
    title: 'The scam',
    text: 'What kind, when and how',
    fields: ['scamTypeId', 'departmentId', 'contactMethod', 'incidentDate', 'amountLost'],
    tips: ['Not sure about the type? Choose the one that comes closest, an officer checks it.', 'A small amount counts too. It often shows that many people were targeted.'],
  },
  {
    title: 'Your story',
    text: 'What happened, step by step',
    fields: ['title', 'description'],
    tips: ['Write it in the order it happened: how it began, what they asked for, what you did.', 'Do not include your own passwords, PINs or full card numbers.'],
  },
  {
    title: 'The scammer',
    text: 'Numbers, accounts, websites',
    fields: ['indicators'],
    tips: ['These details connect your report with others about the same scammer.', 'Any notation is fine: 0300-123 4567 and +92 300 1234567 are found as the same number.'],
  },
  {
    title: 'Evidence and check',
    text: 'Add files and look it over',
    fields: [],
    tips: ['Screenshots of messages and payment receipts help officers act faster.', 'You can edit or withdraw the report until an officer starts reviewing it.'],
  },
];
const LAST = STEPS.length - 1;
const stepOf = (field) => Math.max(0, STEPS.findIndex((s) => s.fields.includes(field.split('.')[0])));

/** Add (/reports/new) and edit (/reports/:id/edit) share one controlled form in four steps. */
export default function ReportFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const notify = useNotify();
  const types = useApi(() => scamTypesApi.list(), []);
  const departments = useApi(() => departmentsApi.list(), []);
  const existing = useApi(() => (editing ? reportsApi.get(id) : Promise.resolve(null)), [id]);

  const [form, setForm] = useState(EMPTY);
  const [departmentChosen, setDepartmentChosen] = useState(editing); // by hand, so do not suggest one
  const [files, setFiles] = useState([]);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(null);
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(editing ? LAST : 0); // steps up to this one can be opened directly
  const [back, setBack] = useState(false); // direction of the animation
  const heading = useRef(null);
  const enteredAt = useRef(0);

  useEffect(() => {
    const r = existing.data;
    if (!r) return;
    setForm({
      title: r.title,
      scamTypeId: r.scamType?.id ?? '',
      departmentId: r.department?.id ?? '',
      description: r.description,
      incidentDate: r.incidentDate,
      contactMethod: r.contactMethod,
      amountLost: r.amountLost ? String(r.amountLost) : '',
      indicators: r.indicators.map((i) => ({ type: i.type, value: i.value ?? '' })),
    });
  }, [existing.data]);

  if ((editing && existing.loading) || types.loading || departments.loading) return <PageSkeleton label="Loading the form…" />;
  if (existing.error) return <ErrorState error={existing.error} onRetry={existing.refetch} />;
  if (types.error) return <ErrorState error={types.error} onRetry={types.refetch} />;
  if (departments.error) return <ErrorState error={departments.error} onRetry={departments.refetch} />;
  if (editing && existing.data && !existing.data.canEdit) {
    return (
      <div className="panel"><div className="panel-body">
        <h1 className="h4">This report can no longer be edited</h1>
        <p>Reports can only be changed while they are waiting for review. An officer has already started working on it.</p>
        <Link to={`/reports/${id}`} className="btn btn-primary">Back to the report</Link>
      </div></div>
    );
  }

  const set = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    // Messages about one row of the scammer details are called "indicators.0.value".
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([key]) => key.split('.')[0] !== name)));
    setFormError(null);
  };

  /** Suggests the department of the scam type until the reporter chooses one. */
  const chooseType = (scamTypeId) => {
    set('scamTypeId', scamTypeId);
    if (departmentChosen) return;
    const type = types.data.find((t) => t.id === scamTypeId);
    set('departmentId', type?.departmentId ?? departments.data.find((d) => d.isDefault)?.id ?? '');
  };
  const chooseDepartment = (departmentId) => {
    setDepartmentChosen(true);
    set('departmentId', departmentId);
  };

  const show = (next) => {
    setBack(next < step);
    setStep(next);
    setReached((r) => Math.max(r, next));
    enteredAt.current = Date.now();
  };
  const goTo = (next) => {
    show(next);
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      heading.current?.focus({ preventScroll: true }); // a screen reader says which step it is
    });
  };

  /** Shows the messages, opens the first step that has one and puts the cursor there. */
  const showErrors = (found, message) => {
    const first = Object.keys(found).sort((a, b) => stepOf(a) - stepOf(b))[0];
    setErrors(found);
    setFormError(message);
    if (!first) return;
    if (stepOf(first) !== step) show(stepOf(first));
    focusFirstError({ [first]: found[first] });
  };

  /** Without the empty rows, the row numbers in server messages match the ones on the screen. */
  const withoutEmptyRows = () => {
    const indicators = form.indicators.filter((i) => i.value.trim());
    if (indicators.length !== form.indicators.length) setForm((f) => ({ ...f, indicators }));
    return { ...form, indicators };
  };

  const next = () => {
    const found = Object.fromEntries(Object.entries(validateReport(withoutEmptyRows())).filter(([field]) => stepOf(field) === step));
    if (Object.keys(found).length) return showErrors(found, 'Check the highlighted fields, then go on.');
    setFormError(null);
    goTo(step + 1);
  };

  const save = async () => {
    const complete = withoutEmptyRows();
    const found = validateReport(complete);
    setFormError(null);
    if (Object.keys(found).length) return showErrors(found, 'Check the highlighted fields and try again.');

    const payload = {
      title: form.title.trim(),
      scamTypeId: form.scamTypeId,
      departmentId: form.departmentId,
      description: form.description.trim(),
      incidentDate: form.incidentDate,
      contactMethod: form.contactMethod,
      amountLost: form.amountLost === '' ? 0 : Number(form.amountLost),
      indicators: complete.indicators.map((i) => ({ type: i.type, value: i.value.trim() })),
    };

    setSaving(true);
    try {
      const saved = editing ? await reportsApi.update(id, payload) : await reportsApi.create(payload);
      const failed = [];
      for (const [index, file] of files.entries()) {
        setProgress({ index: index + 1, total: files.length, percent: 0 });
        try {
          await reportsApi.uploadEvidence(saved.id, file, (percent) => setProgress({ index: index + 1, total: files.length, percent }));
        } catch (err) {
          failed.push(`${file.name} (${getFieldErrors(err).file ?? getErrorMessage(err)})`);
        }
      }
      notify.success(editing ? `${saved.referenceNo} updated.` : `Report ${saved.referenceNo} submitted. Keep this reference number.`);
      if (failed.length) notify.warning(`Not uploaded: ${failed.join(', ')}. You can add evidence again from the report page.`);
      navigate(`/reports/${saved.id}`);
    } catch (err) {
      const fields = getFieldErrors(err);
      showErrors(fields, Object.keys(fields).length ? 'Check the highlighted fields and try again.' : getErrorMessage(err));
    } finally {
      setSaving(false);
      setProgress(null);
    }
  };

  const onSubmit = (e) => {
    e.preventDefault();
    if (!editing && step < LAST) return next();
    // The second click of a double click on "Next" must not send the report.
    if (!editing && Date.now() - enteredAt.current < 500) return;
    save();
  };

  const stepsWithErrors = new Set(Object.keys(errors).map(stepOf));
  const props = { form, errors, set };
  const current = STEPS[step];
  const departmentLocked = editing && !existing.data?.canChangeDepartment;
  // The report can be in a department that was deactivated later.
  const own = existing.data?.department;
  const choices = own && !departments.data.some((d) => d.id === own.id) ? [...departments.data, own] : departments.data;

  return (
    <>
      <PageHeader
        title={editing ? `Edit ${existing.data?.referenceNo}` : 'Report a scam'}
        subtitle={editing ? 'You can change your report until an officer starts reviewing it.' : 'Four short steps, about five minutes. Fields marked * are required.'}
        back={editing ? { to: `/reports/${id}`, label: 'Back to report' } : { to: '/reports', label: 'My reports' }}
      />

      <ol className="form-stepper" aria-label="Steps of the form">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <button type="button" className={stepsWithErrors.has(i) ? 'has-error' : i < step || (editing && i !== step) ? 'is-done' : ''} aria-current={i === step ? 'step' : undefined}
              disabled={i > reached || saving} onClick={() => i !== step && goTo(i)}>
              {i + 1}. {s.title}
              <small>{s.text}</small>
            </button>
          </li>
        ))}
      </ol>

      <form onSubmit={onSubmit} noValidate className="row g-4">
        <div className="col-12 col-lg-8">
          {formError && <Alert>{formError}{errors._form && <div className="small">{errors._form}</div>}</Alert>}
          <section key={step} className={`panel step-in ${back ? 'is-back' : ''}`} aria-labelledby="step-title">
            <div className="panel-head"><h2 id="step-title" ref={heading} tabIndex={-1}>{current.title}</h2><span className="small text-muted-strong">Step {step + 1} of {STEPS.length}</span></div>
            <div className="panel-body">
              {step === 0 && <ScamStep {...props} types={types.data} departments={choices} departmentLocked={departmentLocked} onType={chooseType} onDepartment={chooseDepartment} />}
              {step === 1 && <StoryStep {...props} />}
              {step === 2 && <ScammerStep {...props} />}
              {step === 3 && <ReviewStep form={form} types={types.data} departments={choices} files={files} onFiles={setFiles} saving={saving} progress={progress} onOpen={goTo} />}
            </div>
          </section>
          <div className="d-flex flex-wrap gap-2 mt-3">
            {step > 0 && (
              <button type="button" className="btn btn-outline-secondary" onClick={() => goTo(step - 1)} disabled={saving}>
                <i className="bi bi-arrow-left" aria-hidden="true" />Back
              </button>
            )}
            {editing && step < LAST && <button type="button" className="btn btn-outline-primary" onClick={next} disabled={saving}>Next step<i className="bi bi-arrow-right" aria-hidden="true" /></button>}
            <Link to={editing ? `/reports/${id}` : '/reports'} className="btn btn-link ms-auto align-self-center">Cancel</Link>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
              {editing ? 'Save changes' : step < LAST ? <>Next<i className="bi bi-arrow-right" aria-hidden="true" /></> : 'Submit report'}
            </button>
          </div>
        </div>

        <div className="col-12 col-lg-4">
          <aside key={step} className="panel step-in" aria-label="Good to know">
            <div className="panel-body">
              <h2 className="h6">Good to know</h2>
              <ul className="tip-list">{current.tips.map((tip) => <li key={tip}><i className="bi bi-lightbulb" aria-hidden="true" />{tip}</li>)}</ul>
            </div>
          </aside>
          {Number(form.amountLost) > 0 && <BankWarning className="mt-3 row-enter" />}
        </div>
      </form>
    </>
  );
}
