import { Link } from 'react-router-dom';
import Drawer from './Drawer';
import ReportSummary from './ReportSummary';

/** What a report says, next to the list. report: { id, referenceNo } or null. */
export default function ReportQuickView({ report, onClose }) {
  return (
    <Drawer show={!!report} title={report?.referenceNo} onClose={onClose}
      footer={report && <><Link to={`/reports/${report.id}`} className="btn btn-primary">Open the report<i className="bi bi-arrow-right" aria-hidden="true" /></Link><button type="button" className="btn btn-outline-secondary" onClick={onClose}>Close</button></>}>
      {report && <ReportSummary id={report.id} link={false} />}
    </Drawer>
  );
}
