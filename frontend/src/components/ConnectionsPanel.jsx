import { useMemo, useState } from 'react';
import { formatDate } from '../utils/format';
import LinkGraph from './LinkGraph';
import RelatedReportModal from './RelatedReportModal';

const MAX = 6; // the list of similar reports has all of them

/** Picture of the similar reports: which detail connects them. `matches`: answer of GET /reports/:id/matches */
export default function ConnectionsPanel({ report, matches }) {
  const [viewed, setViewed] = useState(null);
  const { details, reports } = useMemo(() => {
    const shown = matches.filter((m) => m.sharedIndicators.length > 0).slice(0, MAX);
    const found = new Map(shown.flatMap((m) => m.sharedIndicators.map((s) => [s.id, { id: s.id, type: s.type, value: s.value ?? s.maskedValue }])));
    return {
      details: [...found.values()],
      reports: shown.map((m) => ({
        key: m.report.referenceNo,
        title: m.report.referenceNo,
        // Of a report in another department only the number and the department are known.
        note: m.restricted ? m.report.department?.name : `${m.report.title}, ${formatDate(m.report.createdAt)}`,
        to: m.canOpen ? `/reports/${m.report.id}` : undefined,
        onOpen: m.canOpen || m.restricted ? undefined : () => setViewed(m.report),
        details: m.sharedIndicators.map((s) => s.id),
      })),
    };
  }, [matches]);
  if (reports.length === 0) return null;

  return (
    <section className="panel mb-4" aria-labelledby="connections-title">
      <div className="panel-head">
        <h2 id="connections-title">How it is connected</h2>
        {matches.length > reports.length && <span className="small text-muted-strong">The {reports.length} most similar of {matches.length}</span>}
      </div>
      <div className="panel-body">
        <LinkGraph details={details} reports={reports} self={{ title: report.referenceNo, note: report.title }} label="Details this report shares with other reports" />
        <p className="footnote mt-3 mb-0">Point at a box to see only its connections. Choose a report to open it.</p>
      </div>
      <RelatedReportModal report={report} related={viewed} onClose={() => setViewed(null)} />
    </section>
  );
}
