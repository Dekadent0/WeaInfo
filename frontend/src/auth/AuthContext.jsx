import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { applyAuthEvent, INITIAL_AUTH } from '../services/authGate.js';
import { getAccess, setAccessTokenProvider, setAuthFailureHandler } from '../services/api.js';
import { createBrowserSupabase } from '../services/supabaseClient.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [supabase] = useState(() => createBrowserSupabase());
  const [state, setState] = useState(INITIAL_AUTH);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setState({ ready: true, session: null, access: 'anonymous', accessError: '' });
      return undefined;
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setState((current) => applyAuthEvent(current, event, session));
    });
    return () => subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    setAccessTokenProvider(async () => {
      if (!supabase) return null;
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token ?? null;
    });
    return () => setAccessTokenProvider(null);
  }, [supabase]);

  useEffect(() => {
    setAuthFailureHandler((status) => {
      if (status === 403) {
        setState((current) => ({ ...current, ready: true, access: 'denied', accessError: '' }));
        return;
      }
      if (status === 401) {
        setState({ ready: true, session: null, access: 'anonymous', accessError: '' });
        supabase?.auth.signOut().catch(() => {});
      }
    });
    return () => setAuthFailureHandler(null);
  }, [supabase]);

  useEffect(() => {
    if (!state.ready || !state.session || state.access !== 'checking') return undefined;
    const controller = new AbortController();
    let cancelled = false;
    getAccess({ signal: controller.signal })
      .then(() => {
        if (!cancelled) {
          setState((current) => (
            current.session ? { ...current, access: 'allowed', accessError: '' } : current
          ));
        }
      })
      .catch((err) => {
        if (cancelled || err.name === 'AbortError') return;
        if (err.status === 401) {
          setState({ ready: true, session: null, access: 'anonymous', accessError: '' });
          supabase?.auth.signOut().catch(() => {});
          return;
        }
        if (err.status === 403) {
          setState((current) => ({ ...current, access: 'denied', accessError: '' }));
          return;
        }
        setState((current) => ({
          ...current,
          access: 'error',
          accessError: err.message || 'Could not check access.',
        }));
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [state.ready, state.session, state.access, supabase]);

  async function signInWithGoogle() {
    if (!supabase) {
      setState((current) => ({
        ...current,
        accessError: 'Add the Supabase URL and publishable key before signing in.',
      }));
      return;
    }
    setSigningIn(true);
    setState((current) => ({ ...current, accessError: '' }));
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setSigningIn(false);
      setState((current) => ({ ...current, accessError: 'Google sign-in could not start.' }));
    }
  }

  async function signOut() {
    setState({ ready: true, session: null, access: 'anonymous', accessError: '' });
    if (!supabase) return;
    try {
      await supabase.auth.signOut();
    } catch {
      // The local session is already cleared.
    }
  }

  function retryAccess() {
    setState((current) => (
      current.session ? { ...current, access: 'checking', accessError: '' } : current
    ));
  }

  const value = useMemo(() => ({
    ...state,
    signingIn,
    configured: Boolean(supabase),
    signInWithGoogle,
    signOut,
    retryAccess,
  }), [state, signingIn, supabase]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider.');
  return value;
}
