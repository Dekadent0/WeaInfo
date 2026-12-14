import { createClient } from '@supabase/supabase-js';

export function classifyAuthError(error) {
  if (!error) return 'unauthorized';
  const status = Number(error.status ?? error.statusCode);
  if (Number.isFinite(status) && status >= 500) return 'unavailable';
  if (error.name === 'AuthRetryableFetchError') return 'unavailable';
  const message = String(error.message || '');
  if (/fetch failed|network|ECONNREFUSED|ENOTFOUND|ETIMEDOUT/i.test(message)) {
    return 'unavailable';
  }
  return 'unauthorized';
}

function authFailure(kind) {
  const unavailable = kind === 'unavailable';
  const error = new Error(unavailable ? 'Authentication service unavailable' : 'Unauthorized');
  error.code = unavailable ? 'auth_unavailable' : 'unauthorized';
  return error;
}

export function createAuthClient({ url, publishableKey }) {
  return createClient(url, publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function createSupabaseGetUser(supabase) {
  return async function getUser(token) {
    let result;
    try {
      result = await supabase.auth.getUser(token);
    } catch (error) {
      throw authFailure(classifyAuthError(error));
    }
    if (result?.error) throw authFailure(classifyAuthError(result.error));
    const id = result?.data?.user?.id;
    if (typeof id !== 'string' || id === '') return null;
    return { id };
  };
}
