import { Suspense, useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import BottomNav from './BottomNav';
import CommandPalette from './CommandPalette';
import Navbar from './Navbar';
import PageBoundary from './PageBoundary';
import Sidebar from './Sidebar';
import { PageSkeleton } from './Skeleton';

const RAIL_KEY = 'srtd.sidebar';

/** Shared shell of every logged-in page: sidebar, top bar, page, search window (Ctrl+K) and the bar of phones. */
export default function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [rail, setRail] = useState(() => localStorage.getItem(RAIL_KEY) === 'rail');
  const { pathname } = useLocation();
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const closeSearch = useCallback(() => setSearching(false), []);

  // A new page: the menu is closed and the page starts at its top.
  useEffect(() => {
    closeMenu();
    window.scrollTo(0, 0);
  }, [pathname, closeMenu]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearching((open) => !open);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const toggleRail = () => {
    localStorage.setItem(RAIL_KEY, rail ? 'full' : 'rail');
    setRail(!rail);
  };

  return (
    <div className={`app-shell ${rail ? 'is-rail' : ''}`}>
      <a href="#main" className="skip-link" inert={menuOpen}>Skip to main content</a>
      <Sidebar open={menuOpen} onClose={closeMenu} rail={rail} onToggleRail={toggleRail} />
      {menuOpen && <div className="side-backdrop d-xl-none" onClick={closeMenu} />}
      {/* While the menu covers the page, keyboard and screen reader stay in the menu. */}
      <div className="app-main" inert={menuOpen}>
        <Navbar menuOpen={menuOpen} onMenu={() => setMenuOpen(true)} onSearch={() => setSearching(true)} />
        <main id="main" className="app-page" tabIndex={-1}>
          {/* The key starts the entrance of a page again when the address changes. */}
          <div key={pathname} className="page-enter">
            <PageBoundary><Suspense fallback={<PageSkeleton />}><Outlet /></Suspense></PageBoundary>
          </div>
        </main>
        <footer className="app-footer">
          <span>Scam-Report Triage Desk, CS-301L academic project.</span>
          <span>Simulation only: no bank, police or telecom system is contacted. Demo data is synthetic.</span>
        </footer>
        <BottomNav />
      </div>
      {searching && <CommandPalette onClose={closeSearch} />}
    </div>
  );
}
