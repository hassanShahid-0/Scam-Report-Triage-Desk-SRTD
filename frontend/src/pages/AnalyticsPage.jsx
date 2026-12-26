import { Fragment } from 'react';
import { useNavigate } from 'react-router-dom';
import { analyticsApi, scamTypesApi, usersApi } from '../api/endpoints';
import Alert from '../components/Alert';
import {
  DepartmentReportsPanel,
  LossPanel,
  OverTimePanel,
  ResolutionRatePanel,
  ScamTypeReportsPanel,
  SeverityPanel,
  StatusPanel,
  TopDetailsPanel,
  WorkloadPanel,
} from '../components/AnalyticsPanels';
import DepartmentFilter from '../components/DepartmentFilter';
import ErrorState from '../components/ErrorState';
import FilterDate from '../components/FilterDate';
import FilterSelect from '../components/FilterSelect';
import PageHeader from '../components/PageHeader';
import PerformancePanel from '../components/PerformancePanel';
import SearchFilterBar from '../components/SearchFilterBar';
import { PageSkeleton } from '../components/Skeleton';
import StatStrip from '../components/StatStrip';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { usePagination } from '../hooks/usePagination';
import { CASE_STATUS, CASE_STATUS_GROUPS, REPORT_STATUS, REPORT_STATUS_GROUPS, SEVERITY, statusOptions } from '../utils/constants';
import { formatHours, formatMoneyShort, formatRate, plural } from '../utils/format';
import { PERIODS, RANGES, rangeStart } from '../utils/periods';

const DEFAULTS = { period: 'WEEK' };
const RECORD_FILTERS = ['departmentId', 'scamTypeId', 'officerId', 'reportStatus', 'caseStatus', 'severity'];
const CUSTOM = 'custom';
const TIMES = [...RANGES, { value: CUSTOM, label: 'Choose dates…' }];
const REPORT_STATUSES = statusOptions(REPORT_STATUS, REPORT_STATUS_GROUPS);
const CASE_STATUSES = statusOptions(CASE_STATUS, CASE_STATUS_GROUPS);
const SEVERITIES = Object.entries(SEVERITY).map(([value, { label }]) => ({ value, label }));

const TEXT = {
  OFFICER: ['Analytics', 'The totals of your departments, with your own results at the end.'],
  HEAD: ['Department analytics', 'The reports and cases of the departments you head.'],
  ADMIN: ['System analytics', 'The reports and cases of all departments.'],
};

/** While somebody types a year, the browser reports dates like 0002-05-01: wait for the whole year. */
const complete = (day) => (/^2\d{3}-/.test(day ?? '') ? day : undefined);

/** Everything the page shows, for one set of filters. Officers may not compare people or departments. */
async function loadAnalytics(filter, manages) {
  const [reports, cases, losses, indicators, departments, officers] = await Promise.all([
    analyticsApi.reports(filter),
    analyticsApi.cases(filter),
    analyticsApi.losses(filter),
    analyticsApi.indicators({ ...filter, limit: 10 }),
    manages ? analyticsApi.departments(filter) : [],
    manages ? analyticsApi.officers({ ...filter, limit: 12 }) : { data: [] },
  ]);
  return { reports, cases, losses, indicators, departments, officers: officers.data };
}

export default function AnalyticsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const pager = usePagination(DEFAULTS);
  const { range = '', period } = pager;
  const manages = user.role !== 'OFFICER';
  const [title, subtitle] = TEXT[user.role];

  const dates = range === CUSTOM ? { from: complete(pager.from), to: complete(pager.to) } : { from: rangeStart(range) };
  const filter = { period, ...dates, ...Object.fromEntries(RECORD_FILTERS.map((key) => [key, pager[key]])) };
  const { data, error, loading, refetch } = useApi(() => loadAnalytics(filter, manages), [JSON.stringify(filter)]);
  const types = useApi(() => scamTypesApi.list(), []);
  const officers = useApi(() => (manages ? usersApi.officers(pager.departmentId) : Promise.resolve([])), [manages, pager.departmentId]);
  const hasFilters = !!range || RECORD_FILTERS.some((key) => pager[key]);

  const set = (key) => (value) => pager.update({ [key]: value });
  const choose = (key) => (row) => pager.update({ [key]: row.id });

  let content;
  if (loading && !data) content = <PageSkeleton label="Calculating…" />;
  else if (error?.status === 400) content = <Alert variant="warning">{error.message.replace(/^from: /, '')}</Alert>;
  else if (error) content = <div className="panel"><ErrorState error={error} onRetry={refetch} /></div>;
  else {
    const { reports, cases, losses } = data;
    const { totals } = reports;
    content = (
      <div className={loading ? 'is-busy' : ''} aria-busy={loading}>
        <StatStrip label="Totals of this selection" columns={4} items={[
          { label: 'Reports', count: totals.total, tone: 'ink' },
          { label: 'Open', count: totals.open, tone: 'linked' },
          { label: 'Resolved', count: totals.resolved, tone: 'done' },
          { label: 'Rejected', count: totals.rejected, tone: 'rejected' },
          { label: 'Resolution rate', count: formatRate(totals.resolutionRate), tone: 'done' },
          { label: 'Average time to resolve', count: formatHours(totals.averageResolutionHours), tone: 'review' },
          { label: 'Cases', note: `${cases.totals.active} active`, count: cases.totals.total, tone: 'neutral' },
          { label: 'Reported loss', note: `in ${plural(losses.reportsWithLoss, 'report')}`, count: formatMoneyShort(losses.totalLoss), tone: 'flagged' },
        ]} />
        <div className="row g-4">
          <OverTimePanel what="Reports" period={reports.period} series={reports.series} dates={dates} />
          <OverTimePanel what="Cases" period={cases.period} series={cases.series} dates={dates} />
          {manages && <DepartmentReportsPanel rows={reports.byDepartment} onSelect={choose('departmentId')} />}
          {manages && <ResolutionRatePanel rows={data.departments} onSelect={choose('departmentId')} />}
          <ScamTypeReportsPanel rows={reports.byScamType} onSelect={choose('scamTypeId')} />
          <LossPanel rows={losses.byScamType} onSelect={choose('scamTypeId')} />
          <StatusPanel byStatus={reports.byStatus} onSelect={choose('reportStatus')} />
          <SeverityPanel bySeverity={cases.bySeverity} onSelect={choose('severity')} />
          {manages && <WorkloadPanel rows={data.officers} onSelect={choose('officerId')} />}
          <TopDetailsPanel rows={data.indicators} onSelect={(i) => navigate(`/intelligence/${i.id}`)} />
          {!manages && <div className="col-12 col-xl-6"><PerformancePanel officerId={user.id} title="Your own results" /></div>}
        </div>
        <p className="footnote mt-3 mb-0">
          Withdrawn reports never count. Dates and totals go by the day a report was submitted or a case was opened; only the line &quot;Resolved&quot; goes by the closing day.
          The filters for cases select the reports in such cases, and the filters for reports select the cases that contain such a report.
        </p>
      </div>
    );
  }

  return (
    <>
      <PageHeader title={title} subtitle={`${subtitle} Point at a chart for details, or click a bar to look only at that part.`} />
      <SearchFilterBar onReset={hasFilters ? pager.reset : undefined}>
        <FilterSelect id="an-range" label="Time" value={range} any="All time" options={TIMES} onChange={(value) => pager.update({ range: value, from: '', to: '' })} />
        {range === CUSTOM && (
          <>
            <FilterDate id="an-from" label="From" value={pager.from} max={pager.to} onChange={set('from')} />
            <FilterDate id="an-to" label="To" value={pager.to} min={pager.from} onChange={set('to')} />
          </>
        )}
        <DepartmentFilter managed value={pager.departmentId} onChange={(departmentId) => pager.update({ departmentId, officerId: '' })} />
        <FilterSelect id="an-type" label="Scam type" value={pager.scamTypeId} any="Any type" options={(types.data ?? []).map((t) => ({ value: t.id, label: t.name }))} onChange={set('scamTypeId')} />
        {manages && <FilterSelect id="an-officer" label="Officer" value={pager.officerId} any="Anyone" options={(officers.data ?? []).map((o) => ({ value: o.id, label: o.fullName }))} onChange={set('officerId')} />}
        <FilterSelect id="an-status" label="Report status" value={pager.reportStatus} any="Any status" options={REPORT_STATUSES} onChange={set('reportStatus')} />
        <FilterSelect id="an-case" label="Case status" value={pager.caseStatus} any="Any status" options={CASE_STATUSES} onChange={set('caseStatus')} />
        <FilterSelect id="an-severity" label="Severity" value={pager.severity} any="Any severity" options={SEVERITIES} onChange={set('severity')} />
        <div className="col-12 col-md-auto" role="radiogroup" aria-labelledby="an-period">
          <div id="an-period" className="form-label small fw-semibold mb-1">Charts over time</div>
          <div className="btn-group">
            {Object.entries(PERIODS).map(([value, { label }]) => (
              <Fragment key={value}>
                <input type="radio" className="btn-check" name="period" id={`an-${value}`} checked={period === value} onChange={() => set('period')(value)} />
                <label className="btn btn-outline-primary" htmlFor={`an-${value}`}>{label}</label>
              </Fragment>
            ))}
          </div>
        </div>
      </SearchFilterBar>
      {content}
    </>
  );
}
