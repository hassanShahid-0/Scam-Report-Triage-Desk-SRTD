import { INDICATOR_TYPES, REPORT_STATUS, SEVERITY } from '../utils/constants';
import { formatHours, formatMoney, formatRate } from '../utils/format';
import { isIncomplete, PERIODS } from '../utils/periods';
import ChartCard from './ChartCard';
import { BarChart, CreatedResolvedChart } from './Charts';

// The charts of the analytics page and the dashboards, one component each. Rows come as the API sends
// them. onSelect(row): what a click on a bar does.
const count = String;
const has = (rows, key) => rows.some((r) => r[key] > 0);

/** Reports or cases created and resolved. dates: the chosen { from, to }, to mark cut weeks. */
export function OverTimePanel({ what, period, series, dates, children, ...panel }) {
  const points = series.map((p) => ({ ...p, incomplete: isIncomplete(p.start, period, dates) }));
  return (
    <ChartCard title={`${what} created and resolved per ${PERIODS[period].word}`} hint={period === 'WEEK' ? 'Weeks start on Monday' : undefined} {...panel}>
      <CreatedResolvedChart what={what} period={period} points={points} />
      {children}
    </ChartCard>
  );
}

export function DepartmentReportsPanel({ rows, onSelect, ...panel }) {
  return (
    <ChartCard title="Reports by department" empty={!has(rows, 'count')} {...panel}>
      <BarChart label="reports by department" nameLabel="Department" rows={rows} bars={[{ key: 'count', label: 'Reports' }]} onSelect={onSelect} linkTo={(d) => `/departments/${d.id}`} />
    </ChartCard>
  );
}

export function ScamTypeReportsPanel({ rows, onSelect, ...panel }) {
  return (
    <ChartCard title="Reports by scam type" empty={!has(rows, 'count')} {...panel}>
      <BarChart label="reports by scam type" nameLabel="Scam type" rows={rows} bars={[{ key: 'count', label: 'Reports' }]} onSelect={onSelect} />
    </ChartCard>
  );
}

/** In the order of the workflow, not by size. */
export function StatusPanel({ byStatus, onSelect, ...panel }) {
  const rows = Object.entries(REPORT_STATUS).map(([id, { label }]) => ({ id, name: label, count: byStatus[id] }));
  return (
    <ChartCard title="Reports by status" empty={!has(rows, 'count')} {...panel}>
      <BarChart label="reports by status" nameLabel="Status" rows={rows} bars={[{ key: 'count', label: 'Reports' }]} onSelect={onSelect} />
    </ChartCard>
  );
}

export function SeverityPanel({ bySeverity, onSelect, ...panel }) {
  const rows = bySeverity.map((s) => ({ ...s, id: s.severity, name: SEVERITY[s.severity].label })).reverse();
  return (
    <ChartCard title="Cases by severity" empty={!has(rows, 'total')} {...panel}>
      <BarChart label="active and resolved cases by severity" nameLabel="Severity" rows={rows} onSelect={onSelect}
        bars={[{ key: 'active', label: 'Active' }, { key: 'finished', label: 'Resolved', done: true }]} columns={[{ key: 'total', label: 'Cases', format: count }]} />
    </ChartCard>
  );
}

/** Departments without a report have no rate. */
export function ResolutionRatePanel({ rows, onSelect, ...panel }) {
  const rated = rows.filter((d) => d.total > 0).sort((a, b) => b.resolutionRate - a.resolutionRate);
  return (
    <ChartCard title="Resolution rate by department" hint="Resolved of all reports" empty={rated.length === 0} {...panel}>
      <BarChart label="resolution rate by department" nameLabel="Department" rows={rated} bars={[{ key: 'resolutionRate', label: 'Resolved', done: true }]} format={formatRate} max={100}
        columns={[
          { key: 'resolved', label: 'Resolved reports', format: count },
          { key: 'total', label: 'Reports', format: count },
          { key: 'averageResolutionHours', label: 'Average time', format: formatHours },
        ]}
        onSelect={onSelect} linkTo={(d) => `/departments/${d.id}`} />
    </ChartCard>
  );
}

export function WorkloadPanel({ rows, onSelect, ...panel }) {
  const people = rows.map((o) => ({ ...o, name: o.fullName }));
  return (
    <ChartCard title="Officer workload" hint="Reports in work now" empty={rows.length === 0} {...panel}>
      <BarChart label="reports in work now by officer" nameLabel="Officer" rows={people} bars={[{ key: 'workload', label: 'In work now' }]}
        columns={[{ key: 'active', label: 'Open reports', format: count }, { key: 'resolved', label: 'Resolved', format: count }]}
        onSelect={onSelect} linkTo={(o) => (o.role === 'OFFICER' ? `/officers/${o.id}` : `/reports?assignedOfficerId=${o.id}`)} />
    </ChartCard>
  );
}

export function TopDetailsPanel({ rows, onSelect, ...panel }) {
  const details = rows.map((i) => ({ ...i, name: `${INDICATOR_TYPES[i.type].label.split(' /')[0]} ${i.maskedValue}` }));
  return (
    <ChartCard title="Most repeated scammer details" hint="Reports with the same detail" empty={rows.length === 0} {...panel}>
      <BarChart label="reports with the same phone number, account or website" nameLabel="Detail" rows={details} bars={[{ key: 'reportCount', label: 'Reports' }]}
        columns={[{ key: 'totalLoss', label: 'Reported loss', format: formatMoney }]} onSelect={onSelect} linkTo={(i) => `/intelligence/${i.id}`} />
    </ChartCard>
  );
}

export function LossPanel({ rows, onSelect, ...panel }) {
  return (
    <ChartCard title="Reported loss by scam type" empty={!has(rows, 'totalLoss')} {...panel}>
      <BarChart label="reported loss by scam type" nameLabel="Scam type" rows={rows} bars={[{ key: 'totalLoss', label: 'Reported loss' }]} format={formatMoney}
        columns={[{ key: 'reportCount', label: 'Reports', format: count }]} onSelect={onSelect} />
    </ChartCard>
  );
}
