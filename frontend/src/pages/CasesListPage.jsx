import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { casesApi, usersApi } from '../api/endpoints';
import DepartmentFilter from '../components/DepartmentFilter';
import EmptyState from '../components/EmptyState';
import FilterSelect from '../components/FilterSelect';
import FilterTabs from '../components/FilterTabs';
import HandledBy from '../components/HandledBy';
import ListResult from '../components/ListResult';
import PageHeader from '../components/PageHeader';
import SearchFilterBar from '../components/SearchFilterBar';
import SeverityBadge from '../components/SeverityBadge';
import StatusBadge from '../components/StatusBadge';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useListPage } from '../hooks/useListPage';
import { CASE_STATUS, CASE_STATUS_GROUPS, SEVERITY, statusTabs } from '../utils/constants';
import { formatMoney, timeAgo } from '../utils/format';

const DEFAULTS = { limit: 10, sort: '-createdAt' };
const FILTERS = ['status', 'severity', 'departmentId', 'assignedOfficerId'];
const SEVERITIES = Object.entries(SEVERITY).map(([value, { label }]) => ({ value, label }));

export default function CasesListPage() {
  const { user, isAdmin, canTriage } = useAuth();
  const isOfficer = user.role === 'OFFICER';
  const severalDepartments = isAdmin || user.departments.filter((d) => !d.isOther).length > 1;
  const { pager, list, search, setSearch, hasFilters, active, reset } = useListPage(DEFAULTS, FILTERS, casesApi.list, 'status');

  // Officers can only ask for their own cases; heads and admins choose any officer.
  const officers = useApi(() => (isOfficer ? Promise.resolve([]) : usersApi.officers(pager.departmentId)), [isOfficer, pager.departmentId]);
  const people = [...(canTriage ? [{ value: user.id, label: 'Me' }] : []), ...(officers.data ?? []).filter((o) => o.id !== user.id).map((o) => ({ value: o.id, label: o.fullName }))];
  const tabs = useMemo(() => statusTabs(CASE_STATUS, CASE_STATUS_GROUPS, 'ACTIVE', pager.status), [pager.status]);

  const columns = useMemo(
    () => [
      { key: 'caseNumber', header: 'Case', sortKey: 'caseNumber', hideOnCard: true, render: (c) => <Link to={`/cases/${c.id}`} className="ref-no">{c.caseNumber}</Link> },
      { key: 'title', header: 'Title', sortKey: 'title', render: (c) => <span className="fw-semibold">{c.title}</span> },
      { key: 'severity', header: 'Severity', sortKey: 'severity', render: (c) => <SeverityBadge severity={c.severity} /> },
      { key: 'status', header: 'Status', sortKey: 'status', render: (c) => <StatusBadge kind="case" status={c.status} /> },
      { key: 'reportCount', header: 'Reports', className: 'text-end', render: (c) => c.reportCount },
      { key: 'totalLoss', header: 'Reported loss', className: 'text-end', render: (c) => <span className="amount">{formatMoney(c.totalLoss)}</span> },
      { key: 'assignedOfficer', header: 'Officer', render: (c) => <HandledBy officer={c.assignedOfficer} department={severalDepartments && c.department} /> },
      { key: 'updatedAt', header: 'Updated', sortKey: 'updatedAt', render: (c) => <span className="small text-nowrap">{timeAgo(c.updatedAt)}</span> },
    ],
    [severalDepartments],
  );

  return (
    <>
      <PageHeader title={isAdmin ? 'All cases' : 'Cases'} subtitle="Groups of reports about the same scammer, with the follow-up actions taken.">
        {canTriage && user.departments.length > 0 && (
          <Link to="/cases/new" className="btn btn-primary">
            <i className="bi bi-folder-plus" aria-hidden="true" />
            New case
          </Link>
        )}
      </PageHeader>

      <FilterTabs label="Status" value={pager.status} options={tabs} onChange={(status) => pager.update({ status })} />
      <SearchFilterBar search={search} onSearch={setSearch} active={active} label="Search cases" placeholder="Case number or title" onReset={hasFilters ? reset : undefined}>
        <FilterSelect id="c-severity" label="Severity" value={pager.severity} any="Any severity" options={SEVERITIES} onChange={(severity) => pager.update({ severity })} />
        <FilterSelect id="c-officer" label="Officer" value={pager.assignedOfficerId} any="Anyone" options={people} onChange={(assignedOfficerId) => pager.update({ assignedOfficerId })} />
        <DepartmentFilter withOther={false} value={pager.departmentId} onChange={(departmentId) => pager.update({ departmentId, assignedOfficerId: '' })} />
      </SearchFilterBar>

      <ListResult list={list} pager={pager} loadingLabel="Loading cases…" caption="Cases" columns={columns}
        rowTo={(c) => `/cases/${c.id}`}
        cardTitle={(c) => <Link to={`/cases/${c.id}`} className="ref-no">{c.caseNumber}</Link>}
        empty={
          <EmptyState icon="folder2" title={hasFilters ? 'No cases match these filters' : 'No cases yet'}>
            {!hasFilters && 'Open a flagged report and use "Create new case" to start one.'}
          </EmptyState>
        } />
    </>
  );
}
