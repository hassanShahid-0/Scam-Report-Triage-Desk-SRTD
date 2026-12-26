/** A workload as a number with a bar; `max` is the highest one in the same list, so bars can be compared. */
export default function WorkloadBar({ value, max }) {
  return (
    <div className="load">
      <span className="load-value">{value}</span>
      <span className="load-track" aria-hidden="true"><span style={{ width: `${max ? (value / max) * 100 : 0}%` }} /></span>
    </div>
  );
}
