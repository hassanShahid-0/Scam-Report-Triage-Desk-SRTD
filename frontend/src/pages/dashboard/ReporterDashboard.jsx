import { Link } from 'react-router-dom';
import { dashboardApi } from '../../api/endpoints';
import BankWarning from '../../components/BankWarning';
import EmptyState from '../../components/EmptyState';
import ErrorState from '../../components/ErrorState';
import PageHeader from '../../components/PageHeader';
import ReportHero from '../../components/ReportHero';
import { PageSkeleton } from '../../components/Skeleton';
import StatusBadge from '../../components/StatusBadge';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../hooks/useAuth';
import { ACTION_STATUS, REPORT_STATUS_GROUPS } from '../../utils/constants';
import { formatDate, formatMoney, plural, timeAgo } from '../../utils/format';

/** "Advisory issued (DONE)" with the name the status has everywhere else. */
const updateText = (text) => text.replace(/\((\w+)\)$/, (all, status) => (ACTION_STATUS[status] ? `(${ACTION_STATUS[status].label.toLowerCase()})` : all));

export default function ReporterDashboard() {
  const { user } = useAuth();
  const { data, error, loading, refetch } = useApi(() => dashboardApi.summary(), []);
  if (loading && !data) return <PageSkeleton hero label="Loading your reports…" />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  const r = data.reports;

  return (
    <>
      <PageHeader title={`Hello, ${user.fullName.split(' ')[0]}`} subtitle={r.total ? 'Here is where your reports stand and what changed recently.' : 'You have not filed a report yet.'}>
        <Link to="/reports/new" className="btn btn-primary">
          <i className="bi bi-plus-lg" aria-hidden="true" />
          Report a scam
        </Link>
      </PageHeader>

      {r.total === 0 ? (
        <div className="panel">
          <EmptyState
            icon="shield-exclamation"
            title="Were you targeted by a scam?"
            action={<Link to="/reports/new" className="btn btn-primary">Report a scam</Link>}
          >
            Reporting takes about five minutes. Have the scammer&apos;s phone number, account number or website ready if you can.
          </EmptyState>
        </div>
      ) : (
        <>
          <ReportHero
            title="Your reports"
            figure={r.open}
            text={`still open of ${plural(r.total, 'report')}, with ${formatMoney(r.totalLoss)} reported lost`}
            segments={[
              { label: 'Waiting for review', count: r.open - r.underInvestigation, to: '/reports?status=SUBMITTED', tone: 'neutral' },
              { label: 'Under investigation', count: r.underInvestigation, to: `/reports?status=${REPORT_STATUS_GROUPS.INVESTIGATION.value}`, tone: 'review' },
              { label: 'Resolved', count: r.resolved, to: '/reports?status=CLOSED', tone: 'done' },
              { label: 'Rejected', count: r.rejected, to: '/reports?status=REJECTED', tone: 'rejected' },
            ]}
          />
          <div className="row g-4 mt-0">
            <div className="col-12 col-lg-7">
              <section className="panel" aria-labelledby="recent-title">
                <div className="panel-head"><h2 id="recent-title">Recent reports</h2><Link to="/reports" className="small">All my reports</Link></div>
                <ul className="list-group list-group-flush stagger">
                  {data.recentReports.map((x) => (
                    <li key={x.id} className="list-group-item d-flex justify-content-between align-items-center gap-3">
                      <div className="min-w-0">
                        <Link to={`/reports/${x.id}`} className="ref-no">{x.referenceNo}</Link>
                        <div>{x.title}</div>
                        <div className="small text-muted-strong">{x.scamType}, submitted {formatDate(x.createdAt)}</div>
                      </div>
                      <StatusBadge status={x.status} />
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <div className="col-12 col-lg-5 d-grid gap-4 align-content-start">
              <BankWarning />
              <section className="panel" aria-labelledby="updates-title">
                <div className="panel-head"><h2 id="updates-title">Latest updates</h2></div>
                {data.latestUpdates.length === 0 ? (
                  <EmptyState title="No updates yet" />
                ) : (
                  <div className="panel-body">
                    <ol className="timeline">
                      {data.latestUpdates.slice(0, 6).map((u, i) => (
                        <li key={i}>
                          <span className="dot"><i className="bi bi-bell" aria-hidden="true" /></span>
                          <div className="t-title">{updateText(u.text)}</div>
                          <div className="t-meta"><Link to={`/reports/${u.reportId}`}>{u.referenceNo}</Link>, <time dateTime={u.at}>{timeAgo(u.at)}</time></div>
                          <p className="t-detail small">{u.title}</p>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </section>
            </div>
          </div>
        </>
      )}
    </>
  );
}
