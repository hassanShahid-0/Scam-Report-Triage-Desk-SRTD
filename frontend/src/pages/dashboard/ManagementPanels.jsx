import { Link } from 'react-router-dom';
import { analyticsApi } from '../../api/endpoints';
import { OverTimePanel } from '../../components/AnalyticsPanels';
import Avatar from '../../components/Avatar';
import { ActiveBadge } from '../../components/Badges';
import EmptyState from '../../components/EmptyState';
import ErrorState from '../../components/ErrorState';
import ReportHero from '../../components/ReportHero';
import SeverityBadge from '../../components/SeverityBadge';
import Spinner from '../../components/Spinner';
import WorkloadBar from '../../components/WorkloadBar';
import { useApi } from '../../hooks/useApi';
import { CASE_STATUS_GROUPS, REPORT_LISTS as LISTS, SEVERITY } from '../../utils/constants';
import { plural } from '../../utils/format';
import { monthsAgo, weeksAgo } from '../../utils/periods';

// Parts of the dashboards of heads and admins, from the block "management" of GET /dashboard/summary.

/** "This week 3 created, 1 resolved" next to the week before. */
function Compare({ now, before, word }) {
  const text = (p) => `${p.created} created, ${p.resolved} resolved`;
  return (
    <dl className="facts mt-3">
      <dt>This {word}</dt><dd className="fw-semibold">{text(now)}</dd>
      <dt>Last {word}</dt><dd>{text(before)}</dd>
    </dl>
  );
}

/** Weekly and monthly statistics: two grid columns. */
export function PeriodPanels({ periods }) {
  const weeks = { from: weeksAgo(8) };
  const months = { from: monthsAgo(6) };
  const { data, error, refetch } = useApi(
    () => Promise.all([analyticsApi.reports({ ...weeks, period: 'WEEK' }), analyticsApi.reports({ ...months, period: 'MONTH' })]),
    [],
  );
  if (!data) return <div className="col-12"><div className="panel">{error ? <ErrorState error={error} onRetry={refetch} /> : <Spinner />}</div></div>;
  const [weekly, monthly] = data;
  return (
    <>
      <OverTimePanel what="Reports" period="WEEK" series={weekly.series} dates={weeks} hint="Last 8 weeks"><Compare now={periods.thisWeek} before={periods.lastWeek} word="week" /></OverTimePanel>
      <OverTimePanel what="Reports" period="MONTH" series={monthly.series} dates={months} hint="Last 6 months"><Compare now={periods.thisMonth} before={periods.lastMonth} word="month" /></OverTimePanel>
    </>
  );
}

/** The busiest officers. A new report goes to the one with the lowest number. */
export function WorkloadListPanel({ workloads }) {
  const max = Math.max(0, ...workloads.map((w) => w.workload));
  return (
    <section className="panel" aria-labelledby="workload-title">
      <div className="panel-head"><h2 id="workload-title">Officer workload</h2><Link to="/workload" className="small">All officers</Link></div>
      {workloads.length === 0 ? (
        <EmptyState icon="people" title="No officers yet" action={<Link to="/officers" className="btn btn-primary btn-sm">Manage officers</Link>} />
      ) : (
        <div className="panel-body">
          <ul className="list-unstyled mb-0">
            {workloads.map((w) => (
              <li key={w.id} className="load-row">
                <span className="person">
                  <Avatar name={w.fullName} size="1.9rem" />
                  <span className="text-truncate">{w.role === 'OFFICER' ? <Link to={`/officers/${w.id}`}>{w.fullName}</Link> : w.fullName}
                  {!w.isActive && <span className="ms-2"><ActiveBadge active={false} /></span>}</span>
                </span>
                <WorkloadBar value={w.workload} max={max} />
              </li>
            ))}
          </ul>
          <p className="footnote mt-3 mb-0">Reports that still need a decision, and reports in active cases.</p>
        </div>
      )}
    </section>
  );
}

/** All reports by status, and beside them what waits for a decision. summary: GET /dashboard/summary */
export function ManagementHero({ summary: s, escalated }) {
  const { reports } = s.management;
  return (
    <ReportHero
      title="Reports"
      figure={reports.open}
      text={`open of ${plural(reports.total, 'report')}, ${reports.flagged} flagged as similar to an earlier one`}
      segments={[
        { label: 'New', count: reports.newReports, to: LISTS.submitted, tone: 'neutral' },
        { label: 'In progress', count: reports.inProgress, to: LISTS.inProgress, tone: 'review' },
        { label: 'Resolved', count: reports.resolved, to: LISTS.resolved, tone: 'done' },
        { label: 'Rejected', count: reports.rejected, to: LISTS.rejected, tone: 'rejected' },
      ]}
      tasksTitle="Waiting for a decision"
      tasks={[
        { label: 'Reports to assign', count: s.reports.toAssign, to: '/assignments' },
        { label: escalated, count: s.reports.escalated, to: '/assignments?escalated=true' },
        { label: 'Questions of officers', count: s.reports.headReviews, to: '/reports?headReview=true' },
        { label: 'Flagged reports', count: s.reports.newlyFlagged, to: LISTS.flaggedWaiting },
      ]}
    />
  );
}

export function SeverityPanel({ openBySeverity }) {
  return (
    <section className="panel" aria-labelledby="severity-title">
      <div className="panel-head"><h2 id="severity-title">Active cases by severity</h2><Link to={`/cases?status=${CASE_STATUS_GROUPS.ACTIVE.value}`} className="small">Active cases</Link></div>
      <div className="panel-body">
        <ul className="list-unstyled d-flex flex-wrap gap-3 mb-0">
          {Object.keys(SEVERITY).reverse().map((severity) => (
            <li key={severity}>
              <Link to={`/cases?severity=${severity}&status=${CASE_STATUS_GROUPS.ACTIVE.value}`} className="text-decoration-none d-inline-flex align-items-center gap-2">
                <SeverityBadge severity={severity} /><strong className="text-body">{openBySeverity[severity]}</strong>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The decisions that only a head or an admin can take, as buttons of the page header. */
export function ManagementActions({ reports }) {
  return (
    <>
      {reports.toAssign > 0 && (
        <Link to="/assignments" className="btn btn-primary">
          <i className="bi bi-person-check" aria-hidden="true" />
          Assign {plural(reports.toAssign, 'report')}
        </Link>
      )}
      {reports.headReviews > 0 && (
        <Link to="/reports?headReview=true" className="btn btn-primary">
          <i className="bi bi-question-circle" aria-hidden="true" />
          Answer {plural(reports.headReviews, 'question')}
        </Link>
      )}
      <Link to="/reports/flagged" className="btn btn-outline-primary">
        <i className="bi bi-flag" aria-hidden="true" />
        Review flagged reports
      </Link>
    </>
  );
}
