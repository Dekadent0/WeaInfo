import { accountProfile } from '../services/authGate.js';

export default function AccessDeniedPage({ user, onLogout }) {
  const profile = accountProfile(user);
  return (
    <main className="gate-page">
      <section className="surface-card login-card">
        <h1>Access denied</h1>
        <p>This Google account is signed in, but it is not allowed to open WeaInfo.</p>
        {profile.name ? <p>{profile.name}</p> : null}
        {profile.email ? <p>{profile.email}</p> : null}
        {user?.id ? <p className="user-id">User id: {user.id}</p> : null}
        <p className="filter-note">
          The installation owner is chosen with AUTHORIZED_USER_ID on the backend.
        </p>
        <button type="button" className="button-primary" onClick={onLogout}>Log out</button>
      </section>
    </main>
  );
}
