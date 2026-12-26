import { useState } from 'react';

/**
 * Label + control + hint + error, with aria wiring:
 * the control gets aria-invalid and aria-describedby pointing at the hint/error.
 * Passwords get a button that shows them. `below`: something under the control, for example a CharMeter.
 */
export default function FormField({
  name,
  label,
  as = 'input',
  error,
  hint,
  required = false,
  options,
  className = '',
  below,
  children,
  ...props
}) {
  const id = `field-${name.replace(/\./g, '-')}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const common = {
    id,
    name,
    'aria-invalid': error ? 'true' : undefined,
    'aria-describedby': describedBy,
    'aria-required': required || undefined,
    ...props,
  };

  const [visible, setVisible] = useState(false);
  let control;
  if (as === 'select') {
    control = (
      <select className={`form-select ${error ? 'is-invalid' : ''}`} {...common}>
        {options?.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
        {children}
      </select>
    );
  } else if (as === 'textarea') {
    control = <textarea className={`form-control ${error ? 'is-invalid' : ''}`} {...common} />;
  } else if (common.type === 'password') {
    control = (
      <div className="field-wrap">
        <input className={`form-control ${error ? 'is-invalid' : ''}`} {...common} type={visible ? 'text' : 'password'} />
        <button type="button" className="icon-btn" onClick={() => setVisible(!visible)} aria-pressed={visible} aria-label={`Show ${label.toLowerCase()}`}>
          <i className={`bi bi-eye${visible ? '-slash' : ''}`} aria-hidden="true" />
        </button>
      </div>
    );
  } else {
    control = <input className={`form-control ${error ? 'is-invalid' : ''}`} {...common} />;
  }

  return (
    <div className={`mb-3 ${className}`}>
      <label htmlFor={id} className="form-label fw-semibold">
        {label}
        {required && <span className="text-danger ms-1" aria-hidden="true">*</span>}
      </label>
      {control}
      {below}
      {hint && !error && (
        <div id={hintId} className="form-text">
          {hint}
        </div>
      )}
      {error && (
        <div id={errorId} className="invalid-feedback d-block">
          {error}
        </div>
      )}
    </div>
  );
}
