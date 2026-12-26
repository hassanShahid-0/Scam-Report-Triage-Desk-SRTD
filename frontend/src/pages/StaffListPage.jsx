import { useState } from 'react';
import { Link } from 'react-router-dom';
import { headsApi, officersApi } from '../api/endpoints';
import Avatar from '../components/Avatar';
import { ActiveBadge } from '../components/Badges';
import DepartmentFilter from '../components/DepartmentFilter';
import DepartmentNames from '../components/DepartmentNames';
import EmptyState from '../components/EmptyState';
import FilterSelect from '../components/FilterSelect';
import ListResult from '../components/ListResult';
import PageHeader from '../components/PageHeader';
import SearchFilterBar from '../components/SearchFilterBar';
import StaffDialogs from '../components/StaffDialogs';
import { useAuth } from '../hooks/useAuth';
import { useManagedDepartments } from '../hooks/useDepartments';
import { useListPage } from '../hooks/useListPage';
import { ACCOUNT_STATUS } from '../utils/constants';
import { formatDate, formatRate } from '../utils/format';

const DEFAULTS = { limit: 10, sort: 'fullName' };
const FILTERS = ['departmentId', 'isActive'];

const PAGES = {
  officer: {
    path: '/officers',
    api: officersApi,
    title: 'Officers',
    create: 'New officer',
    head: 'The case officers of the departments you head. New reports go to the active officer with the lowest workload.',
    admin: 'Every case officer with their workload and results. Department heads create and manage them; you can step in when an account needs it.',
  },
  head: {
    path: '/heads',
    api: headsApi,
    title: 'Department heads',
    create: 'New department head',
    admin: 'Heads assign reports, manage the officers of their departments and answer their questions.',
  },
};

const number = (key, header) => ({ key, header, sortKey: key, className: 'text-end', render: (o) => o[key] });

/** Officers (heads: of their departments, admins: all) or department heads (admins only). */
export default function StaffListPage({ kind }) {
  const { isAdmin } = useAuth();
  const { path, api, title, create, ...subtitle } = PAGES[kind];
  const { pager, list, search, setSearch, hasFilters, active, reset } = useListPage(DEFAULTS, FILTERS, api.list);
  const [dialog, setDialog] = useState(null); // null | { type, person }
  const managed = useManagedDepartments();
  // The API has the same rule: an officer who also works for another head can only be changed by an admin.
  const withRights = (person) => ({ ...person, canEditAccount: isAdmin || person.departments.every((d) => managed.some((own) => own.id === d.id)) });
  const canCreate = managed.length > 0 && (kind === 'head' || !isAdmin);

  const name = (p) => <Link to={`${path}/${p.id}`} className="fw-semibold">{p.fullName}</Link>;
  const person = (p) => <div className="d-flex align-items-center gap-3"><Avatar name={p.fullName} /><div className="min-w-0">{name(p)}<div className="small text-muted-strong text-break">{p.email}</div></div></div>;
  const columns = [
    { key: 'fullName', header: 'Name', sortKey: 'fullName', hideOnCard: true, render: person },
    { key: 'departments', header: 'Departments', render: (p) => <DepartmentNames departments={p.departments} /> },
    { key: 'isActive', header: 'Account', sortKey: kind === 'officer' ? 'isActive' : undefined, render: (p) => <ActiveBadge active={p.isActive} /> },
    // The page of an officer has this date as well; here the results need the space.
    ...(kind === 'head' ? [{ key: 'createdAt', header: 'Created', sortKey: 'createdAt', render: (p) => <span className="small text-nowrap">{formatDate(p.createdAt)}</span> }] : []),
    ...(kind === 'officer'
      ? [
          number('workload', 'Workload'),
          number('assigned', 'Assigned'),
          number('active', 'Open'),
          number('resolved', 'Resolved'),
          { ...number('resolutionRate', 'Rate'), render: (o) => formatRate(o.resolutionRate) },
        ]
      : []),
    {
      key: 'actions',
      header: <span className="visually-hidden">Actions</span>,
      className: 'text-end text-nowrap',
      render: (row) => {
        const person = withRights(row);
        return (
          <>
            <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setDialog({ type: 'edit', person })}>Edit<span className="visually-hidden"> {row.fullName}</span></button>
            {person.canEditAccount && (
              <button type="button" className={`btn btn-sm ms-2 ${row.isActive ? 'btn-outline-danger' : 'btn-outline-primary'}`} onClick={() => setDialog({ type: 'status', person })}>
                {row.isActive ? 'Disable' : 'Enable'}<span className="visually-hidden"> {row.fullName}</span>
              </button>
            )}
          </>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader title={title} subtitle={isAdmin ? subtitle.admin : subtitle.head}>
        {kind === 'officer' && <Link to="/workload" className="btn btn-outline-primary"><i className="bi bi-bar-chart" aria-hidden="true" />Workload</Link>}
        {canCreate && (
          <button type="button" className="btn btn-primary" onClick={() => setDialog({ type: 'new' })}>
            <i className="bi bi-person-plus" aria-hidden="true" />{create}
          </button>
        )}
      </PageHeader>

      <SearchFilterBar search={search} onSearch={setSearch} placeholder="Name or email" active={active} onReset={hasFilters ? reset : undefined}>
        <DepartmentFilter managed withOther={false} value={pager.departmentId} onChange={(departmentId) => pager.update({ departmentId })} />
        <FilterSelect id="s-active" label="Account" value={pager.isActive} onChange={(isActive) => pager.update({ isActive })} options={ACCOUNT_STATUS} />
      </SearchFilterBar>

      <ListResult list={list} pager={pager} loadingLabel="Loading accounts…" caption={title} columns={columns}
        cardTitle={person} rowTo={(p) => `${path}/${p.id}`}
        empty={<EmptyState icon="people" title={hasFilters ? 'Nobody matches these filters' : 'Nobody here yet'} />} />

      <StaffDialogs kind={kind} dialog={dialog} onClose={() => setDialog(null)} onDone={() => { setDialog(null); list.refetch(); }} />
    </>
  );
}
