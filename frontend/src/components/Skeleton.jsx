const Bar = ({ w, h = '1rem' }) => <div className="skeleton" style={{ width: w, height: h }} />;

/** A list that is still loading: its shape, so that nothing jumps when the rows arrive. */
export function TableSkeleton({ rows = 6, label = 'Loading…' }) {
  return (
    <div className="panel" role="status">
      <span className="visually-hidden">{label}</span>
      <div className="panel-body d-grid gap-4" aria-hidden="true">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="d-flex align-items-center gap-3">
            <Bar w="18%" />
            <div className="flex-grow-1 d-grid gap-2"><Bar w={`${88 - (i % 3) * 14}%`} /><Bar w="38%" h="0.7rem" /></div>
            <Bar w="12%" h="1.5rem" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A dashboard or a details page that is still loading. */
export function PageSkeleton({ label = 'Loading…', hero = false }) {
  return (
    <div role="status">
      <span className="visually-hidden">{label}</span>
      <div className="d-grid gap-3" aria-hidden="true">
        <Bar w="min(22rem, 70%)" h="2.2rem" />
        <Bar w="min(34rem, 92%)" />
        {hero && <div className="skeleton mt-2" style={{ height: '13rem', borderRadius: 'var(--radius-lg)' }} />}
        <div className="row g-3 mt-0">
          {[7, 5, 6, 6].map((w, i) => <div key={i} className={`col-12 col-lg-${w}`}><div className="skeleton" style={{ height: '15rem', borderRadius: 'var(--radius-lg)' }} /></div>)}
        </div>
      </div>
    </div>
  );
}
