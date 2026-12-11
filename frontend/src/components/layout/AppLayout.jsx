import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import AppFooter from './AppFooter.jsx';
import AppHeader from './AppHeader.jsx';
import AppSidebar from './AppSidebar.jsx';

export default function AppLayout() {
  const [navOpen, setNavOpen] = useState(false);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <AppHeader navOpen={navOpen} onToggleNav={() => setNavOpen((open) => !open)} />
      <div className="workspace">
        <AppSidebar open={navOpen} onNavigate={() => setNavOpen(false)} />
        {navOpen ? (
          <button
            type="button"
            className="sidebar-backdrop"
            aria-label="Close navigation"
            onClick={() => setNavOpen(false)}
          />
        ) : null}
        <div className="content-column">
          <main id="main" className="page">
            <Outlet />
          </main>
          <AppFooter />
        </div>
      </div>
    </div>
  );
}
