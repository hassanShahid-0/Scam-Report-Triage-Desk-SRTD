import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { currentLink } from '../utils/navigation';
import Avatar from './Avatar';

/** Title of a page with its icon from the menu; the dashboards need the room for their buttons. avatar: name of the person the page is about; children: the buttons. */
export default function PageHeader({ title, subtitle, back, avatar, children }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const link = !back && !avatar && pathname !== '/dashboard' && currentLink(user?.role, pathname);
  return (
    <header className="page-header">
      <div className="min-w-0">
        {back && (
          <Link to={back.to} className="back-link">
            <i className="bi bi-arrow-left" aria-hidden="true" />
            {back.label}
          </Link>
        )}
        <div className={avatar || link ? `d-flex gap-3 ${avatar ? 'align-items-center' : ''}` : undefined}>
          {avatar && <Avatar name={avatar} size="3.4rem" />}
          {link && <span className="page-icon" aria-hidden="true"><i className={`bi bi-${link.icon}`} /></span>}
          <div className="min-w-0">
            <h1 className="mb-0">{title}</h1>
            {subtitle && <p className="page-sub">{subtitle}</p>}
          </div>
        </div>
      </div>
      {children && <div className="d-flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}
