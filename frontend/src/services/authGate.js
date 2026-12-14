export const INITIAL_AUTH = {
  ready: false,
  session: null,
  access: 'anonymous',
  accessError: '',
};

export function authorizationHeader(token) {
  if (typeof token !== 'string' || token.trim() === '') return {};
  return { Authorization: `Bearer ${token.trim()}` };
}

export function applyAuthEvent(state, event, session) {
  if (event === 'SIGNED_OUT') {
    return { ready: true, session: null, access: 'anonymous', accessError: '' };
  }
  if (
    event === 'INITIAL_SESSION'
    || event === 'SIGNED_IN'
    || event === 'TOKEN_REFRESHED'
    || event === 'USER_UPDATED'
  ) {
    const nextSession = session ?? null;
    let access = 'anonymous';
    if (nextSession) {
      access = state.access === 'allowed' || state.access === 'denied' ? state.access : 'checking';
    }
    return { ready: true, session: nextSession, access, accessError: '' };
  }
  return state;
}

export function nextAuthView({ ready, signedIn, access }) {
  if (!ready) return 'checking';
  if (!signedIn) return 'login';
  if (access === 'denied') return 'denied';
  if (access === 'error') return 'error';
  if (access === 'allowed') return 'app';
  return 'checking-access';
}

export function accountProfile(user) {
  const meta = user?.user_metadata && typeof user.user_metadata === 'object' ? user.user_metadata : {};
  const name = text(meta.full_name) || text(meta.name);
  const email = text(user?.email);
  const picture = httpsUrl(meta.avatar_url) || httpsUrl(meta.picture);
  return { name, email, picture };
}

function text(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

function httpsUrl(value) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}
