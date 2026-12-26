import { Link } from 'react-router-dom';
import { analyticsApi } from '../api/endpoints';
import Avatar from '../components/Avatar';
import { ActiveBadge, RoleBadge } from '../components/Badges';
import DataTable from '../components/DataTable';
import DepartmentFilter from '../components/DepartmentFilter';
import EmptyState from '../components/EmptyState';
import ErrorState from '../components/ErrorState';
import ListResult from '../components/ListResult';
import PageHeader from '../components/PageHeader';
import SearchFilterBar from '../components/SearchFilterBar';
import StatStrip from '../components/StatStrip';
import WorkloadBar from '../components/WorkloadBar';
import { useApi } from '../hooks/useApi';
import { useManagedDepartments } from '../hooks/useDepartments';
import { useListPage } from '../hooks/useListPage';
import { CASE_STATUS_GROUPS, REPORT_STATUS_GROUPS } from '../utils/constants';
import { formatHours, formatRate } from '../utils/format';

const DEFAULTS = { limit: 10, sort: '-workload' };
const FILTERS = ['departmentId'];
const OPEN = REPORT_STATUS_GROUPS.OPEN.value;
const ACTIVE = CASE_STATUS_GROUPS.ACTIVE.value;

const number = (key, header) => ({ key, header, sortKey: key, className: 'text-end' });
const highest = (rows) => Math.max(0, ...rows.map((r) => r.workload));

/** How the work is spread over officers and departments. Heads: their departments, admins: all. */
export default function WorkloadPage() {
  const { pager, list, hasFilters, reset } = useListPage(DEFAULTS, FILTERS, analyticsApi.officers);
  const { departmentId } = pager;
  const departments = useApi(() => analyticsApi.departments({ departmentId }), [departmentId]);
  const several = useManagedDepartments().length > 1;

  const rows = departments.data ?? [];
  const sum = (key) => rows.reduce((n, d) => n + d[key], 0);
  const inDepartment = departmentId ? `&departmentId=${departmentId}` : '';
  const person = (o) => (o.role === 'OFFICER' ? <Link to={`/officers/${o.id}`} className="fw-semibold">{o.fullName}</Link> : <span className="fw-semibold">{o.fullName}</span>);
  const top = highest(list.data?.data ?? []);
  const busiest = highest(rows);

  const officerColumns = [
    {
      key: 'fullName',
      header: 'Name',
      sortKey: 'fullName',
      render: (o) => <span className="d-inline-flex align-items-center gap-2"><Avatar name={o.fullName} size="1.9rem" />{person(o)}{o.role !== 'OFFICER' && <span className="ms-2"><RoleBadge role={o.role} short /></span>}{!o.isActive && <span className="ms-2"><ActiveBadge active={false} /></span>}</span>,
    },
    { key: 'workload', header: 'In work now', sortKey: 'workload', render: (o) => <WorkloadBar value={o.workload} max={top} /> },
    { ...number('active', 'Open reports'), render: (o) => <Link to={`/reports?assignedOfficerId=${o.id}&status=${OPEN}${inDepartment}`}>{o.active}</Link> },
    { key: 'activeCases', header: 'Active cases', className: 'text-end', render: (o) => <Link to={`/cases?assignedOfficerId=${o.id}&status=${ACTIVE}${inDepartment}`}>{o.activeCases}</Link> },
    number('assigned', 'Assigned'),
    number('resolved', 'Resolved'),
    number('rejected', 'Rejected'),
    { ...number('resolutionRate', 'Rate'), render: (o) => formatRate(o.resolutionRate) },
    { ...number('averageResolutionHours', 'Average time'), render: (o) => <span className="text-nowrap">{formatHours(o.averageResolutionHours)}</span> },
  ];
  const departmentColumns = [
    { key: 'name', header: 'Department', render: (d) => <Link to={`/departments/${d.id}`} className="fw-semibold">{d.name}</Link> },
    { key: 'workload', header: 'In work now', render: (d) => <WorkloadBar value={d.workload} max={busiest} /> },
    { key: 'officers', header: 'Officers', className: 'text-end' },
    { key: 'perOfficer', header: 'Per officer', className: 'text-end', render: (d) => (d.officers ? (d.workload / d.officers).toFixed(1) : '—') },
    { key: 'open', header: 'Open reports', className: 'text-end', render: (d) => <Link to={`/reports?departmentId=${d.id}&status=${OPEN}`}>{d.open}</Link> },
    { key: 'unassigned', header: 'Without officer', className: 'text-end', render: (d) => <Link to={`/assignments?departmentId=${d.id}`}>{d.unassigned}</Link> },
    { key: 'activeCases', header: 'Active cases', className: 'text-end', render: (d) => <Link to={`/cases?departmentId=${d.id}&status=${ACTIVE}`}>{d.activeCases}</Link> },
  ];

  return (
    <>
      <PageHeader title="Officer workload" subtitle="In work are reports that still need a decision and reports in an active case, in all departments of the officer. A new report goes to the active officer with the lowest number.">
        <Link to="/officers" className="btn btn-outline-primary"><i className="bi bi-people" aria-hidden="true" />Officers</Link>
      </PageHeader>

      {several && (
        <SearchFilterBar onReset={hasFilters ? reset : undefined}>
          <DepartmentFilter managed withOther={false} value={departmentId} onChange={(id) => pager.update({ departmentId: id })} />
        </SearchFilterBar>
      )}

      {departments.loading && !departments.data ? (
        <div className="skeleton mb-4" style={{ height: '6rem' }} role="status"><span className="visually-hidden">Loading…</span></div>
      ) : departments.error ? (
        <div className="panel mb-4"><ErrorState error={departments.error} onRetry={departments.refetch} /></div>
      ) : (
        <StatStrip label="Work in total" items={[
          { label: 'Reports in work', count: sum('workload'), tone: 'linked' },
          { label: 'Open reports', count: sum('open'), tone: 'review', to: `/reports?status=${OPEN}${inDepartment}` },
          { label: 'Waiting for an officer', count: sum('unassigned'), tone: 'flagged', to: `/assignments?${inDepartment.slice(1)}` },
          { label: 'Active cases', count: sum('activeCases'), tone: 'neutral', to: `/cases?status=${ACTIVE}${inDepartment}` },
        ]} />
      )}

      <h2 className="h5">By officer</h2>
      <ListResult list={list} pager={pager} loadingLabel="Loading the officers…" caption="Workload by officer" columns={officerColumns}
        empty={<EmptyState icon="people" title="Nobody works here yet" />} />

      {rows.length > 1 && (
        <section className="mt-4" aria-labelledby="by-department">
          <h2 className="h5" id="by-department">By department</h2>
          <DataTable caption="Workload by department" columns={departmentColumns} rows={rows} />
        </section>
      )}
    </>
  );
}
