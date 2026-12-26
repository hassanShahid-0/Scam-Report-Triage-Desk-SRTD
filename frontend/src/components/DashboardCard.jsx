import { Link } from 'react-router-dom';
import AnimatedNumber from './AnimatedNumber';

/**
 * One number of a dashboard. With `to` it links to the list behind the number.
 * count can also be a text such as "62.5%"; note is a second line, for example "2 disabled".
 * tone: what the colour of the dot stands for, see "Tones" in _components.scss.
 */
export default function DashboardCard({ label, count, tone = 'neutral', to, note }) {
  const content = (
    <>
      <span className="stat-label">{label}</span>
      <span className="stat-value"><AnimatedNumber value={count} /></span>
      {note && <span className="stat-note">{note}</span>}
      {to && <i className="bi bi-arrow-up-right stat-go" aria-hidden="true" />}
    </>
  );
  return to ? <Link to={to} className={`stat tone-${tone}`}>{content}</Link> : <div className={`stat tone-${tone}`}>{content}</div>;
}
