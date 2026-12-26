import { useState } from 'react';
import { officersApi } from '../api/endpoints';
import { useApi } from '../hooks/useApi';
import { CASE_STATUS_GROUPS, REPORT_STATUS_GROUPS } from '../utils/constants';
import { formatHours, formatRate } from '../utils/format';
import { RANGES, rangeStart } from '../utils/periods';
import ErrorState from './ErrorState';
import Spinner from './Spinner';
import StatStrip from './StatStrip';

/**
 * Results of one officer, calculated by the database. Without a chosen time every number opens the list
 * with the same reports. `version`: change it to load the numbers again.
 */
export default function PerformancePanel({ officerId, title = 'Performance', version = 0 }) {
  const [range, setRange] = useState('');
  const { data: p, error, loading, refetch } = useApi(() => officersApi.performance(officerId, { from: rangeStart(range) }), [officerId, range, version]);

  const list = (query) => (range ? undefined : `/reports?assignedOfficerId=${officerId}${query}`);
  const cases = (status) => (range ? undefined : `/cases?assignedOfficerId=${officerId}&status=${status}`);
  const items = p && [
    { label: 'Assigned in total', count: p.assigned, tone: 'ink', to: list('') },
    { label: 'Open now', count: p.active, tone: 'linked', to: list(`&status=${REPORT_STATUS_GROUPS.OPEN.value}`) },
    { label: 'Resolved', count: p.resolved, tone: 'done', to: list('&status=CLOSED') },
    { label: 'Rejected', count: p.rejected, tone: 'rejected', to: list('&status=REJECTED') },
    { label: 'Resolution rate', count: formatRate(p.resolutionRate), tone: 'done' },
    { label: 'Average time to resolve', count: formatHours(p.averageResolutionHours), tone: 'review' },
    { label: 'Current workload', count: p.workload, tone: 'flagged' },
    { label: 'Active cases', count: p.activeCases, tone: 'linked', to: cases(CASE_STATUS_GROUPS.ACTIVE.value) },
  ];

  return (
    <section className="panel h-100" aria-labelledby="performance-title" aria-busy={loading}>
      <div className="panel-head">
        <h2 id="performance-title">{title}</h2>
        <select className="form-select form-select-sm w-auto" aria-label="Reports submitted in" value={range} onChange={(e) => setRange(e.target.value)}>
          <option value="">All time</option>
          {RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </div>
      {loading && !p ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <>
          <StatStrip label={title} items={items} columns={4} className="is-flush" />
          <div className="panel-body">
            <p className="footnote mb-0">
              The resolution rate is the share of resolved reports among all assigned ones; rejected reports are not resolved, and withdrawn ones do not count at all.
              The time runs from the assignment to the day the report was closed. The workload is what is in work now, in every department: the automatic assignment compares this number.
            </p>
          </div>
        </>
      )}
    </section>
  );
}
