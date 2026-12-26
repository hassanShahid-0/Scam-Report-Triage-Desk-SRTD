import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { reportsApi } from '../api/endpoints';
import { useApi } from '../hooks/useApi';
import { useDepartments } from '../hooks/useDepartments';
import { ASSIGNMENT_TYPES } from '../utils/constants';
import { formatDateTime } from '../utils/format';
import RoutingDialog from './RoutingDialog';

/**
 * Who works on this report, now and before. Heads of the department and admins can choose an
 * officer, hand the report to another department, or (heads) leave the decision to an admin.
 */
export default function AssignmentPanel({ report, onChanged }) {
  const navigate = useNavigate();
  const visibleDepartments = useDepartments();
  const [dialog, setDialog] = useState(null); // null | 'assign' | 'move' | 'escalate'
  const officer = report.assignedOfficer;
  const history = useApi(() => reportsApi.assignments(report.id), [report.id, report.assignedAt, report.department.id]);

  const done = ({ department }) => {
    setDialog(null);
    // A head may have no access to the new department, so the report can disappear for them.
    if (department && !visibleDepartments.some((d) => d.id === department.id)) return navigate('/reports');
    onChanged();
  };

  return (
    <section className="panel mb-4" aria-labelledby="assignment-title">
      <div className="panel-head"><h2 id="assignment-title">Assignment</h2></div>
      <div className="panel-body">
        {report.escalation && (
          <div className="alert alert-warning py-2 small" role="status">
            <strong>Waiting for an admin</strong> since {formatDateTime(report.escalation.at)}: {report.escalation.reason}
          </div>
        )}
        <dl className="facts">
          <dt>Department</dt><dd>{report.department.name}</dd>
          <dt>Officer</dt>
          <dd>
            {officer ? (
              <>{officer.fullName} <span className="small text-muted-strong">since {formatDateTime(report.assignedAt)}</span></>
            ) : ['SUBMITTED', 'UNDER_REVIEW'].includes(report.status) ? 'Nobody yet' : 'Nobody'}
          </dd>
        </dl>
        {(report.canAssign || report.canMove || report.canEscalate) && (
          <div className="d-flex flex-wrap gap-2 mt-3">
            {report.canAssign && (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setDialog('assign')}>
                <i className="bi bi-person-check" aria-hidden="true" />{officer ? 'Reassign' : 'Assign an officer'}
              </button>
            )}
            {report.canMove && (
              <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setDialog('move')}>
                <i className="bi bi-building" aria-hidden="true" />Move to another department
              </button>
            )}
            {report.canEscalate && (
              <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setDialog('escalate')}>
                <i className="bi bi-arrow-up-circle" aria-hidden="true" />Escalate to admin
              </button>
            )}
          </div>
        )}
        {history.data?.length > 0 && (
          <details className="small mt-3">
            <summary className="text-muted-strong">Assignment history ({history.data.length})</summary>
            <ul className="list-unstyled mb-0 mt-2">
              {history.data.map((a) => (
                <li key={a.id} className="border-top py-2">
                  <div>{ASSIGNMENT_TYPES[a.assignmentType]} to <strong>{a.assignedOfficer.fullName}</strong>{a.assignedBy && <> by {a.assignedBy.fullName}</>}, {a.department.name}</div>
                  <div className="text-muted-strong">{formatDateTime(a.assignedAt)} – {a.endedAt ? formatDateTime(a.endedAt) : 'now'}</div>
                  {a.assignmentReason && <div>{a.assignmentReason}</div>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <RoutingDialog kind={dialog} report={report} onClose={() => setDialog(null)} onDone={done} />
    </section>
  );
}
