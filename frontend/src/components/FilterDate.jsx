/** One date of a SearchFilterBar. */
export default function FilterDate({ id, label, value, onChange, min, max, className = 'col-6 col-md-4 col-lg-3 col-xxl-2' }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="form-label small fw-semibold mb-1">{label}</label>
      <input id={id} type="date" className="form-control" value={value ?? ''} min={min || undefined} max={max || undefined} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
