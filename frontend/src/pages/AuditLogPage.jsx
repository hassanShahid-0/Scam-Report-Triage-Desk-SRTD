import { auditApi } from '../api/endpoints';
import DepartmentFilter from '../components/DepartmentFilter';
import EmptyState from '../components/EmptyState';
import FilterDate from '../components/FilterDate';
import FilterSelect from '../components/FilterSelect';
import FilterTabs from '../components/FilterTabs';
import ListResult from '../components/ListResult';
import PageHeader from '../components/PageHeader';
import SearchFilterBar from '../components/SearchFilterBar';
import { useDepartments } from '../hooks/useDepartments';
import { useListPage } from '../hooks/useListPage';
import { AUDIT_ENTITY_TYPES, ROLES } from '../utils/constants';
import { formatDateTime } from '../utils/format';

const DEFAULTS = { limit: 20 };
const FILTERS = ['action', 'departmentId', 'entityType', 'from', 'to', 'actorId', 'entityId'];
const ACTIONS = [{ value: '', label: 'All' }, { value: 'CREATE', label: 'Created' }, { value: 'UPDATE', label: 'Changed' }, { value: 'DELETE', label: 'Deleted' }];
const RECORDS = Object.entries(AUDIT_ENTITY_TYPES).map(([value, label]) => ({ value, label }));
const ACTION_VARIANT = { CREATE: 'success', UPDATE: 'info', DELETE: 'danger' };

/** Read-only view of the server-side audit log, for staff. The API limits it to the user's departments. */
export default function AuditLogPage() {
  const { pager, list, search, setSearch, hasFilters, active, reset } = useListPage(DEFAULTS, FILTERS, auditApi.list, 'action');
  const severalDepartments = useDepartments().length > 1;
  const set = (key) => (value) => pager.update({ [key]: value });
  const columns = [
    { key: 'createdAt', header: 'When', render: (a) => <time dateTime={a.createdAt} className="small text-nowrap">{formatDateTime(a.createdAt)}</time> },
    {
      key: 'actor',
      header: 'Who',
      render: (a) =>
        a.actor ? (
          <button type="button" className="btn btn-link btn-sm p-0 text-start" onClick={() => pager.update({ actorId: a.actor.id })} title="Show only this person's activity">
            {a.actor.fullName}
          </button>
        ) : (
          <span className="text-muted-strong">System</span>
        ),
    },
    { key: 'actorRole', header: 'Role', render: (a) => <span className="small">{ROLES[a.actorRole]?.label ?? 'System'}</span> },
    { key: 'action', header: 'Action', render: (a) => <span className={`badge bg-${ACTION_VARIANT[a.action]}`}>{ACTIONS.find(({ value }) => value === a.action)?.label ?? a.action}</span> },
    { key: 'entityType', header: 'Record', render: (a) => AUDIT_ENTITY_TYPES[a.entityType] ?? a.entityType },
    ...(severalDepartments ? [{ key: 'department', header: 'Department', render: (a) => <span className="small">{a.department?.name ?? '—'}</span> }] : []),
    {
      key: 'summary',
      header: 'What changed',
      render: (a) => (
        <div style={{ maxWidth: '40rem' }}>
          <div>{a.summary}</div>
          {a.changes && (
            <details className="small">
              <summary className="text-muted-strong">Changed fields ({Object.keys(a.changes).length})</summary>
              <pre className="changes-json">{JSON.stringify(a.changes, null, 2)}</pre>
            </details>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Audit logs" subtitle="Every create, update and delete in the triage workflow: who did it, to which record, and when. Entries cannot be edited or deleted." />
      <FilterTabs label="Action" value={pager.action} options={ACTIONS} onChange={set('action')} />
      <SearchFilterBar search={search} onSearch={setSearch} active={active} label="Search the audit logs" placeholder="Search summaries, e.g. SRD-2026 or CASE-2026" onReset={hasFilters ? reset : undefined}>
        <DepartmentFilter value={pager.departmentId} onChange={set('departmentId')} />
        <FilterSelect id="a-entity" label="Record type" value={pager.entityType} any="Any record" options={RECORDS} onChange={set('entityType')} />
        <FilterDate id="a-from" label="From" value={pager.from} onChange={set('from')} />
        <FilterDate id="a-to" label="To" value={pager.to} min={pager.from} onChange={set('to')} />
      </SearchFilterBar>
      {pager.actorId && (
        <p className="small">
          Showing one person&apos;s activity.{' '}
          <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={() => pager.update({ actorId: '' })}>Show everyone</button>
        </p>
      )}

      <ListResult list={list} pager={pager} loadingLabel="Loading the audit logs…" caption="Audit logs" columns={columns}
        empty={<EmptyState icon="journal" title="No activity matches these filters" />} />
    </>
  );
}
