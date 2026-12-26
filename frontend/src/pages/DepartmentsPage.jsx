import { useState } from 'react';
import { Link } from 'react-router-dom';
import { departmentsApi } from '../api/endpoints';
import { ActiveBadge } from '../components/Badges';
import ConfirmationModal from '../components/ConfirmationModal';
import DataTable from '../components/DataTable';
import DepartmentFormModal from '../components/DepartmentFormModal';
import ErrorState from '../components/ErrorState';
import PageHeader from '../components/PageHeader';
import { TableSkeleton } from '../components/Skeleton';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useNotify } from '../hooks/useNotify';

/** All departments. Numbers and details are shown only for departments the user can open. */
export default function DepartmentsPage() {
  const { isAdmin } = useAuth();
  const notify = useNotify();
  const { data, error, loading, refetch } = useApi(() => departmentsApi.list(), []);
  const [editing, setEditing] = useState(null); // null | 'new' | department
  const [removing, setRemoving] = useState(null); // null | department
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    setBusy(true);
    try {
      await departmentsApi.remove(removing.id);
      notify.success(`"${removing.name}" deleted.`);
      refetch();
    } catch {
      /* 409 toast: it says what still refers to the department */
    } finally {
      setRemoving(null);
      setBusy(false);
    }
  };

  const none = <span className="text-muted-strong">—</span>;
  const number = (key) => (d) => d.stats?.[key] ?? none;
  const heads = (d) => {
    if (!d.stats || d.isOther) return none;
    return d.stats.heads.length ? d.stats.heads.map((h) => <div key={h.id} className="small text-nowrap">{h.fullName}</div>) : <span className="badge bg-warning">No head</span>;
  };
  const title = (d) => (d.stats ? <Link to={`/departments/${d.id}`} className="fw-semibold">{d.name}</Link> : <span className="fw-semibold">{d.name}</span>);
  const columns = [
    { key: 'name', header: 'Department', hideOnCard: true, render: title },
    {
      key: 'description',
      header: 'Handles',
      render: (d) => <span className="small">{d.description || '—'}{d.isDefault && <span className="badge bg-secondary ms-2">Default</span>}{d.isOther && <span className="badge bg-secondary ms-2">Assigned by hand</span>}</span>,
    },
    { key: 'heads', header: 'Heads', render: heads },
    { key: 'officers', header: 'Officers', className: 'text-end', render: number('officers') },
    { key: 'openReports', header: 'Open reports', className: 'text-end', render: number('openReports') },
    { key: 'unassignedReports', header: 'Without officer', className: 'text-end', render: number('unassignedReports') },
    { key: 'openCases', header: 'Active cases', className: 'text-end', render: number('openCases') },
    ...(isAdmin
      ? [
          { key: 'isActive', header: 'Status', render: (d) => <ActiveBadge active={d.isActive} inactiveLabel="Inactive" /> },
          {
            key: 'actions',
            header: <span className="visually-hidden">Actions</span>,
            className: 'text-end text-nowrap',
            render: (d) => (
              <>
                <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setEditing(d)}>Edit<span className="visually-hidden"> {d.name}</span></button>
                {!d.isDefault && !d.isOther && (
                  <button type="button" className="btn btn-sm btn-outline-danger ms-2" onClick={() => setRemoving(d)}>Delete<span className="visually-hidden"> {d.name}</span></button>
                )}
              </>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader title="Departments" subtitle="Every report and case belongs to one department. Reporters choose it, and the least busy officer there gets the report.">
        {isAdmin && (
          <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
            <i className="bi bi-plus-lg" aria-hidden="true" />Add department
          </button>
        )}
      </PageHeader>

      {loading && !data ? (
        <TableSkeleton />
      ) : error ? (
        <div className="panel"><ErrorState error={error} onRetry={refetch} /></div>
      ) : (
        <DataTable caption="Departments" columns={columns} rows={data} cardTitle={title} rowTo={(d) => (d.stats ? `/departments/${d.id}` : undefined)} />
      )}

      <DepartmentFormModal show={!!editing} department={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refetch(); }} />
      <ConfirmationModal show={!!removing} title={`Delete "${removing?.name}"?`} confirmLabel="Delete department" busy={busy} onCancel={() => setRemoving(null)} onConfirm={remove}>
        <p className="mb-0">This works only for a department that was never used. One with reports, cases, scam types or members has to stay for the records: use &quot;Edit&quot; to make it inactive instead.</p>
      </ConfirmationModal>
    </>
  );
}
