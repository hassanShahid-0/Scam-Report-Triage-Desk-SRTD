import { useState } from 'react';
import { Link } from 'react-router-dom';
import AnimatedNumber from './AnimatedNumber';

/**
 * The top of a dashboard: one number that matters, all reports as one bar divided by status, and what waits
 * for a decision. segments: [{ label, count, to, tone }]; tasks: [{ label, count, to }]. Everything is a link.
 */
export default function ReportHero({ title, figure, text, segments, tasksTitle, tasks }) {
  const [on, setOn] = useState(null);
  const watch = (label) => ({ onMouseEnter: () => setOn(label), onMouseLeave: () => setOn(null), onFocus: () => setOn(label), onBlur: () => setOn(null) });
  const total = segments.reduce((sum, s) => sum + s.count, 0);
  return (
    <section className={`hero ${tasks ? 'has-aside' : ''}`} aria-label={title}>
      <div className="min-w-0">
        <h2>{title}</h2>
        <div className="hero-figure"><strong><AnimatedNumber value={figure} /></strong><span>{text}</span></div>
        {total > 0 && (
          // The same links are in the list below, so the bar is only for the eye and the pointer.
          <div className="flow-bar" aria-hidden="true">
            {segments.filter((s) => s.count > 0).map((s) => (
              <Link key={s.label} to={s.to} tabIndex={-1} className={`tone-${s.tone} ${on === s.label ? 'is-on' : ''}`} style={{ '--n': s.count }} title={`${s.label}: ${s.count} of ${total}`} {...watch(s.label)} />
            ))}
          </div>
        )}
        <ul className="flow-legend">
          {segments.map((s) => (
            <li key={s.label}><Link to={s.to} className={`tone-${s.tone} ${on === s.label ? 'is-on' : ''}`} {...watch(s.label)}>{s.label} <strong>{s.count}</strong></Link></li>
          ))}
        </ul>
      </div>
      {tasks && (
        <div className="min-w-0">
          <h2>{tasksTitle}</h2>
          <ul className="hero-tasks">
            {tasks.map((t) => (
              <li key={t.label}><Link to={t.to} className={t.count > 0 ? 'is-due' : ''}><strong><AnimatedNumber value={t.count} /></strong>{t.label}<i className="bi bi-arrow-right" aria-hidden="true" /></Link></li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
