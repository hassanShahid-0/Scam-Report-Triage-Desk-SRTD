import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { BOTTOM_NAVIGATION, isCurrent } from '../utils/navigation';

/** Phones: the most used pages within reach of the thumb. */
export default function BottomNav() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  return (
    <nav className="bottom-nav" aria-label="Quick access">
      {BOTTOM_NAVIGATION[user.role].map((link) => {
        const active = isCurrent(link, pathname);
        return (
          <Link key={link.to} to={link.to} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>
            <i className={`bi bi-${link.icon}`} aria-hidden="true" />
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
