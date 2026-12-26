import { Link } from 'react-router-dom';
import { indicatorsApi } from '../api/endpoints';
import { RiskBadge } from '../components/Badges';
import EmptyState from '../components/EmptyState';
import FilterSelect from '../components/FilterSelect';
import FilterTabs from '../components/FilterTabs';
import IndicatorTag from '../components/IndicatorTag';
import ListResult from '../components/ListResult';
import PageHeader from '../components/PageHeader';
import SearchFilterBar from '../components/SearchFilterBar';
import { useListPage } from '../hooks/useListPage';
import { INDICATOR_TYPES, REPEATED_MIN_REPORTS, RISK_LEVEL } from '../utils/constants';
import { formatDate } from '../utils/format';

const DEFAULTS = { limit: 10, sort: '-reportCount' };
const FILTERS = ['type', 'riskLevel', 'minReports', 'active'];
const TYPES = [{ value: '', label: 'All' }, ...Object.entries(INDICATOR_TYPES).map(([value, m]) => ({ value, label: m.label.split(' /')[0] }))];
const SEEN_IN = [{ value: 2, label: '2 or more reports' }, { value: REPEATED_MIN_REPORTS, label: `${REPEATED_MIN_REPORTS} or more reports` }];
const RISKS = Object.entries(RISK_LEVEL).map(([value, label]) => ({ value, label }));
const ACTIVITY = [{ value: 'true', label: 'With active reports' }, { value: 'false', label: 'Only finished reports' }];

const number = (key, header) => ({ key, header, sortKey: key, className: 'text-end', render: (i) => i[key] });
const date = (key, header) => ({ key, header, sortKey: key, render: (i) => <span className="text-nowrap">{formatDate(i[key])}</span> });
const tag = (i) => <Link to={`/intelligence/${i.id}`} className="text-decoration-none"><IndicatorTag indicator={i} /></Link>;
const COLUMNS = [
  { key: 'type', header: 'Detail', sortKey: 'type', hideOnCard: true, render: tag },
  {
    key: 'reportCount',
    header: 'Reports',
    sortKey: 'reportCount',
    render: (i) => <span className="text-nowrap"><strong>{i.reportCount}</strong>{i.repeated && <span className="badge bg-warning ms-2">Repeated</span>}</span>,
  },
  number('activeReportCount', 'Active'),
  number('resolvedReportCount', 'Resolved'),
  number('caseCount', 'Cases'),
  date('firstReportedAt', 'First'),
  date('lastReportedAt', 'Last'),
  { key: 'riskLevel', header: 'Risk', sortKey: 'riskLevel', render: (i) => <><RiskBadge level={i.riskLevel} />{i.riskSource === 'MANUAL' && <div className="small text-muted-strong">set by staff</div>}</> },
];

/** The scam intelligence database: every detail of a scammer and how often it was reported. Staff only. */
export default function IntelligencePage() {
  const { pager, list, search, setSearch, hasFilters, active, reset } = useListPage(DEFAULTS, FILTERS, indicatorsApi.list, 'type');
  const set = (key) => (value) => pager.update({ [key]: value });

  return (
    <>
      <PageHeader title="Scam intelligence" subtitle={`Phone numbers, accounts, websites and other details of scammers. Marked rows appear in ${REPEATED_MIN_REPORTS} or more reports.`} />

      <FilterTabs label="Type of detail" value={pager.type} options={TYPES} onChange={set('type')} />
      <SearchFilterBar search={search} onSearch={setSearch} active={active} label="Search scammer details" placeholder="Phone, account, website, email or handle" onReset={hasFilters ? reset : undefined}>
        <FilterSelect id="i-minReports" label="Seen in" value={pager.minReports} any="Any number" options={SEEN_IN} onChange={set('minReports')} />
        <FilterSelect id="i-riskLevel" label="Risk" value={pager.riskLevel} any="Any risk" options={RISKS} onChange={set('riskLevel')} />
        <FilterSelect id="i-active" label="Reports" value={pager.active} any="Active or finished" options={ACTIVITY} onChange={set('active')} />
      </SearchFilterBar>

      <ListResult list={list} pager={pager} loadingLabel="Loading scam intelligence…" caption="Scammer details" columns={COLUMNS} cardTitle={tag}
        rowTo={(i) => `/intelligence/${i.id}`}
        rowClassName={(i) => (i.repeated ? 'row-flagged' : '')}
        empty={
          <EmptyState icon="diagram-3" title={hasFilters ? 'Nothing matches these filters' : 'No scammer details yet'}
            action={hasFilters && <button type="button" className="btn btn-outline-primary btn-sm" onClick={reset}>Clear filters</button>}>
            {pager.search && 'A part of a number is only found in reports you work on. Enter the complete number to search everywhere.'}
          </EmptyState>
        } />
      <p className="footnote mt-3">Counts include the reports of all departments, without rejected and withdrawn ones. A high count is a reason to look closer, not a proof.</p>
    </>
  );
}
