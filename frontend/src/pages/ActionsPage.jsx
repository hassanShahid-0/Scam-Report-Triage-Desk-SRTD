import { Link } from 'react-router-dom';
import { actionsApi, usersApi } from '../api/endpoints';
import DepartmentFilter from '../components/DepartmentFilter';
import EmptyState from '../components/EmptyState';
import FilterSelect from '../components/FilterSelect';
import FilterTabs from '../components/FilterTabs';
import HandledBy from '../components/HandledBy';
import ListResult from '../components/ListResult';
import PageHeader from '../components/PageHeader';
import SearchFilterBar from '../components/SearchFilterBar';
import StatusBadge from '../components/StatusBadge';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useListPage } from '../hooks/useListPage';
import { ACTION_STATUS, ACTION_TYPES } from '../utils/constants';
import { formatDate, formatDateTime } from '../utils/format';

const DEFAULTS = { limit: 10, sort: '-createdAt' };
const FILTERS = ['status', 'type', 'assignedOfficerId', 'departmentId'];
const STATUSES = [{ value: '', label: 'All' }, ...Object.entries(ACTION_STATUS).map(([value, { label }]) => ({ value, label }))];
const TYPES = Object.entries(ACTION_TYPES).map(([value, label]) => ({ value, label }));

/** The actions of all cases in one list, for example to see what is still pending. They are recorded on the page of the case. */
export default function ActionsPage() {
  const { user, isAdmin, canTriage } = useAuth();
  const { pager, list, search, setSearch, hasFilters, active, reset } = useListPage(DEFAULTS, FILTERS, actionsApi.list, 'status');
  const severalDepartments = isAdmin || user.departments.filter((d) => !d.isOther).length > 1;

  // Officers cannot ask for the list of colleagues, so they only choose between everyone and themselves.
  const officers = useApi(() => (user.role === 'OFFICER' ? Promise.resolve([]) : usersApi.officers(pager.departmentId)), [pager.departmentId]);
  const people = [
    ...(canTriage ? [{ value: user.id, label: 'My cases' }] : []),
    ...(officers.data ?? []).filter((o) => o.id !== user.id).map((o) => ({ value: o.id, label: o.fullName })),
  ];

  const columns = [
    {
      key: 'type',
      header: 'Action',
      sortKey: 'type',
      hideOnCard: true,
      render: (a) => (
        <div style={{ minWidth: '14rem' }}>
          <div className="fw-semibold">{ACTION_TYPES[a.type]}</div>
          <div className="small">{a.note}</div>
        </div>
      ),
    },
    { key: 'status', header: 'Status', sortKey: 'status', render: (a) => <StatusBadge kind="action" status={a.status} /> },
    {
      key: 'case',
      header: 'Case',
      sortKey: 'caseNumber',
      render: (a) => (
        <>
          <Link to={`/cases/${a.case.id}`} className="ref-no">{a.case.caseNumber}</Link>
          <div className="small text-muted-strong">{a.case.title}</div>
        </>
      ),
    },
    { key: 'officer', header: 'Case officer', render: (a) => <HandledBy officer={a.assignedOfficer} department={severalDepartments && a.department} /> },
    {
      key: 'createdAt',
      header: 'Recorded',
      sortKey: 'createdAt',
      render: (a) => (
        <div className="small">
          <time dateTime={a.createdAt} className="text-nowrap">{formatDateTime(a.createdAt)}</time>
          <div className="text-muted-strong">by {a.performedBy?.fullName}{a.completedAt && `, done ${formatDate(a.completedAt)}`}</div>
        </div>
      ),
    },
    { key: 'visible', header: 'Public', render: (a) => <span title="Shown on the timeline of the reporters">{a.visibleToReporter ? 'Yes' : 'No'}</span> },
  ];

  return (
    <>
      <PageHeader title="Investigation actions" subtitle="Follow-up steps on all cases: bank and police referrals, takedown requests, calls to victims. Open a case to record or change one." />
      <FilterTabs label="Status" value={pager.status} options={STATUSES} onChange={(status) => pager.update({ status })} />
      <SearchFilterBar search={search} onSearch={setSearch} active={active} placeholder="Case number, title or note" onReset={hasFilters ? reset : undefined}>
        <FilterSelect id="ac-type" label="Kind of action" value={pager.type} any="Any kind" options={TYPES} onChange={(type) => pager.update({ type })} />
        <FilterSelect id="ac-officer" label="Case officer" value={pager.assignedOfficerId} any="Anyone" options={people} onChange={(assignedOfficerId) => pager.update({ assignedOfficerId })} />
        <DepartmentFilter withOther={false} value={pager.departmentId} onChange={(departmentId) => pager.update({ departmentId, assignedOfficerId: '' })} />
      </SearchFilterBar>
      <ListResult
        list={list}
        pager={pager}
        rowTo={(a) => `/cases/${a.case.id}`}
        loadingLabel="Loading the actions…"
        caption="Investigation actions"
        columns={columns}
        cardTitle={(a) => <><div className="fw-semibold">{ACTION_TYPES[a.type]}</div><div className="small">{a.note}</div></>}
        empty={
          <EmptyState icon="lightning-charge" title={hasFilters ? 'No actions match these filters' : 'No actions recorded yet'}>
            {!hasFilters && 'Open a case and use "Record an action".'}
          </EmptyState>
        }
      />
    </>
  );
}
