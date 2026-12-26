import { INDICATOR_TYPES } from '../utils/constants';
import { suggestIndicatorType } from '../utils/validation';

/**
 * Editable list of indicators (type + value). Controlled: the parent owns `value`.
 * errors use keys like "indicators.0.value" so server messages map straight on.
 */
export default function IndicatorInput({ value, onChange, errors = {} }) {
  const update = (index, patch) => onChange(value.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const remove = (index) => onChange(value.filter((_, i) => i !== index));
  const add = (type) => {
    // A first row that nobody filled in is used instead of a second empty one.
    const empty = value.findIndex((row) => !row.value.trim());
    const at = empty < 0 ? value.length : empty;
    onChange(empty < 0 ? [...value, { type, value: '' }] : value.map((row, i) => (i === empty ? { ...row, type } : row)));
    requestAnimationFrame(() => document.getElementById(`field-indicators-${at}-value`)?.focus());
  };

  return (
    <fieldset>
      <legend className="visually-hidden">Scammer details</legend>
      {value.map((row, i) => {
        const err = errors[`indicators.${i}.value`] || errors[`indicators.${i}.type`];
        const meta = INDICATOR_TYPES[row.type];
        const better = suggestIndicatorType(row.type, row.value);
        return (
          <div className="row g-2 align-items-start mb-3 row-enter" key={i}>
            <div className="col-12 col-sm-4">
              <label className="visually-hidden" htmlFor={`field-indicators-${i}-type`}>Detail {i + 1} type</label>
              <select id={`field-indicators-${i}-type`} className="form-select" value={row.type} onChange={(e) => update(i, { type: e.target.value })}>
                {Object.entries(INDICATOR_TYPES).map(([k, m]) => (
                  <option key={k} value={k}>{m.label}</option>
                ))}
              </select>
            </div>
            <div className="col">
              <label className="visually-hidden" htmlFor={`field-indicators-${i}-value`}>Detail {i + 1} value</label>
              <input
                id={`field-indicators-${i}-value`}
                className={`form-control ${err ? 'is-invalid' : ''}`}
                value={row.value}
                placeholder={meta?.placeholder}
                aria-invalid={err ? 'true' : undefined}
                aria-describedby={err ? `field-indicators-${i}-error` : undefined}
                onChange={(e) => update(i, { value: e.target.value })}
              />
              {err && <div id={`field-indicators-${i}-error`} className="invalid-feedback d-block">{err}</div>}
              {better && (
                <button type="button" className="btn btn-link btn-sm p-0 mt-1 row-enter" onClick={() => update(i, { type: better })}>
                  <i className="bi bi-magic" aria-hidden="true" />
                  This looks like: {INDICATOR_TYPES[better].label.toLowerCase()}. Change the type
                </button>
              )}
            </div>
            <div className="col-auto">
              <button type="button" className="icon-btn" onClick={() => remove(i)} aria-label={`Remove detail ${i + 1}`}>
                <i className="bi bi-trash" aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })}
      <div className="form-label fw-semibold mb-2">{value.length ? 'Add another' : 'Add a detail'}</div>
      <div className="d-flex flex-wrap gap-2">
        {Object.entries(INDICATOR_TYPES).map(([type, { label, icon }]) => (
          <button key={type} type="button" className="btn btn-outline-secondary btn-sm" onClick={() => add(type)} disabled={value.length >= 20}>
            <i className={`bi bi-${icon}`} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
