import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { reportsApi, scamTypesApi, usersApi } from '../api/endpoints';
import { MatchBadge } from '../components/Badges';
import DepartmentFilter from '../components/DepartmentFilter';
import EmptyState from '../components/EmptyState';
import FilterDate from '../components/FilterDate';
import FilterSelect from '../components/FilterSelect';
import FilterTabs from '../components/FilterTabs';
import HandledBy from '../components/HandledBy';
import IndicatorTag from '../components/IndicatorTag';
import ListResult from '../components/ListResult';
import PageHeader from '../components/PageHeader';
import ReportQuickView from '../components/ReportQuickView';
import SearchFilterBar from '../components/SearchFilterBar';
import StatusBadge from '../components/StatusBadge';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useListPage } from '../hooks/useListPage';
import { REPORT_STATUS, REPORT_STATUS_GROUPS, statusTabs } from '../utils/constants';
import { formatDate, formatMoney } from '../utils/format';

const DEFAULTS = { limit: 10, sort: '-createdAt' };
const FLAGGED = { limit: 10, sort: '-matchScore', flagged: 'true' };
const FILTERS = ['status', 'scamTypeId', 'from', 'to', 'departmentId', 'assignedOfficerId', 'unassigned', 'headReview'];
const WAITING = REPORT_STATUS_GROUPS.WAITING.value.split(',');

/** Title and explanation: reporters, officers and managers each see another set of reports. */
function heading({ role, isStaff, isAdmin, flagged }) {
  if (!isStaff) return ['My reports', 'Reports you have filed and where each one stands.'];
  const officer = role === 'OFFICER';
  if (flagged) {
    return ['Flagged reports', `${officer ? 'Your reports' : 'Reports'} that share a phone number, account, website or other detail with an earlier report, highest score first. The score is advice: compare the reports before you link them.`];
  }
  if (officer) return ['Assigned reports', 'Reports assigned to you and reports in the cases you lead. Marked rows share details with earlier reports.'];
  return [isAdmin ? 'All reports' : 'Department reports', `${isAdmin ? 'Every report in every department.' : 'Every report in the departments you head, and the ones assigned to you.'} Marked rows share details with earlier reports.`];
}

/** `flagged`: the page of flagged reports, the same list with a fixed filter. */
export default function ReportsListPage({ flagged = false }) {
  const { user, isStaff, isAdmin, canTriage } = useAuth();
  const isOfficer = user.role === 'OFFICER';
  const severalDepartments = isAdmin || user.departments?.length > 1;
  const { pager, list, search, setSearch, hasFilters, active, reset } = useListPage(flagged ? FLAGGED : DEFAULTS, flagged ? FILTERS : [...FILTERS, 'flagged'], reportsApi.list, 'status');
  const [viewed, setViewed] = useState(null);

  const types = useApi(() => scamTypesApi.list(), []);
  const officers = useApi(() => (isStaff && !isOfficer ? usersApi.officers(pager.departmentId) : Promise.resolve([])), [isStaff, isOfficer, pager.departmentId]);
  const people = [
    ...(isOfficer ? [] : [{ value: 'nobody', label: 'Nobody yet' }]),
    ...(canTriage ? [{ value: user.id, label: 'Me' }] : []),
    ...(officers.data ?? []).filter((o) => o.id !== user.id).map((o) => ({ value: o.id, label: o.fullName })),
  ];
  const [title, subtitle] = heading({ role: user.role, isStaff, isAdmin, flagged });
  const tabs = useMemo(() => statusTabs(REPORT_STATUS, REPORT_STATUS_GROUPS, 'OPEN', pager.status), [pager.status]);
  const toggle = (key) => (e) => pager.update({ [key]: e.target.checked ? 'true' : '' });

  const columns = useMemo(() => {
    const reference = {
      key: 'referenceNo',
      header: 'Reference',
      sortKey: 'referenceNo',
      hideOnCard: true,
      render: (r) => (
        <>
          <Link to={`/reports/${r.id}`} className="ref-no">{r.referenceNo}</Link>
          <button type="button" className="quick-view" onClick={() => setViewed(r)}>Quick view<span className="visually-hidden"> of {r.referenceNo}</span></button>
        </>
      ),
    };
    const happened = { key: 'incidentDate', header: 'Happened', sortKey: 'incidentDate', render: (r) => <span className="text-nowrap">{formatDate(r.incidentDate)}</span> };
    const lost = { key: 'amountLost', header: 'Lost', sortKey: 'amountLost', className: 'text-end', render: (r) => <span className="amount">{formatMoney(r.amountLost)}</span> };
    const status = { key: 'status', header: 'Status', sortKey: 'status', render: (r) => <StatusBadge status={r.status} /> };
    // The scammer details are below the title, so that all columns fit next to the sidebar.
    const title = {
      key: 'title',
      header: 'Title',
      sortKey: 'title',
      render: (r) => (
        <>
          <div className="fw-semibold">{r.title}</div>
          <div className="small text-muted-strong">{r.scamType?.name}</div>
          {r.indicators.length > 0 && (
            <div className="mt-1">
              {r.indicators.slice(0, 2).map((i) => <IndicatorTag key={i.id} indicator={i} />)}
              {r.indicators.length > 2 && <span className="small text-muted-strong text-nowrap">+{r.indicators.length - 2} more</span>}
            </div>
          )}
          {r.headReview && <span className="badge bg-warning"><i className="bi bi-question-circle" aria-hidden="true" />Question for the head</span>}
        </>
      ),
    };

    if (!isStaff) return [reference, title, status, happened, lost];
    return [
      reference,
      title,
      status,
      { key: 'matchScore', header: 'Match', sortKey: 'matchScore', render: (r) => <MatchBadge score={r.matchScore} level={r.matchLevel} /> },
      {
        key: 'assignedOfficer',
        header: 'Handled by',
        render: (r) => (
          <HandledBy
            officer={r.assignedOfficer}
            department={severalDepartments && r.department}
            fallback={r.case ? <Link to={`/cases/${r.case.id}`}>{r.case.caseNumber}</Link> : <span className="text-muted-strong">{WAITING.includes(r.status) ? 'Nobody yet' : '—'}</span>}
          />
        ),
      },
      happened,
      lost,
    ];
  }, [isStaff, severalDepartments]);

  const empty = hasFilters ? (
    <EmptyState icon="search" title="No reports match these filters" action={<button type="button" className="btn btn-outline-primary btn-sm" onClick={reset}>Clear filters</button>} />
  ) : (
    <EmptyState
      icon="file-earmark-text"
      title={flagged ? 'Nothing is flagged' : isOfficer ? 'No reports are assigned to you' : isStaff ? 'No reports yet' : 'You have not filed a report yet'}
      action={!isStaff && <Link to="/reports/new" className="btn btn-primary btn-sm">Report a scam</Link>}
    />
  );

  return (
    <>
      <PageHeader title={title} subtitle={subtitle}>
        {!isStaff && (
          <Link to="/reports/new" className="btn btn-primary">
            <i className="bi bi-plus-lg" aria-hidden="true" />
            Report a scam
          </Link>
        )}
      </PageHeader>

      <FilterTabs label="Status" value={pager.status} options={tabs} onChange={(status) => pager.update({ status })} />
      <SearchFilterBar search={search} onSearch={setSearch} active={active} label="Search reports" placeholder="Title, reference, phone, account or website" onReset={hasFilters ? reset : undefined}>
        <FilterSelect id="f-type" label="Scam type" value={pager.scamTypeId} any="Any type" options={(types.data ?? []).map((t) => ({ value: t.id, label: t.name }))} onChange={(scamTypeId) => pager.update({ scamTypeId })} />
        <FilterDate id="f-from" label="Happened from" value={pager.from} onChange={(from) => pager.update({ from })} />
        <FilterDate id="f-to" label="Happened to" value={pager.to} min={pager.from} onChange={(to) => pager.update({ to })} />
        {isStaff && (
          <FilterSelect id="f-officer" label="Handled by" value={pager.unassigned === 'true' ? 'nobody' : pager.assignedOfficerId} any="Anyone" options={people}
            onChange={(value) => pager.update({ unassigned: value === 'nobody' ? 'true' : '', assignedOfficerId: value === 'nobody' ? '' : value })} />
        )}
        {isStaff && <DepartmentFilter value={pager.departmentId} onChange={(departmentId) => pager.update({ departmentId, assignedOfficerId: '' })} />}
        {isStaff && !flagged && (
          <div className="col-12 col-md-auto d-flex flex-wrap gap-4 pb-2">
            <div className="form-check form-switch mb-0">
              <input className="form-check-input" type="checkbox" role="switch" id="f-flagged" checked={pager.flagged === 'true'} onChange={toggle('flagged')} />
              <label className="form-check-label" htmlFor="f-flagged">Flagged only</label>
            </div>
            <div className="form-check form-switch mb-0">
              <input className="form-check-input" type="checkbox" role="switch" id="f-review" checked={pager.headReview === 'true'} onChange={toggle('headReview')} />
              <label className="form-check-label" htmlFor="f-review">Waiting for the head</label>
            </div>
          </div>
        )}
      </SearchFilterBar>

      <ListResult list={list} pager={pager} loadingLabel="Loading reports…" caption="Reports" columns={columns} empty={empty}
        rowTo={(r) => `/reports/${r.id}`}
        rowClassName={(r) => (r.flagged && WAITING.includes(r.status) ? 'row-flagged' : '')}
        cardTitle={(r) => <Link to={`/reports/${r.id}`} className="ref-no">{r.referenceNo}</Link>} />
      <ReportQuickView report={viewed} onClose={() => setViewed(null)} />
    </>
  );
}
