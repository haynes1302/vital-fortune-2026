import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing explicit Supabase configuration. No production fallback is permitted.');
}
if (import.meta.env.VITE_STAGING_INTEGRATION === '1' &&
    supabaseUrl !== 'https://fjtkaiarenvcbbmslrof.supabase.co') {
  throw new Error('Staging integration refuses non-staging Supabase URL.');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    flowType: 'implicit',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
