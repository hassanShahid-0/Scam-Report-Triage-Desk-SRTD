/**
 * The way of a report or case as a line of steps.
 * statuses: labels and icons (constants.js); steps: the ones to show, in order; status: the current one.
 */
export default function ProgressSteps({ statuses, steps, status, label }) {
  const now = steps.indexOf(status);
  const look = { CLOSED: 'is-end', REJECTED: 'is-bad' }[status] ?? '';
  return (
    <ol className="progress-steps" aria-label={label}>
      {steps.map((step, i) => (
        <li key={step} className={i < now ? 'is-done' : i > now ? '' : `is-now ${look}`} style={{ '--i': i }} aria-current={i === now ? 'step' : undefined}>
          <span className="mark"><i className={`bi bi-${i < now ? 'check-lg' : statuses[step].icon}`} aria-hidden="true" /></span>
          {statuses[step].label}
          {i < now && <span className="visually-hidden"> (done)</span>}
        </li>
      ))}
    </ol>
  );
}
