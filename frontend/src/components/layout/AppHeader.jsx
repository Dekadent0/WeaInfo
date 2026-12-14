import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, ChevronDown, CircleHelp, Cloud, Menu, UserRound } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext.jsx';
import { accountProfile } from '../../services/authGate.js';

const PLACEHOLDERS = {
  notifications: 'Notifications are not available in this version.',
  help: 'Help is not available in this version.',
};

export default function AppHeader({ navOpen, onToggleNav }) {
  const [menu, setMenu] = useState(null);
  const headerRef = useRef(null);
  const { session, signOut } = useAuth();
  const profile = accountProfile(session?.user);
  const accountName = profile.name || profile.email || 'Account';

  useEffect(() => {
    if (!menu) return undefined;
    function onPointerDown(event) {
      if (!headerRef.current?.contains(event.target)) setMenu(null);
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') setMenu(null);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menu]);

  function toggleMenu(name) {
    setMenu((current) => (current === name ? null : name));
  }

  return (
    <header className="app-header" ref={headerRef}>
      <div className="header-brand">
        <button
          type="button"
          className="nav-toggle"
          aria-label={navOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={navOpen}
          onClick={onToggleNav}
        >
          <Menu size={18} />
        </button>
        <Link to="/" className="brand">
          <Cloud size={22} aria-hidden="true" />
          <span>WeaInfo</span>
        </Link>
      </div>
      <div className="header-tools">
        <div className="header-menu">
          <button
            type="button"
            aria-label="Notifications"
            aria-expanded={menu === 'notifications'}
            onClick={() => toggleMenu('notifications')}
          >
            <Bell size={18} />
          </button>
          {menu === 'notifications' ? (
            <p className="header-popover" role="status">{PLACEHOLDERS.notifications}</p>
          ) : null}
        </div>
        <div className="header-menu">
          <button
            type="button"
            aria-label="Help"
            aria-expanded={menu === 'help'}
            onClick={() => toggleMenu('help')}
          >
            <CircleHelp size={18} />
          </button>
          {menu === 'help' ? (
            <p className="header-popover" role="status">{PLACEHOLDERS.help}</p>
          ) : null}
        </div>
        <div className="header-menu">
          <button
            type="button"
            className="account-button"
            aria-label="Account"
            aria-expanded={menu === 'account'}
            onClick={() => toggleMenu('account')}
          >
            {profile.picture ? (
              <img className="avatar" src={profile.picture} alt="" />
            ) : (
              <span className="avatar" aria-hidden="true"><UserRound size={16} /></span>
            )}
            <span className="account-label">{accountName}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </button>
          {menu === 'account' ? (
            <div className="header-popover account-popover">
              {profile.name ? <p className="account-name">{profile.name}</p> : null}
              {profile.email ? <p>{profile.email}</p> : null}
              <button type="button" onClick={() => { setMenu(null); signOut(); }}>Log out</button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
