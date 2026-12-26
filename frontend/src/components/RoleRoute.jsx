import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { ROLES } from '../utils/constants';

/**
 * Hides screens a role cannot use. This is only a convenience: the API's RolesGuard
 * and DepartmentScopeGuard are what actually enforce permissions.
 */
export default function RoleRoute({ roles }) {
  const { user } = useAuth();
  if (!roles.includes(user?.role)) {
    return (
      <div className="panel">
        <div className="panel-body text-center py-5">
          <i className="bi bi-shield-lock fs-1 text-muted-strong" aria-hidden="true" />
          <h1 className="h4 mt-2">Your account cannot open this page</h1>
          <p className="text-muted-strong">It is for: {roles.map((r) => ROLES[r].label.toLowerCase()).join(', ')}.</p>
          <Link to="/dashboard" className="btn btn-primary">Go to your dashboard</Link>
        </div>
      </div>
    );
  }
  return <Outlet />;
}
