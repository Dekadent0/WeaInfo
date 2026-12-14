import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accountProfile,
  applyAuthEvent,
  authorizationHeader,
  INITIAL_AUTH,
  nextAuthView,
} from './authGate.js';

const session = { access_token: 'access-token', user: { id: 'user-1' } };

test('builds a bearer header only for a usable access token', () => {
  assert.deepEqual(authorizationHeader(''), {});
  assert.deepEqual(authorizationHeader('   '), {});
  assert.deepEqual(authorizationHeader(null), {});
  assert.deepEqual(authorizationHeader('access-token'), {
    Authorization: 'Bearer access-token',
  });
});

test('hides protected pages until session initialization finishes', () => {
  assert.equal(nextAuthView({ ready: false, signedIn: true, access: 'allowed' }), 'checking');
  assert.equal(nextAuthView({ ready: true, signedIn: false, access: 'anonymous' }), 'login');
  const restored = applyAuthEvent(INITIAL_AUTH, 'INITIAL_SESSION', session);
  assert.equal(restored.ready, true);
  assert.equal(restored.access, 'checking');
  assert.equal(nextAuthView({
    ready: restored.ready,
    signedIn: Boolean(restored.session),
    access: restored.access,
  }), 'checking-access');
  assert.equal(nextAuthView({ ready: true, signedIn: true, access: 'allowed' }), 'app');
  assert.equal(nextAuthView({ ready: true, signedIn: true, access: 'denied' }), 'denied');
});

test('logout clears the session and returns to login', () => {
  const signedIn = applyAuthEvent(
    { ...INITIAL_AUTH, ready: true, session, access: 'allowed' },
    'TOKEN_REFRESHED',
    session,
  );
  assert.equal(signedIn.access, 'allowed');
  const signedOut = applyAuthEvent(signedIn, 'SIGNED_OUT', null);
  assert.equal(signedOut.session, null);
  assert.equal(signedOut.access, 'anonymous');
  assert.equal(nextAuthView({
    ready: signedOut.ready,
    signedIn: Boolean(signedOut.session),
    access: signedOut.access,
  }), 'login');
});

test('reads the Google profile without accepting an unsafe picture URL', () => {
  const profile = accountProfile({
    email: 'owner@example.com',
    user_metadata: {
      full_name: 'Ada Owner',
      avatar_url: 'https://example.com/avatar.png',
      picture: 'javascript:alert(1)',
    },
  });
  assert.deepEqual(profile, {
    name: 'Ada Owner',
    email: 'owner@example.com',
    picture: 'https://example.com/avatar.png',
  });
  assert.equal(accountProfile({ user_metadata: { picture: 'http://example.com/a.png' } }).picture, '');
});
