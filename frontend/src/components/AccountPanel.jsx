import { Link } from 'react-router-dom';
import { formatDate } from '../utils/format';
import { ActiveBadge } from './Badges';
import DepartmentNames from './DepartmentNames';

/** Email, status and departments of an officer or head. */
export default function AccountPanel({ person }) {
  return (
    <section className="panel" aria-labelledby="account-title">
      <div className="panel-head">
        <h2 id="account-title">Account</h2>
        <Link to={`/audit-log?actorId=${person.id}`} className="small">What they did</Link>
      </div>
      <div className="panel-body">
        <dl className="facts">
          <dt>Email</dt><dd className="text-break">{person.email}</dd>
          <dt>Account</dt><dd><ActiveBadge active={person.isActive} /></dd>
          <dt>Created</dt><dd>{formatDate(person.createdAt)}</dd>
          <dt>Departments</dt><dd><DepartmentNames departments={person.departments} /></dd>
        </dl>
        {!person.canEditAccount && (
          <p className="footnote mt-3 mb-0">This person also works in a department you do not head. You decide about your own departments; only an admin can change the account.</p>
        )}
      </div>
    </section>
  );
}
