import { useId, useState } from 'react';

/**
 * Search box, a button that opens the filters (children) and "Clear filters". Without onSearch the filters
 * are always open, for pages like Analytics, where choosing comes first. active: how many filters are set.
 */
export default function SearchFilterBar({ search, onSearch, placeholder = 'Search', children, onReset, label = 'Search', active = 0 }) {
  const [open, setOpen] = useState(active > 0);
  const id = useId();
  const clear = onReset && (
    <button type="button" className="btn btn-link" onClick={onReset}>
      <i className="bi bi-x-lg" aria-hidden="true" />
      Clear filters
    </button>
  );

  if (!onSearch) {
    return (
      <form className="filters" onSubmit={(e) => e.preventDefault()} aria-label="Filters">
        <div className="filters-box"><div className="row g-3 align-items-end">{children}{clear && <div className="col-auto">{clear}</div>}</div></div>
      </form>
    );
  }
  return (
    <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
      <div className="filters-top">
        <div className="search-box">
          <label htmlFor="list-search" className="visually-hidden">{label}</label>
          <i className="bi bi-search" aria-hidden="true" />
          <input id="list-search" type="search" className="form-control" value={search} placeholder={placeholder} onChange={(e) => onSearch(e.target.value)} />
        </div>
        {children && (
          <button type="button" className="btn btn-outline-secondary" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            <i className="bi bi-sliders" aria-hidden="true" />
            Filters
            {active > 0 && <span className="count">{active}<span className="visually-hidden"> set</span></span>}
            <i className="bi bi-chevron-down" aria-hidden="true" />
          </button>
        )}
        {clear}
      </div>
      {children && (
        <div id={id} className={`collapse-grid ${open ? 'is-open' : ''}`}>
          <div><div className="filters-box"><div className="row g-3 align-items-end">{children}</div></div></div>
        </div>
      )}
    </form>
  );
}
