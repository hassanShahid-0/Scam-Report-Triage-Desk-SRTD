import { Link } from 'react-router-dom';
import { dashboardApi, indicatorsApi } from '../../api/endpoints';
import { LossPanel } from '../../components/AnalyticsPanels';
import { RiskBadge } from '../../components/Badges';
import ChartCard from '../../components/ChartCard';
import { WeeklyTrendChart } from '../../components/Charts';
import EmptyState from '../../components/EmptyState';
import ErrorState from '../../components/ErrorState';
import IndicatorTag from '../../components/IndicatorTag';
import ScoreRing from '../../components/ScoreRing';
import Spinner from '../../components/Spinner';
import { useApi } from '../../hooks/useApi';
import { REPEATED_MIN_REPORTS, REPORT_LISTS } from '../../utils/constants';
import { formatDateTime, formatMoney, timeAgo } from '../../utils/format';

/** Short list of reports with their match score. `when` returns the text about the time; `columns`: two next to each other. */
export function ReportListPanel({ id, title, reports, all, when, empty, columns = false }) {
  return (
    <section className="panel h-100" aria-labelledby={id}>
      <div className="panel-head">
        <h2 id={id}>{title}</h2>
        <Link to={all} className="small">See all</Link>
      </div>
      {reports.length === 0 ? (
        empty
      ) : (
        <ul className={`report-list stagger ${columns ? 'in-columns' : ''}`}>
          {reports.map((r) => (
            <li key={r.id}>
              <Link to={`/reports/${r.id}`}>
                <ScoreRing score={r.matchScore} size="3.1rem" />
                <span className="min-w-0">
                  <strong className="text-truncate">{r.title}</strong>
                  <small>{r.referenceNo}, {when(r)}</small>
                  <small>{r.scamType}, {formatMoney(r.amountLost)} lost</small>
                </span>
                <i className="bi bi-chevron-right" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** New reports that share something with earlier ones. The number is the match score. */
export function FlaggedPanel({ reports }) {
  return (
    <ReportListPanel id="flagged-title" title="Flagged, waiting for a decision" reports={reports} all={REPORT_LISTS.flaggedWaiting}
      when={(r) => `submitted ${timeAgo(r.createdAt)}`}
      empty={<EmptyState icon="check2-circle" title="Nothing flagged right now">New reports that match earlier ones will appear here.</EmptyState>} />
  );
}

/** Phone numbers, accounts and websites that come back again and again. */
export function RepeatedDetailsPanel() {
  const { data, error, loading, refetch } = useApi(() => indicatorsApi.repeated({ limit: 8 }), []);
  return (
    <section className="panel" aria-labelledby="repeat-title">
      <div className="panel-head">
        <h2 id="repeat-title">Repeated scammer details</h2>
        <Link to={`/intelligence?minReports=${REPEATED_MIN_REPORTS}`} className="small">All in {REPEATED_MIN_REPORTS} or more reports</Link>
      </div>
      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : data.data.length === 0 ? (
        <EmptyState icon="diagram-3" title="No repeated details yet" />
      ) : (
        <div className="table-responsive">
          <table className="table align-middle mb-0">
            <caption className="visually-hidden">Details that appear in {REPEATED_MIN_REPORTS} or more reports</caption>
            <thead><tr><th scope="col">Detail</th><th scope="col" className="text-end">Reports</th><th scope="col" className="text-end d-none d-md-table-cell">Victims</th><th scope="col" className="text-end d-none d-md-table-cell">Reported loss</th><th scope="col" className="d-none d-md-table-cell">Last report</th><th scope="col">Risk</th></tr></thead>
            <tbody>
              {data.data.map((i) => (
                <tr key={i.id}>
                  <td className="repeated-detail"><Link to={`/intelligence/${i.id}`} className="text-decoration-none"><IndicatorTag indicator={i} /></Link></td>
                  <td className="text-end fw-bold">{i.reportCount}</td>
                  <td className="text-end d-none d-md-table-cell">{i.reporterCount}</td>
                  <td className="text-end amount d-none d-md-table-cell">{formatMoney(i.totalLoss)}</td>
                  <td className="small text-nowrap d-none d-md-table-cell">{timeAgo(i.lastReportedAt)}</td>
                  <td><RiskBadge level={i.riskLevel} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Two grid columns with the charts of the user's departments. */
export function TrendCharts() {
  const { data, error, refetch } = useApi(() => dashboardApi.hotspots({ minReports: REPEATED_MIN_REPORTS, weeks: 8 }), []);
  if (!data) return <div className="col-12"><div className="panel">{error ? <ErrorState error={error} onRetry={refetch} /> : <Spinner />}</div></div>;
  const losses = data.lossByScamType.filter((t) => t.reportCount > 0).map((t) => ({ ...t, id: t.scamType, name: t.scamType }));
  return (
    <>
      <ChartCard title="Reports per week, by scam type" hint="Last 8 weeks" empty={data.weeklyTrend.series.length === 0}>
        <WeeklyTrendChart trend={data.weeklyTrend} />
      </ChartCard>
      <LossPanel rows={losses} />
    </>
  );
}

export function ActivityPanel({ entries }) {
  return (
    <section className="panel h-100" aria-labelledby="activity-title">
      <div className="panel-head"><h2 id="activity-title">Recent activity</h2><Link to="/audit-log" className="small">All audit logs</Link></div>
      {entries.length === 0 ? (
        <EmptyState icon="journal-text" title="Nothing has happened yet" />
      ) : (
        <div className="panel-body">
          <ol className="timeline">
            {entries.map((a) => (
              <li key={a.id}>
                <span className="dot"><i className="bi bi-activity" aria-hidden="true" /></span>
                <div>{a.summary}</div>
                <time className="t-meta" dateTime={a.createdAt} title={formatDateTime(a.createdAt)}>{timeAgo(a.createdAt)}</time>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
