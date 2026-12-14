import { Navigate, Outlet } from 'react-router-dom';
import AccessDeniedPage from '../pages/AccessDeniedPage.jsx';
import { useAuth } from './AuthContext.jsx';
import { nextAuthView } from '../services/authGate.js';

export default function RequireSession() {
  const auth = useAuth();
  const view = nextAuthView({
    ready: auth.ready,
    signedIn: Boolean(auth.session),
    access: auth.access,
  });

  if (view === 'login') return <Navigate to="/login" replace />;
  if (view === 'checking' || view === 'checking-access') {
    return (
      <main className="gate-page">
        <p>Checking session…</p>
      </main>
    );
  }
  if (view === 'denied') {
    return <AccessDeniedPage user={auth.session?.user} onLogout={auth.signOut} />;
  }
  if (view === 'error') {
    return (
      <main className="gate-page">
        <section className="surface-card login-card">
          <h1>Could not check access</h1>
          <p>{auth.accessError || 'The backend did not confirm this account.'}</p>
          <div className="dialog-actions">
            <button type="button" className="button-primary" onClick={auth.retryAccess}>Try again</button>
            <button type="button" onClick={auth.signOut}>Log out</button>
          </div>
        </section>
      </main>
    );
  }
  return <Outlet />;
}
