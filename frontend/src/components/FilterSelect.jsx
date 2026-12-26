/**
 * One filter of a SearchFilterBar. options: [{ value, label }]; `any` is the text for "no filter".
 * A link can choose something that is not offered here, for example an officer whose account is disabled.
 * That must not look like "no filter".
 */
export default function FilterSelect({ id, label, value, onChange, options, any = 'Any', className = 'col-6 col-md-4 col-lg-3 col-xxl-2' }) {
  const unlisted = !!value && !options.some((o) => String(o.value) === String(value));
  return (
    <div className={className}>
      <label htmlFor={id} className="form-label small fw-semibold mb-1">{label}</label>
      <select id={id} className="form-select" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        {any !== null && <option value="">{any}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        {unlisted && <option value={value}>{options.length ? 'Another one' : '…'}</option>}
      </select>
    </div>
  );
}
