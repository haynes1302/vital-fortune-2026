import { supabase } from '../supabase';

/**
 * Executes a fetch request with the verified Supabase Auth session token attached
 * as 'Authorization: Bearer <token>'.
 * Automatically removes deprecated insecure headers like 'x-user-role'.
 */
export async function adminFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;

  const headers = new Headers(init.headers || {});
  
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  
  // Guarantee legacy insecure headers are completely omitted
  headers.delete('x-user-role');
  headers.delete('x-user-email');

  return fetch(input, {
    ...init,
    headers,
  });
}
