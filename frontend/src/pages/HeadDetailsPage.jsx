import { Link, useParams } from 'react-router-dom';
import { headsApi } from '../api/endpoints';
import AccountPanel from '../components/AccountPanel';
import DataTable from '../components/DataTable';
import PageError from '../components/PageError';
import { PageSkeleton } from '../components/Skeleton';
import StaffHeader from '../components/StaffHeader';
import { useApi } from '../hooks/useApi';
import { CASE_STATUS_GROUPS, REPORT_STATUS_GROUPS } from '../utils/constants';

const BACK = { to: '/heads', label: 'Department heads' };
const department = (d) => <Link to={`/departments/${d.id}`} className="fw-semibold">{d.name}</Link>;
const number = (key, header, to) => ({ key, header, className: 'text-end', render: (d) => <Link to={to(d.id)}>{d[key]}</Link> });

const COLUMNS = [
  { key: 'name', header: 'Department', hideOnCard: true, render: department },
  { key: 'officers', header: 'Officers', className: 'text-end' },
  number('openReports', 'Open reports', (id) => `/reports?departmentId=${id}&status=${REPORT_STATUS_GROUPS.OPEN.value}`),
  number('unassignedReports', 'Without officer', (id) => `/assignments?departmentId=${id}`),
  number('openCases', 'Active cases', (id) => `/cases?departmentId=${id}&status=${CASE_STATUS_GROUPS.ACTIVE.value}`),
  {
    key: 'otherHeads',
    header: 'Other heads',
    render: (d) => (d.otherHeads.length ? d.otherHeads.map((h) => <div key={h.id} className="small"><Link to={`/heads/${h.id}`}>{h.fullName}</Link></div>) : <span className="small text-muted-strong">Nobody else</span>),
  },
];

/** One department head and what they are responsible for. Admins only. */
export default function HeadDetailsPage() {
  const { id } = useParams();
  const { data: head, error, loading, refetch } = useApi(() => headsApi.get(id), [id]);

  if (loading && !head) return <PageSkeleton label="Loading the department head…" />;
  if (error) return <PageError error={error} onRetry={refetch} what="department head" back={BACK} />;
  return (
    <>
      <StaffHeader kind="head" person={head} subtitle="Department head" back={BACK} onChanged={refetch} />
      <div className="row g-4">
        <div className="col-12 col-xl-4"><AccountPanel person={head} /></div>
        <div className="col-12 col-xl-8">
          <h2 className="h5">Responsible for</h2>
          {head.responsibilities.length ? (
            <DataTable caption={`Departments headed by ${head.fullName}`} columns={COLUMNS} rows={head.responsibilities} cardTitle={department} />
          ) : (
            <p className="text-muted-strong">No department yet. Use &quot;Edit&quot; to choose one.</p>
          )}
        </div>
      </div>
    </>
  );
}
