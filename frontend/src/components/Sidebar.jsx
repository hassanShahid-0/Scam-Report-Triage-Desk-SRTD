import { useEffect, useLayoutEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { isCurrent, NAVIGATION, PROFILE } from '../utils/navigation';

function SidebarLink({ link, rail }) {
  const active = isCurrent(link, useLocation().pathname);
  return (
    <li>
      <Link className={`side-link ${active ? 'active' : ''}`} to={link.to} aria-current={active ? 'page' : undefined} title={rail ? link.label : undefined}>
        <i className={`bi bi-${link.icon}`} aria-hidden="true" />
        <span className="label">{link.label}</span>
      </Link>
    </li>
  );
}

/**
 * Navigation of the user's role. Always visible on wide screens, on request only as icons (`rail`);
 * below 1200px it slides in (`open`) and Escape closes it.
 */
export default function Sidebar({ open, onClose, rail, onToggleRail }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const closeRef = useRef(null);
  const navRef = useRef(null);

  // The marker glides to the link of the open page; pages without a link have none.
  useLayoutEffect(() => {
    const nav = navRef.current;
    const place = () => {
      const link = nav.querySelector('.side-link.active');
      const top = link ? link.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop : 0;
      if (link) nav.style.setProperty('--marker-y', `${top}px`);
      nav.style.setProperty('--marker-h', `${link?.offsetHeight ?? 0}px`);
    };
    place();
    document.fonts?.ready.then(place);
  }, [pathname, rail, user?.role]);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [open, onClose]);

  const onLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <aside id="sidebar" className={`sidebar ${open ? 'is-open' : ''}`}>
      <div className="side-head">
        <Link className="side-brand" to="/dashboard" title={rail ? 'Dashboard' : undefined}>
          <img src="/favicon.svg" width="34" height="34" alt="" />
          <span>SRTD<small>Scam-Report Triage Desk</small></span>
        </Link>
        <button type="button" ref={closeRef} className="btn-close d-xl-none" aria-label="Close navigation" onClick={onClose} />
      </div>
      <nav ref={navRef} className="side-nav" aria-label="Main">
        <span className="side-marker" aria-hidden="true" />
        {(NAVIGATION[user?.role] ?? []).map(({ title, links }) => (
          <div key={title ?? 'start'} className="side-group">
            {title && <p className="side-title">{title}</p>}
            <ul className="list-unstyled mb-0" aria-label={title ?? 'Start'}>
              {links.map((link) => <SidebarLink key={link.to} link={link} rail={rail} />)}
            </ul>
          </div>
        ))}
      </nav>
      <ul className="side-foot list-unstyled mb-0" aria-label="Account">
        <SidebarLink link={PROFILE} rail={rail} />
        <li>
          <button type="button" className="side-link" onClick={onLogout} title={rail ? 'Log out' : undefined}>
            <i className="bi bi-box-arrow-right" aria-hidden="true" />
            <span className="label">Log out</span>
          </button>
        </li>
        <li className="d-none d-xl-block">
          <button type="button" className="side-link" onClick={onToggleRail} aria-expanded={!rail} title={rail ? 'Expand menu' : undefined}>
            <i className={`bi bi-layout-sidebar-inset${rail ? '' : '-reverse'}`} aria-hidden="true" />
            <span className="label">{rail ? 'Expand menu' : 'Collapse menu'}</span>
          </button>
        </li>
      </ul>
    </aside>
  );
}
