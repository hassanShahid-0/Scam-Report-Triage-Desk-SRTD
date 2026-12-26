import { formatDateTime } from '../utils/format';
import StatusBadge from './StatusBadge';

const ICON = { REPORT: 'file-earmark-text', CASE: 'folder2', ACTION: 'lightning-charge', NOTE: 'sticky' };

/** Chronological history of a report or a case: status changes, links, actions and notes. */
export default function ReportTimeline({ events, label = 'Report history' }) {
  if (!events?.length) return <p className="text-muted-strong small mb-0">No updates yet.</p>;
  return (
    <ol className="timeline" aria-label={label}>
      {events.map((e, i) => (
        <li key={`${e.at}-${i}`} className={`kind-${e.kind}`}>
          <span className="dot"><i className={`bi bi-${ICON[e.kind]}`} aria-hidden="true" /></span>
          <div className="d-flex flex-wrap gap-2 align-items-center">
            <span className="t-title">{e.title}</span>
            {e.kind === 'ACTION' && e.status && <StatusBadge kind="action" status={e.status} />}
          </div>
          <div className="t-meta">
            <time dateTime={e.at}>{formatDateTime(e.at)}</time>
            {e.actor && <> by {e.actor}</>}
          </div>
          {e.detail && <p className="t-detail">{e.detail}</p>}
        </li>
      ))}
    </ol>
  );
}
