import { Link } from 'react-router-dom';
import { dashboardApi } from '../../api/endpoints';
import ErrorState from '../../components/ErrorState';
import PageHeader from '../../components/PageHeader';
import { PageSkeleton } from '../../components/Skeleton';
import StatStrip from '../../components/StatStrip';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../hooks/useAuth';
import { useManagedDepartments } from '../../hooks/useDepartments';
import { CASE_STATUS_GROUPS, REPORT_STATUS_GROUPS } from '../../utils/constants';
import { formatHours, formatMoneyShort, formatRate } from '../../utils/format';
import { ActivityPanel, FlaggedPanel, RepeatedDetailsPanel, TrendCharts } from './DashboardPanels';
import { ManagementActions, ManagementHero, PeriodPanels, SeverityPanel, WorkloadListPanel } from './ManagementPanels';

/** The departments of one head: reports, officers, cases and what waits for a decision. */
export default function HeadDashboard() {
  const { user } = useAuth();
  const headed = useManagedDepartments();
  const { data: s, error, loading, refetch } = useApi(() => dashboardApi.summary(), []);

  if (loading && !s) return <PageSkeleton hero label="Loading your departments…" />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  const { reports, cases, officers, periods, workloads } = s.management;

  return (
    <>
      <PageHeader title="Department overview" subtitle={headed.length ? headed.map((d) => d.name).join(', ') : 'You do not head a department yet. An admin can add you to one.'}>
        <ManagementActions reports={s.reports} />
        <Link to={`/reports?assignedOfficerId=${user.id}&status=${REPORT_STATUS_GROUPS.OPEN.value}`} className="btn btn-outline-primary">
          <i className="bi bi-person-workspace" aria-hidden="true" />
          My reports ({s.reports.assignedToMe})
        </Link>
      </PageHeader>

      <ManagementHero summary={s} escalated="Escalated to the admin" />
      <StatStrip label="Results, officers and cases" items={[
        { label: 'Resolution rate', count: formatRate(reports.resolutionRate), note: `${reports.resolved} of ${reports.total} reports`, tone: 'done', to: '/analytics' },
        { label: 'Time to resolve', count: formatHours(reports.averageResolutionHours), note: 'on average', tone: 'review', to: '/analytics' },
        { label: 'Active officers', count: officers.active, note: `${officers.total} in total`, to: '/officers?isActive=true' },
        { label: 'Active cases', count: cases.active, note: `${cases.resolved} resolved`, tone: 'linked', to: `/cases?status=${CASE_STATUS_GROUPS.ACTIVE.value}` },
        { label: 'Reported loss', count: formatMoneyShort(reports.totalLoss), note: 'in all reports', tone: 'flagged', to: '/analytics' },
      ]} />

      <div className="row g-4">
        <div className="col-12 col-xl-7"><FlaggedPanel reports={s.newlyFlaggedReports} /></div>
        <div className="col-12 col-xl-5 d-grid gap-4 align-content-start">
          <WorkloadListPanel workloads={workloads} />
          <SeverityPanel openBySeverity={s.cases.openBySeverity} />
        </div>
        <PeriodPanels periods={periods} />
        <div className="col-12"><RepeatedDetailsPanel /></div>
        <TrendCharts />
        <div className="col-12"><ActivityPanel entries={s.recentActivity} /></div>
      </div>
    </>
  );
}
