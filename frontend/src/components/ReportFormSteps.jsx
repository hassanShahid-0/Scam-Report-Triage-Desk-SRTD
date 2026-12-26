import { CONTACT_ICONS, CONTACT_METHODS } from '../utils/constants';
import { formatDate, formatMoney, plural, todayIso } from '../utils/format';
import CharMeter from './CharMeter';
import EvidenceUploader from './EvidenceUploader';
import FormField from './FormField';
import IndicatorInput from './IndicatorInput';
import IndicatorTag from './IndicatorTag';

/* The four steps of ReportFormPage. They get { form, errors, set(name, value) }; the page keeps the data. */

const options = (list) => list.map(({ id, name }) => ({ value: id, label: name }));

export function ScamStep({ form, errors, set, types, departments, departmentLocked, onType, onDepartment }) {
  return (
    <>
      <FormField name="scamTypeId" as="select" label="Type of scam" required value={form.scamTypeId} onChange={(e) => onType(e.target.value)} error={errors.scamTypeId}
        options={[{ value: '', label: 'Choose a scam type', disabled: true }, ...options(types)]}
        hint={types.find((t) => t.id === form.scamTypeId)?.description} />

      <fieldset className="mb-3" aria-describedby={errors.contactMethod && 'contact-error'}>
        <legend className="form-label fw-semibold fs-6 mb-2">How were you contacted? <span className="text-danger" aria-hidden="true">*</span></legend>
        <div className="choice-grid">
          {Object.entries(CONTACT_METHODS).map(([value, label], i) => (
            <div key={value}>
              {/* The first one has the id of the field, so that the cursor finds it after an error. */}
              <input type="radio" className="btn-check" name="contactMethod" id={i === 0 ? 'field-contactMethod' : `contact-${value}`} value={value} checked={form.contactMethod === value} onChange={() => set('contactMethod', value)} />
              <label className="btn btn-outline-secondary w-100" htmlFor={i === 0 ? 'field-contactMethod' : `contact-${value}`}>
                <i className={`bi bi-${CONTACT_ICONS[value]}`} aria-hidden="true" />
                {label}
              </label>
            </div>
          ))}
        </div>
        {errors.contactMethod && <div className="invalid-feedback d-block" id="contact-error">{errors.contactMethod}</div>}
      </fieldset>

      <div className="row">
        <div className="col-md-6">
          <FormField name="incidentDate" type="date" label="When did it happen?" required max={todayIso()} value={form.incidentDate} onChange={(e) => set('incidentDate', e.target.value)} error={errors.incidentDate} />
        </div>
        <div className="col-md-6">
          <FormField name="amountLost" type="number" inputMode="decimal" min="0" step="0.01" label="Money lost (Rs)" value={form.amountLost} onChange={(e) => set('amountLost', e.target.value)} error={errors.amountLost} hint="Leave empty if you did not lose money." />
        </div>
      </div>
      <FormField name="departmentId" as="select" label="Department" required disabled={departmentLocked} value={form.departmentId} onChange={(e) => onDepartment(e.target.value)} error={errors.departmentId}
        options={[{ value: '', label: 'Choose a department', disabled: true }, ...options(departments)]}
        hint={departmentLocked ? 'Our staff already chose the department.' : 'We suggest one for the type of scam. Not sure? Choose the last option and we will find the right team.'} />
    </>
  );
}

export function StoryStep({ form, errors, set }) {
  const title = form.title.trim().length;
  const text = form.description.trim().length;
  return (
    <>
      <FormField name="title" label="Short title" required maxLength={120} value={form.title} onChange={(e) => set('title', e.target.value)} error={errors.title}
        hint={`A one-line summary, e.g. "Caller asked for a prize fee". ${title}/120`} below={<CharMeter length={title} min={5} max={120} />} />
      <FormField name="description" as="textarea" rows={9} label="Describe what happened" required maxLength={2000} value={form.description} onChange={(e) => set('description', e.target.value)} error={errors.description}
        hint={`Include what they said, what they asked for and what you did. ${text < 20 ? `${20 - text} more characters needed` : `${text}/2000`}`} below={<CharMeter length={text} min={20} max={2000} />} />
    </>
  );
}

export function ScammerStep({ form, errors, set }) {
  return (
    <>
      <p>Add every phone number, account, website, email or social handle the scammer used.</p>
      <IndicatorInput value={form.indicators} onChange={(v) => set('indicators', v)} errors={errors} />
      {!form.indicators.some((i) => i.value.trim()) && (
        <p className="alert alert-warning small mt-4 mb-0" role="status">
          <i className="bi bi-exclamation-triangle me-2" aria-hidden="true" />
          You can go on without these, but reports with a phone number, account or website are much easier to connect with others.
        </p>
      )}
    </>
  );
}

function Part({ title, step, onOpen, children }) {
  return (
    <section className="review-part">
      <div className="d-flex justify-content-between align-items-center gap-3"><h3 className="h6 mb-0">{title}</h3><button type="button" className="btn btn-link btn-sm p-0" onClick={() => onOpen(step)}>Change<span className="visually-hidden">: {title}</span></button></div>
      {children}
    </section>
  );
}

export function ReviewStep({ form, types, departments, files, onFiles, saving, progress, onOpen }) {
  const name = (list, id) => list.find((x) => x.id === id)?.name ?? 'Not chosen';
  const details = form.indicators.filter((i) => i.value.trim());
  return (
    <>
      <EvidenceUploader files={files} onChange={onFiles} disabled={saving} label="Attach screenshots or receipts (optional)" />
      {progress && (
        <div className="mb-3" aria-live="polite">
          <div className="small mb-1">Uploading file {progress.index} of {progress.total}…</div>
          <div className="progress" role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Upload progress">
            <div className="progress-bar" style={{ width: `${progress.percent}%` }} />
          </div>
        </div>
      )}
      <Part title="The scam" step={0} onOpen={onOpen}>
        <dl className="facts">
          <dt>Type</dt><dd>{name(types, form.scamTypeId)}</dd>
          <dt>Contacted by</dt><dd>{CONTACT_METHODS[form.contactMethod] ?? 'Not chosen'}</dd>
          <dt>Happened on</dt><dd>{form.incidentDate ? formatDate(form.incidentDate) : 'Not given'}</dd>
          <dt>Money lost</dt><dd className="amount">{formatMoney(Number(form.amountLost) || 0)}</dd>
          <dt>Department</dt><dd>{name(departments, form.departmentId)}</dd>
        </dl>
      </Part>
      <Part title="Your story" step={1} onOpen={onOpen}>
        <p className="fw-semibold mb-1">{form.title}</p>
        <p className="review-text">{form.description}</p>
      </Part>
      <Part title={details.length ? `The scammer, ${plural(details.length, 'detail')}` : 'The scammer'} step={2} onOpen={onOpen}>
        {details.length ? details.map((i, n) => <IndicatorTag key={n} indicator={i} showFull />) : <p className="mb-0 text-muted-strong">No details given.</p>}
      </Part>
    </>
  );
}
