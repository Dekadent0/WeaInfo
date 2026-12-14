import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { Cloud } from 'lucide-react';
import { useAuth } from '../auth/AuthContext.jsx';

export default function LoginPage() {
  const {
    ready,
    session,
    configured,
    signingIn,
    accessError,
    signInWithGoogle,
  } = useAuth();

  useEffect(() => {
    document.title = 'Sign in · WeaInfo';
  }, []);

  if (!ready) {
    return (
      <main className="gate-page">
        <p>Checking session…</p>
      </main>
    );
  }
  if (session) return <Navigate to="/" replace />;

  return (
    <main className="gate-page">
      <section className="surface-card login-card">
        <p className="brand login-brand">
          <Cloud size={22} aria-hidden="true" />
          <span>WeaInfo</span>
        </p>
        <h1>Environmental monitoring</h1>
        <p>Sign in to view readings from the local sensor network.</p>
        {!configured ? (
          <p className="banner banner-error">
            Add the Supabase URL and publishable key to the frontend environment before signing in.
          </p>
        ) : null}
        {accessError ? <p className="banner banner-error">{accessError}</p> : null}
        <button
          type="button"
          className="button-primary"
          onClick={signInWithGoogle}
          disabled={!configured || signingIn}
        >
          {signingIn ? 'Continuing…' : 'Continue with Google'}
        </button>
      </section>
    </main>
  );
}
