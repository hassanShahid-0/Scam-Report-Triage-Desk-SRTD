import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export default function NotFoundPage() {
  const { isAuthenticated } = useAuth();
  return (
    <main id="main" className="not-found">
      <p className="big" aria-hidden="true">404</p>
      <h1 className="h3">This page does not exist</h1>
      <p className="text-muted-strong">Check the address, or go back to where you started.</p>
      <Link to={isAuthenticated ? '/dashboard' : '/login'} className="btn btn-primary">
        <i className="bi bi-arrow-left" aria-hidden="true" />
        {isAuthenticated ? 'Go to your dashboard' : 'Go to log in'}
      </Link>
    </main>
  );
}
