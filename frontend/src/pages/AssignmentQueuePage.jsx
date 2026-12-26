import { useState } from 'react';
import { Link } from 'react-router-dom';
import { reportsApi } from '../api/endpoints';
import DepartmentFilter from '../components/DepartmentFilter';
import EmptyState from '../components/EmptyState';
import ListResult from '../components/ListResult';
import PageHeader from '../components/PageHeader';
import RoutingDialog from '../components/RoutingDialog';
import SearchFilterBar from '../components/SearchFilterBar';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useDebounce } from '../hooks/useDebounce';
import { useDepartments } from '../hooks/useDepartments';
import { usePagination } from '../hooks/usePagination';
import { formatMoney, timeAgo } from '../utils/format';

const DEFAULTS = { limit: 10, sort: 'createdAt' };

/**
 * Reports that automatic assignment left to a person: OTHER department, or no officer available.
 * `other`: only the ones for which the reporter did not know a department.
 */
export default function AssignmentQueuePage({ other = false }) {
  const { isAdmin } = useAuth();
  const pager = usePagination(DEFAULTS);
  const [search, setSearch] = useState('');
  const term = useDebounce(search, 400);
  const [dialog, setDialog] = useState(null); // null | { kind, report }
  const otherId = useDepartments().find((d) => d.isOther)?.id;

  const query = { ...pager.query, search: term || undefined, ...(other && { departmentId: otherId }) };
  const ready = !other || !!otherId;
  const list = useApi(() => (ready ? reportsApi.unassigned(query) : Promise.resolve(null)), [JSON.stringify(query), ready]);
  const hasFilters = search || pager.departmentId || pager.escalated;

  // An admin decides about every department, so there is nobody to escalate to.
  const actions = [['assign', 'Assign'], ['move', 'Move'], ...(isAdmin ? [] : [['escalate', 'Escalate']])];
  const columns = [
    { key: 'referenceNo', header: 'Reference', sortKey: 'referenceNo', hideOnCard: true, render: (r) => <Link to={`/reports/${r.id}`} className="ref-no">{r.referenceNo}</Link> },
    {
      key: 'title',
      header: 'Title',
      sortKey: 'title',
      render: (r) => (
        <>
          <div className="fw-semibold">{r.title}</div>
          <div className="small text-muted-strong">{r.scamType?.name}</div>
        </>
      ),
    },
    ...(other
      ? []
      : [{
          key: 'department',
          header: 'Department',
          render: (r) => (
            <>
              {r.department.name}
              {r.escalated && <span className="badge bg-warning ms-2">Escalated</span>}
            </>
          ),
        }]),
    { key: 'amountLost', header: 'Lost', sortKey: 'amountLost', className: 'text-end', render: (r) => <span className="amount">{formatMoney(r.amountLost)}</span> },
    { key: 'createdAt', header: 'Submitted', sortKey: 'createdAt', render: (r) => <span className="text-nowrap">{timeAgo(r.createdAt)}</span> },
    {
      key: 'actions',
      header: <span className="visually-hidden">Actions</span>,
      className: 'text-end text-nowrap',
      render: (r) =>
        r.escalated && !isAdmin ? (
          <span className="small text-muted-strong">Waiting for an admin</span>
        ) : (
          <>
            {other && r.escalated && <span className="badge bg-warning me-2">Escalated</span>}
            {actions.map(([kind, label]) => (
              <button key={kind} type="button" className={`btn btn-sm ms-1 ${kind === 'assign' ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setDialog({ kind, report: r })}>
                {label}<span className="visually-hidden"> {r.referenceNo}</span>
              </button>
            ))}
          </>
        ),
    },
  ];

  const reset = () => {
    setSearch('');
    pager.reset();
  };

  return (
    <>
      {other ? (
        <PageHeader title="OTHER queue"
          subtitle={`The reporters did not know which department is responsible. Read the report, choose the department and one of its officers${isAdmin ? '.' : '; when none of your departments fits, escalate it to the admin.'}`} />
      ) : (
        <PageHeader title="Unassigned reports" subtitle="New reports go to the least busy officer automatically. These need a decision: the reporter was not sure about the department, or no officer was available." />
      )}
      <SearchFilterBar search={search} onSearch={(v) => { setSearch(v); if (pager.page > 1) pager.setPage(1); }} placeholder="Title or reference" active={['departmentId', 'escalated'].filter((key) => pager[key]).length} onReset={hasFilters ? reset : undefined}>
        {!other && <DepartmentFilter managed value={pager.departmentId} onChange={(departmentId) => pager.update({ departmentId })} />}
        <div className="col-12 col-md-auto pb-2">
          <div className="form-check form-switch mb-0">
            <input className="form-check-input" type="checkbox" role="switch" id="f-escalated" checked={pager.escalated === 'true'} onChange={(e) => pager.update({ escalated: e.target.checked ? 'true' : '' })} />
            <label className="form-check-label" htmlFor="f-escalated">Escalated only</label>
          </div>
        </div>
      </SearchFilterBar>

      <ListResult list={list} pager={pager} loadingLabel="Loading the queue…" caption="Reports without an officer" columns={columns}
        cardTitle={(r) => <Link to={`/reports/${r.id}`} className="ref-no">{r.referenceNo}</Link>}
        empty={
          <EmptyState icon="check2-circle" title={hasFilters ? 'No waiting reports match these filters' : 'Nothing is waiting'}>
            {!hasFilters && (other ? 'Every report has a department.' : 'Every open report has an officer.')}
          </EmptyState>
        } />
      <RoutingDialog review kind={dialog?.kind ?? null} report={dialog?.report} onClose={() => setDialog(null)} onDone={() => { setDialog(null); list.refetch(); }} />
    </>
  );
}
