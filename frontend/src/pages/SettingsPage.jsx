import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { accountProfile } from '../services/authGate.js';

export default function SettingsPage() {
  const { session } = useAuth();
  const profile = accountProfile(session?.user);

  useEffect(() => {
    document.title = 'Settings · WeaInfo';
  }, []);

  return (
    <>
      <header className="page-heading">
        <h1>Settings</h1>
        <p>Account details for this WeaInfo installation.</p>
      </header>
      <section className="surface-card info-card">
        <h2>Account</h2>
        {profile.name ? <p>{profile.name}</p> : null}
        {profile.email ? <p>{profile.email}</p> : null}
        {!profile.name && !profile.email ? <p>Signed in.</p> : null}
      </section>
      <section className="surface-card info-card">
        <h2>Node configuration</h2>
        <p>
          Sampling interval and sampling mode are configured on each node page.
          Node names, enable state and registration are managed on the Nodes page.
        </p>
        <p><Link to="/nodes">Open Nodes</Link></p>
      </section>
    </>
  );
}
