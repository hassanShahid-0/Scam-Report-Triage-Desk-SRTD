import { Link } from 'react-router-dom';
import { analyticsApi, dashboardApi } from '../../api/endpoints';
import { DepartmentReportsPanel, ResolutionRatePanel } from '../../components/AnalyticsPanels';
import ErrorState from '../../components/ErrorState';
import PageHeader from '../../components/PageHeader';
import { PageSkeleton } from '../../components/Skeleton';
import StatStrip from '../../components/StatStrip';
import { useApi } from '../../hooks/useApi';
import { CASE_STATUS_GROUPS } from '../../utils/constants';
import { formatMoneyShort } from '../../utils/format';
import { ActivityPanel, FlaggedPanel, RepeatedDetailsPanel, TrendCharts } from './DashboardPanels';
import { ManagementActions, ManagementHero, PeriodPanels, SeverityPanel, WorkloadListPanel } from './ManagementPanels';

/** Mentions accounts or departments that are switched off; usually there are none. */
const off = ({ total, active }, word) => (total > active ? `${total - active} ${word}` : undefined);

const allCharts = <Link to="/analytics" className="small">All charts</Link>;

/** The whole system: people, departments, reports and cases. */
export default function AdminDashboard() {
  const { data, error, loading, refetch } = useApi(() => Promise.all([dashboardApi.summary(), analyticsApi.departments()]), []);

  if (loading && !data) return <PageSkeleton hero label="Loading the overview…" />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  const [s, byDepartment] = data;
  const { reports, cases, people, departments, periods, workloads } = s.management;

  return (
    <>
      <PageHeader title="System overview" subtitle="Reports, cases and people of all departments.">
        <ManagementActions reports={s.reports} />
      </PageHeader>

      <ManagementHero summary={s} escalated="Escalated by heads" />
      <StatStrip label="Cases, people and departments" columns={4} items={[
        { label: 'Total cases', count: cases.total, tone: 'ink', to: '/cases' },
        { label: 'Active cases', count: cases.active, tone: 'linked', to: `/cases?status=${CASE_STATUS_GROUPS.ACTIVE.value}` },
        { label: 'Resolved cases', count: cases.resolved, tone: 'done', to: `/cases?status=${CASE_STATUS_GROUPS.FINISHED.value}` },
        { label: 'Reported loss', count: formatMoneyShort(reports.totalLoss), tone: 'flagged', to: '/analytics' },
        { label: 'Reporters', count: people.REPORTER.total, note: off(people.REPORTER, 'disabled'), to: '/users?role=REPORTER' },
        { label: 'Officers', count: people.OFFICER.total, note: off(people.OFFICER, 'disabled'), to: '/officers' },
        { label: 'Heads', count: people.HEAD.total, note: off(people.HEAD, 'disabled'), to: '/heads' },
        { label: 'Departments', count: departments.total, note: off(departments, 'inactive'), to: '/departments' },
      ]} />

      <div className="row g-4">
        <div className="col-12 col-xl-7"><FlaggedPanel reports={s.newlyFlaggedReports} /></div>
        <div className="col-12 col-xl-5 d-grid gap-4 align-content-start">
          <WorkloadListPanel workloads={workloads} />
          <SeverityPanel openBySeverity={s.cases.openBySeverity} />
        </div>
        <PeriodPanels periods={periods} />
        <DepartmentReportsPanel rows={byDepartment.filter((d) => d.total > 0).map((d) => ({ ...d, count: d.total }))} action={allCharts} />
        <ResolutionRatePanel rows={byDepartment} action={allCharts} />
        <div className="col-12"><RepeatedDetailsPanel /></div>
        <TrendCharts />
        <div className="col-12"><ActivityPanel entries={s.recentActivity} /></div>
      </div>
    </>
  );
}
