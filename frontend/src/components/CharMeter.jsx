/** Thin bar under a text field: grey until the text is long enough, green, and amber when it is almost full. */
export default function CharMeter({ length, min, max }) {
  const tone = length < min ? 'neutral' : length > max * 0.95 ? 'flagged' : 'done';
  return (
    <div className={`char-meter tone-${tone}`} aria-hidden="true">
      <span style={{ transform: `scaleX(${Math.min(1, length / max)})` }} />
    </div>
  );
}
