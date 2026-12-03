import { createClient, SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_PROJECT_ID = 'gkmhmuaoztrnqgjjtzsj';
export const SUPABASE_URL =
  (typeof import.meta !== 'undefined' && (import.meta as any)?.env?.VITE_SUPABASE_URL) ||
  `https://${SUPABASE_PROJECT_ID}.supabase.co`;

export const SUPABASE_ANON_KEY =
  (typeof import.meta !== 'undefined' &&
    ((import.meta as any)?.env?.VITE_SUPABASE_ANON_KEY || (import.meta as any)?.env?.VITE_SUPABASE_PUBLISHABLE_KEY)) ||
  'sb_publishable_ghn7athjgJURilrcYWZ9Gg_HtlghzKx';

// Initialized Supabase client instance
export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'implicit',
  },
  global: {
    headers: {
      'x-application-name': 'web2app-studio',
    },
  },
});

export const SUPABASE_CONFIG = {
  projectId: SUPABASE_PROJECT_ID,
  url: SUPABASE_URL,
  key: SUPABASE_ANON_KEY,
};

// Health and connectivity check helper
export async function testSupabaseConnection(): Promise<{
  connected: boolean;
  status: string;
  projectId: string;
  url: string;
  tablesAvailable?: string[];
  error?: string;
}> {
  try {
    const startTime = Date.now();
    const { data, error } = await supabase.from('projects').select('id').limit(1);
    const latency = Date.now() - startTime;

    if (error) {
      // If code is PGRST205, the database is reachable and authenticated, but the specific table is not yet created
      if (error.code === 'PGRST205' || error.message?.includes('schema cache') || error.message?.includes('Could not find the table')) {
        return {
          connected: true,
          status: 'reachable_schema_pending',
          projectId: SUPABASE_PROJECT_ID,
          url: SUPABASE_URL,
          error: `Connected to Supabase project ${SUPABASE_PROJECT_ID}. Table 'projects' not yet migrated in Supabase SQL editor.`,
        };
      }
      return {
        connected: false,
        status: 'error',
        projectId: SUPABASE_PROJECT_ID,
        url: SUPABASE_URL,
        error: error.message,
      };
    }

    return {
      connected: true,
      status: 'active',
      projectId: SUPABASE_PROJECT_ID,
      url: SUPABASE_URL,
      tablesAvailable: ['projects'],
    };
  } catch (err: any) {
    return {
      connected: false,
      status: 'unreachable',
      projectId: SUPABASE_PROJECT_ID,
      url: SUPABASE_URL,
      error: err?.message || 'Connection failed',
    };
  }
}
