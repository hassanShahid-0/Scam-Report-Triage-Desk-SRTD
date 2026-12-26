import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { officersApi, reportsApi } from '../api/endpoints';
import AccountPanel from '../components/AccountPanel';
import Alert from '../components/Alert';
import { MatchBadge } from '../components/Badges';
import DataTable from '../components/DataTable';
import EmptyState from '../components/EmptyState';
import ErrorState from '../components/ErrorState';
import PageError from '../components/PageError';
import Pagination from '../components/Pagination';
import PerformancePanel from '../components/PerformancePanel';
import RoutingDialog from '../components/RoutingDialog';
import { PageSkeleton, TableSkeleton } from '../components/Skeleton';
import StaffHeader from '../components/StaffHeader';
import StatusBadge from '../components/StatusBadge';
import { useApi } from '../hooks/useApi';
import { REPORT_STATUS_GROUPS } from '../utils/constants';
import { plural, timeAgo } from '../utils/format';

const BACK = { to: '/officers', label: 'Officers' };

/** What the officer still has to finish, oldest first, with a button to hand it to somebody else. */
function OpenReports({ officer, onReassigned }) {
  const [page, setPage] = useState(1);
  const [report, setReport] = useState(null); // the one to reassign
  const { data, error, loading, refetch } = useApi(
    () => reportsApi.list({ assignedOfficerId: officer.id, status: REPORT_STATUS_GROUPS.OPEN.value, sort: 'createdAt', page, limit: 10 }),
    [officer.id, page],
  );

  const reference = (r) => <Link to={`/reports/${r.id}`} className="ref-no">{r.referenceNo}</Link>;
  const columns = [
    { key: 'referenceNo', header: 'Reference', hideOnCard: true, render: reference },
    { key: 'title', header: 'Title', render: (r) => <><div>{r.title}</div><div className="small text-muted-strong">{r.scamType?.name}</div></> },
    { key: 'department', header: 'Department', render: (r) => <span className="small">{r.department.name}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'matchScore', header: 'Match', render: (r) => <MatchBadge score={r.matchScore} level={r.matchLevel} /> },
    { key: 'assignedAt', header: 'Assigned', render: (r) => <span className="small text-nowrap">{timeAgo(r.assignedAt)}</span> },
    {
      key: 'actions',
      header: <span className="visually-hidden">Actions</span>,
      className: 'text-end',
      render: (r) => <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setReport(r)}>Reassign<span className="visually-hidden"> {r.referenceNo}</span></button>,
    },
  ];
  const done = () => {
    setReport(null);
    // The last report of the last page is gone: go back one page.
    if (data.data.length === 1 && page > 1) setPage(page - 1);
    else refetch();
    onReassigned();
  };

  let content = <TableSkeleton rows={3} label="Loading the open reports…" />;
  if (error) content = <div className="panel"><ErrorState error={error} onRetry={refetch} /></div>;
  else if (data?.data.length === 0) content = <div className="panel"><EmptyState icon="check2-circle" title="No open reports" /></div>;
  else if (data) {
    content = (
      <div aria-busy={loading}>
        <DataTable caption={`Open reports of ${officer.fullName}`} columns={columns} rows={data.data} cardTitle={reference} />
        <Pagination meta={data.meta} onPageChange={setPage} />
      </div>
    );
  }
  return (
    <section aria-labelledby="open-title">
      {!officer.isActive && data?.meta.total > 0 && (
        <Alert variant="warning">This account is disabled, but {plural(data.meta.total, 'open report')} still {data.meta.total === 1 ? 'belongs' : 'belong'} to it. Give {data.meta.total === 1 ? 'it' : 'them'} to somebody else.</Alert>
      )}
      <h2 className="h5" id="open-title">Open reports</h2>
      {content}
      <RoutingDialog kind={report ? 'assign' : null} report={report} onClose={() => setReport(null)} onDone={done} />
    </section>
  );
}

/** One officer: account, results and open work. Heads of the departments and admins. */
export default function OfficerDetailsPage() {
  const { id } = useParams();
  const { data: officer, error, loading, refetch } = useApi(() => officersApi.get(id), [id]);
  const [version, setVersion] = useState(0);

  if (loading && !officer) return <PageSkeleton label="Loading the officer…" />;
  if (error) return <PageError error={error} onRetry={refetch} what="officer" back={BACK} />;
  return (
    <>
      <StaffHeader kind="officer" person={officer} subtitle="Case officer" back={BACK} onChanged={refetch} />
      <div className="row g-4">
        <div className="col-12 col-xl-4"><AccountPanel person={officer} /></div>
        <div className="col-12 col-xl-8"><PerformancePanel officerId={officer.id} version={version} /></div>
        <div className="col-12"><OpenReports officer={officer} onReassigned={() => setVersion(version + 1)} /></div>
      </div>
    </>
  );
}
