import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { ROLES } from '../utils/constants';
import Avatar from './Avatar';
import ThemeMenu from './ThemeMenu';

/** Role and what the user works on: the names of the departments, for admins all of them. */
function scopeOf(user) {
  const role = ROLES[user.role].label;
  if (user.role === 'REPORTER') return role;
  if (user.role === 'ADMIN') return `${role}, all departments`;
  return `${role}, ${user.departments.filter((d) => !d.isOther).map((d) => d.name).join(', ') || 'no department yet'}`;
}

/** Top bar: menu button on small screens, search window, theme and the account. */
export default function Navbar({ menuOpen, onMenu, onSearch }) {
  const { user } = useAuth();
  const mac = /mac/i.test(navigator.platform);
  return (
    <header className="topbar">
      <button type="button" className="icon-btn d-xl-none" aria-controls="sidebar" aria-expanded={menuOpen} aria-label="Open navigation" onClick={onMenu}>
        <i className="bi bi-list" aria-hidden="true" />
      </button>
      <Link className="topbar-brand d-xl-none" to="/dashboard" aria-label="SRTD dashboard">
        <img src="/favicon.svg" width="28" height="28" alt="" />
        <span className="d-none d-sm-inline">SRTD</span>
      </Link>
      <button type="button" className="topbar-search d-none d-md-flex" onClick={onSearch} aria-keyshortcuts="Control+K">
        <i className="bi bi-search" aria-hidden="true" />
        <span className="text-truncate">{user.role === 'REPORTER' ? 'Search my reports and pages' : 'Search reports, cases, scammer details'}</span>
        <kbd aria-hidden="true">{mac ? '⌘ K' : 'Ctrl K'}</kbd>
      </button>
      <div className="d-flex align-items-center gap-1 ms-auto min-w-0">
        <button type="button" className="icon-btn d-md-none" aria-label="Search" onClick={onSearch}><i className="bi bi-search" aria-hidden="true" /></button>
        <ThemeMenu />
        <NavLink to="/profile" className="user-chip" aria-label={`Profile of ${user.fullName}`}>
          <Avatar name={user.fullName} />
          <span className="min-w-0 d-none d-sm-block">
            <strong className="text-truncate">{user.fullName}</strong>
            <small className="text-truncate">{scopeOf(user)}</small>
          </span>
        </NavLink>
      </div>
    </header>
  );
}
