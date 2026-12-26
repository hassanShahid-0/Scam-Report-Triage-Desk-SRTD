import { useLayoutEffect, useRef } from 'react';

/** The most used filter as a row of buttons with a marker that glides to the chosen one. options: [{ value, label }] */
export default function FilterTabs({ label, value = '', options, onChange }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const row = ref.current;
    const place = () => {
      const chosen = row.querySelector('[aria-pressed="true"]');
      row.style.setProperty('--x', `${chosen?.offsetLeft ?? 0}px`);
      row.style.setProperty('--w', `${chosen?.offsetWidth ?? 0}px`);
      if (chosen && row.scrollWidth > row.clientWidth) row.scrollTo({ left: chosen.offsetLeft - row.clientWidth / 2 + chosen.offsetWidth / 2 });
    };
    place();
    document.fonts?.ready.then(place);
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [value, options]);

  return (
    <div ref={ref} className="tab-row" role="group" aria-label={label}>
      <span className="tab-marker" aria-hidden="true" />
      {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}
