import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usersApi } from '../api/endpoints';
import AccountStatusDialog from '../components/AccountStatusDialog';
import Avatar from '../components/Avatar';
import { ActiveBadge, RoleBadge } from '../components/Badges';
import DepartmentFilter from '../components/DepartmentFilter';
import DepartmentNames from '../components/DepartmentNames';
import EmptyState from '../components/EmptyState';
import FilterSelect from '../components/FilterSelect';
import FilterTabs from '../components/FilterTabs';
import ListResult from '../components/ListResult';
import PageHeader from '../components/PageHeader';
import SearchFilterBar from '../components/SearchFilterBar';
import { useAuth } from '../hooks/useAuth';
import { useListPage } from '../hooks/useListPage';
import { ACCOUNT_STATUS, ROLES } from '../utils/constants';
import { formatDate } from '../utils/format';

const DEFAULTS = { limit: 10, sort: 'fullName' };
const FILTERS = ['role', 'departmentId', 'isActive'];
const ROLE_OPTIONS = [{ value: '', label: 'Everybody' }, ...Object.entries(ROLES).map(([value, { label }]) => ({ value, label: `${label}s` }))];
/** Officers and heads have a page of their own. */
const PAGE = { OFFICER: '/officers', HEAD: '/heads' };

/** Every account of every role, for admins: who can log in, and who cannot. */
export default function UsersPage() {
  const { user } = useAuth();
  const { pager, list, search, setSearch, hasFilters, active, reset } = useListPage(DEFAULTS, FILTERS, usersApi.list, 'role');
  const [toggling, setToggling] = useState(null);

  const name = (u) => (PAGE[u.role] ? <Link to={`${PAGE[u.role]}/${u.id}`} className="fw-semibold">{u.fullName}</Link> : <span className="fw-semibold">{u.fullName}{u.id === user.id && ' (you)'}</span>);
  const person = (u) => <div className="d-flex align-items-center gap-3"><Avatar name={u.fullName} /><div className="min-w-0">{name(u)}<div className="small text-muted-strong text-break">{u.email}</div></div></div>;
  const columns = [
    { key: 'fullName', header: 'Name', sortKey: 'fullName', hideOnCard: true, render: person },
    { key: 'role', header: 'Role', sortKey: 'role', render: (u) => <RoleBadge role={u.role} /> },
    { key: 'departments', header: 'Departments', render: (u) => <DepartmentNames departments={u.departments} /> },
    { key: 'createdAt', header: 'Since', sortKey: 'createdAt', render: (u) => <span className="small text-nowrap">{formatDate(u.createdAt)}</span> },
    { key: 'isActive', header: 'Account', render: (u) => <ActiveBadge active={u.isActive} /> },
    {
      key: 'actions',
      header: <span className="visually-hidden">Actions</span>,
      className: 'text-end',
      render: (u) => u.id !== user.id && (
        <button type="button" className={`btn btn-sm ${u.isActive ? 'btn-outline-danger' : 'btn-outline-primary'}`} onClick={() => setToggling(u)}>
          {u.isActive ? 'Disable' : 'Enable'}<span className="visually-hidden"> {u.fullName}</span>
        </button>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="All accounts" subtitle="Everybody who can log in. Reporters register themselves, you create department heads, and heads create the officers of their departments.">
        <Link to="/heads" className="btn btn-outline-primary"><i className="bi bi-person-badge" aria-hidden="true" />Department heads</Link>
      </PageHeader>

      <FilterTabs label="Role" value={pager.role} options={ROLE_OPTIONS} onChange={(role) => pager.update({ role })} />
      <SearchFilterBar search={search} onSearch={setSearch} active={active} placeholder="Name or email" onReset={hasFilters ? reset : undefined}>
        <DepartmentFilter withOther={false} value={pager.departmentId} onChange={(departmentId) => pager.update({ departmentId })} />
        <FilterSelect id="u-active" label="Account" value={pager.isActive} options={ACCOUNT_STATUS} onChange={(isActive) => pager.update({ isActive })} />
      </SearchFilterBar>

      <ListResult list={list} pager={pager} loadingLabel="Loading accounts…" caption="Accounts" columns={columns} cardTitle={person}
        empty={<EmptyState icon="people" title="Nobody matches these filters" />} />

      <AccountStatusDialog person={toggling} save={usersApi.setStatus} onClose={() => setToggling(null)} onDone={() => { setToggling(null); list.refetch(); }} />
    </>
  );
}
