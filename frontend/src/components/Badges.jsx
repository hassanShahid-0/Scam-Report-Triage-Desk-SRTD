import { RISK_LEVEL, RISK_VARIANT, ROLES } from '../utils/constants';

/** The base of all badges: meta = { label, variant, icon? }. Always with text, so colour is never the only signal. */
export function Badge({ meta, fallback }) {
  const m = meta ?? { label: fallback, variant: 'secondary' };
  return (
    <span className={`badge bg-${m.variant}`}>
      {m.icon && <i className={`bi bi-${m.icon}`} aria-hidden="true" />}
      {m.label}
    </span>
  );
}

export function RiskBadge({ level }) {
  return <Badge meta={{ label: `${RISK_LEVEL[level]} risk`, variant: RISK_VARIANT[level] }} />;
}

export function RoleBadge({ role, short = false }) {
  const meta = ROLES[role];
  return <span className={`badge ${meta?.badge ?? 'bg-secondary'}`}>{(short ? meta?.short : meta?.label) ?? role}</span>;
}

export function ActiveBadge({ active, inactiveLabel = 'Disabled' }) {
  return <span className={`badge ${active ? 'bg-success' : 'bg-secondary'}`}>{active ? 'Active' : inactiveLabel}</span>;
}

export function MatchBadge({ score, level }) {
  if (!score) return <span className="text-muted-strong small">No match</span>;
  const variant = level === 'HIGH' || score >= 50 ? 'dark' : level === 'MEDIUM' || score >= 20 ? 'info' : 'secondary';
  return (
    <span className={`badge bg-${variant}`}>
      <i className="bi bi-flag-fill" aria-hidden="true" />
      Match {score}
    </span>
  );
}
