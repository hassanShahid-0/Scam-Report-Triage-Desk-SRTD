import { Link } from 'react-router-dom';
import { dashboardApi } from '../../api/endpoints';
import EmptyState from '../../components/EmptyState';
import ErrorState from '../../components/ErrorState';
import PageHeader from '../../components/PageHeader';
import ReportHero from '../../components/ReportHero';
import { PageSkeleton } from '../../components/Skeleton';
import StatStrip from '../../components/StatStrip';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../hooks/useAuth';
import { CASE_STATUS_GROUPS, REPORT_STATUS_GROUPS } from '../../utils/constants';
import { plural, timeAgo } from '../../utils/format';
import { ActivityPanel, RepeatedDetailsPanel, ReportListPanel, TrendCharts } from './DashboardPanels';

const OPEN = REPORT_STATUS_GROUPS.OPEN.value;

/** The work of one officer: assigned reports, own cases and what came in recently. */
export default function OfficerDashboard() {
  const { user } = useAuth();
  const { data: s, error, loading, refetch } = useApi(() => dashboardApi.summary(), []);

  if (loading && !s) return <PageSkeleton hero label="Loading your work…" />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  const { reports: r, cases, newlyAssignedReports } = s.myWork;
  const departments = user.departments.filter((d) => !d.isOther).map((d) => d.name).join(', ');
  // Every number opens the list with the same filter, so the two always agree.
  const list = (query) => `/reports?assignedOfficerId=${user.id}${query && `&${query}`}`;
  const myCases = (query = '') => `/cases?assignedOfficerId=${user.id}${query}`;

  return (
    <>
      <PageHeader title="My work" subtitle={departments || 'You are not a member of a department yet. Your department head can add you.'}>
        <Link to={list(`status=${OPEN}`)} className="btn btn-primary">
          <i className="bi bi-person-workspace" aria-hidden="true" />
          Open my reports
        </Link>
        <Link to="/cases/new" className="btn btn-outline-primary">
          <i className="bi bi-folder-plus" aria-hidden="true" />
          New case
        </Link>
      </PageHeader>

      <ReportHero
        title="My reports"
        figure={r.open}
        text={`open of ${plural(r.total, 'report')} assigned to you so far`}
        segments={[
          { label: 'Newly assigned', count: r.newlyAssigned, to: list('status=SUBMITTED'), tone: 'neutral' },
          { label: 'In progress', count: r.inProgress, to: list(`status=${REPORT_STATUS_GROUPS.INVESTIGATION.value}`), tone: 'review' },
          { label: 'Resolved', count: r.resolved, to: list('status=CLOSED'), tone: 'done' },
          { label: 'Rejected', count: r.rejected, to: list('status=REJECTED'), tone: 'rejected' },
        ]}
        tasksTitle="Next steps"
        tasks={[
          { label: 'new reports to look at', count: r.newlyAssigned, to: list('status=SUBMITTED') },
          { label: 'flagged reports still open', count: r.flagged, to: `/reports/flagged?assignedOfficerId=${user.id}&status=${OPEN}` },
          { label: 'active cases', count: cases.active, to: myCases(`&status=${CASE_STATUS_GROUPS.ACTIVE.value}`) },
        ]}
      />
      <StatStrip label="My workload and cases" items={[
        { label: 'Current workload', count: r.current, note: 'New reports go to the lowest one', tone: 'flagged' },
        { label: 'Active cases', count: cases.active, tone: 'linked', to: myCases(`&status=${CASE_STATUS_GROUPS.ACTIVE.value}`) },
        { label: 'Resolved cases', count: cases.resolved, tone: 'done', to: myCases(`&status=${CASE_STATUS_GROUPS.FINISHED.value}`) },
      ]} />

      <div className="row g-4">
        <div className="col-12">
          <ReportListPanel id="new-title" title="Newly assigned to me" reports={newlyAssignedReports} all={list('status=SUBMITTED')} columns
            when={(x) => `assigned ${timeAgo(x.assignedAt)}`}
            empty={<EmptyState icon="check2-circle" title="No new reports">Reports that are assigned to you will appear here.</EmptyState>} />
        </div>
        <div className="col-12"><RepeatedDetailsPanel /></div>
        <TrendCharts />
        <div className="col-12"><ActivityPanel entries={s.recentActivity} /></div>
      </div>
    </>
  );
}
