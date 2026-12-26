import { SEVERITY } from '../utils/constants';
import { Badge } from './Badges';

/** Severity of a case. */
export default function SeverityBadge({ severity }) {
  const meta = SEVERITY[severity];
  return <Badge meta={meta && { ...meta, label: `${meta.label} severity` }} fallback={severity} />;
}
