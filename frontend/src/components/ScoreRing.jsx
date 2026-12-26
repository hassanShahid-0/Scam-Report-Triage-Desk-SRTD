import AnimatedNumber from './AnimatedNumber';

/** A match score from 0 to 100 as a ring that fills up. */
export default function ScoreRing({ score, size }) {
  const tone = score >= 50 ? 'ink' : score >= 20 ? 'linked' : 'neutral';
  return (
    <div className={`score-ring tone-${tone}`} style={size && { '--size': size }} role="img" aria-label={`Match score ${score} out of 100`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="44" />
        {score > 0 && <circle className="value" cx="50" cy="50" r="44" pathLength="1" style={{ '--v': score / 100 }} />}
      </svg>
      <strong aria-hidden="true"><AnimatedNumber value={score} /></strong>
    </div>
  );
}
