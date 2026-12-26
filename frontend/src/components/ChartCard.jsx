import { useId } from 'react';
import { useInView } from '../hooks/useInView';
import EmptyState from './EmptyState';

/** A titled box for one chart. The chart is drawn when it is scrolled into view. `empty`: a text instead of a chart without data. */
export default function ChartCard({ title, hint, action, empty = false, children, className = 'col-12 col-xl-6' }) {
  const id = useId();
  const [ref, seen] = useInView();
  return (
    <div className={className} ref={ref}>
      <section className="panel h-100" aria-labelledby={id}>
        <div className="panel-head"><h2 id={id}>{title}</h2>{action ?? (hint && <span className="small text-muted-strong text-end">{hint}</span>)}</div>
        {empty ? <EmptyState icon="bar-chart" title="Nothing to show for this selection" /> : <div className="panel-body">{seen ? children : <div style={{ height: 300 }} />}</div>}
      </section>
    </div>
  );
}
