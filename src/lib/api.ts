import {
  UserProfile,
  AppProject,
  BuildJob,
  NotificationItem,
  UrlValidationResult,
  Platform,
  BuildFormat,
  AdminStats,
  ReportItem,
  AppAppeal,
  AuditLog,
  SecurityEvent,
  PlatformSettings,
  Announcement,
  WebsiteContent,
  SystemServiceHealth,
  UserWarning,
  InternalAdminNote,
} from '../types';
import { supabase, SUPABASE_PROJECT_ID, SUPABASE_URL, SUPABASE_CONFIG, testSupabaseConnection } from './supabase';

const API_BASE = (
  typeof import.meta !== 'undefined' && (import.meta as any)?.env?.VITE_API_BASE_URL
    ? String((import.meta as any).env.VITE_API_BASE_URL)
    : ''
).replace(/\/$/, '');

function apiUrl(path: string): string {
  if (!API_BASE) return path;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

function isBackendUnavailable(res: Response, bodyText?: string): boolean {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (res.status === 404 || res.status === 405 || res.status >= 502) return true;
  if (contentType.includes('text/html')) return true;
  if (bodyText && bodyText.trim().startsWith('<')) return true;
  return false;
}

function buildProfileFromSupabaseUser(sbUser: any): UserProfile {
  const email = String(sbUser?.email || '').trim().toLowerCase();
  const isSuperAdmin = email === 'anupkanchi@gmail.com';
  const meta = sbUser?.user_metadata || {};
  const name =
    meta.full_name ||
    meta.name ||
    (email ? email.split('@')[0] : 'User');

  return {
    id: sbUser?.id || `usr_${Date.now()}`,
    name,
    email: email || sbUser?.email || '',
    role: isSuperAdmin ? 'super_admin' : 'user',
    plan: isSuperAdmin ? 'business' : 'free',
    status: 'active',
    emailVerified: !!(sbUser?.email_confirmed_at || sbUser?.confirmed_at || meta.email_verified),
    avatarUrl: meta.avatar_url || meta.picture || undefined,
    createdAt: sbUser?.created_at || new Date().toISOString(),
    lastLogin: sbUser?.last_sign_in_at || new Date().toISOString(),
  };
}

const LOCAL_PROJECTS_KEY = 'web2app_local_projects';
const LOCAL_BUILDS_KEY = 'web2app_local_builds';
const DELETED_PROJECTS_KEY_PREFIX = 'web2app_deleted_projects';

function deletedProjectsKeyForUser(email?: string | null): string {
  const cleanEmail = String(email || '').trim().toLowerCase();
  return cleanEmail ? `${DELETED_PROJECTS_KEY_PREFIX}_${cleanEmail}` : DELETED_PROJECTS_KEY_PREFIX;
}

function loadDeletedProjectIds(email?: string | null): Set<string> {
  try {
    const raw = localStorage.getItem(deletedProjectsKeyForUser(email));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

function markProjectDeleted(id: string, email?: string | null) {
  try {
    const key = deletedProjectsKeyForUser(email);
    const set = loadDeletedProjectIds(email);
    set.add(id);
    localStorage.setItem(key, JSON.stringify(Array.from(set).slice(-200)));
  } catch {
    // ignore
  }
}

function clearProjectDeleted(id: string, email?: string | null) {
  try {
    const key = deletedProjectsKeyForUser(email);
    const set = loadDeletedProjectIds(email);
    if (set.delete(id)) {
      localStorage.setItem(key, JSON.stringify(Array.from(set)));
    }
  } catch {
    // ignore
  }
}

function userMatchesRecord(
  user: UserProfile | null,
  record?: { userId?: string; userEmail?: string } | null
): boolean {
  if (!record || !user) return false;
  const uEmail = (user.email || '').trim().toLowerCase();
  const rEmail = (record.userEmail || '').trim().toLowerCase();
  if (uEmail && rEmail) {
    return uEmail === rEmail;
  }
  return Boolean(record.userId && record.userId === user.id);
}

async function ensureSupabaseSessionMatchesUser(expectedEmail?: string | null): Promise<void> {
  const targetEmail = String(expectedEmail || '').trim().toLowerCase();
  if (!targetEmail) return;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const sbEmail = String(session?.user?.email || '').trim().toLowerCase();
    if (sbEmail && sbEmail !== targetEmail) {
      await supabase.auth.signOut({ scope: 'local' });
    }
  } catch {
    // ignore
  }
}

function stripInternalProjectFields(project: AppProject): AppProject {
  if (!project || typeof project !== 'object') return project;
  const copy: any = { ...project };
  delete copy._pendingBackendSync;
  return copy as AppProject;
}

function isAbortError(err: any): boolean {
  return Boolean(err?.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('aborted'));
}

function isActualNetworkError(err: any): boolean {
  if (!err?.message) return true;
  if (isAbortError(err)) return false;
  const msg = String(err.message);
  return (
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('Load failed') ||
    msg.includes('HTTP 404') ||
    msg.includes('HTTP 405') ||
    msg.includes('HTTP 502') ||
    msg.includes('HTTP 503') ||
    msg.includes('HTTP 504')
  );
}

function mergeProjectsList(lists: AppProject[][], deletedIds: Set<string>): AppProject[] {
  const byId = new Map<string, AppProject>();
  for (const list of lists) {
    for (const item of list) {
      if (!item || !item.id || deletedIds.has(item.id)) continue;
      const existing = byId.get(item.id);
      if (!existing) {
        byId.set(item.id, item);
      } else {
        const existingTs = new Date(existing.lastModified || existing.createdAt || 0).getTime();
        const itemTs = new Date(item.lastModified || item.createdAt || 0).getTime();
        const newer = itemTs >= existingTs ? item : existing;
        const older = itemTs >= existingTs ? existing : item;
        byId.set(item.id, {
          ...older,
          ...newer,
          iconUrl: newer.iconUrl || older.iconUrl || '',
          userEmail: newer.userEmail || older.userEmail,
        });
      }
    }
  }
  return Array.from(byId.values()).sort((a, b) => {
    const ta = new Date(a.lastModified || a.createdAt || 0).getTime();
    const tb = new Date(b.lastModified || b.createdAt || 0).getTime();
    return tb - ta;
  });
}

function mergeBuildsList(lists: BuildJob[][]): BuildJob[] {
  const byId = new Map<string, BuildJob>();
  for (const list of lists) {
    for (const item of list) {
      if (!item || !item.id) continue;
      const existing = byId.get(item.id);
      if (!existing) {
        byId.set(item.id, item);
      } else {
        const existingTs = new Date(existing.completedAt || existing.startedAt || 0).getTime();
        const itemTs = new Date(item.completedAt || item.startedAt || 0).getTime();
        byId.set(item.id, itemTs >= existingTs ? item : existing);
      }
    }
  }
  return Array.from(byId.values()).sort((a, b) => {
    const ta = new Date(a.startedAt || 0).getTime();
    const tb = new Date(b.startedAt || 0).getTime();
    return tb - ta;
  });
}

function loadLocalProjects(): AppProject[] {
  try {
    const raw = localStorage.getItem(LOCAL_PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistLocalProjects(projects: AppProject[]) {
  try {
    localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(projects));
  } catch {
    // Handle QuotaExceededError by stripping large data-URI icons from older cached entries in storage
    try {
      const compact = projects.map((p, idx) =>
        idx > 0 && p.iconUrl && p.iconUrl.length > 150000 ? { ...p, iconUrl: '' } : p
      );
      localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(compact));
    } catch {
      try {
        const minimal = projects.map((p) =>
          p.iconUrl && p.iconUrl.length > 50000 ? { ...p, iconUrl: '' } : p
        );
        localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(minimal));
      } catch {
        // ignore storage quota errors; in-memory cache still holds full data
      }
    }
  }
}

function loadLocalBuilds(): BuildJob[] {
  try {
    const raw = localStorage.getItem(LOCAL_BUILDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistLocalBuilds(builds: BuildJob[]) {
  try {
    localStorage.setItem(LOCAL_BUILDS_KEY, JSON.stringify(builds));
  } catch {
    // ignore storage quota errors
  }
}

async function safeSupabaseSync<T>(op: PromiseLike<T>, timeoutMs = 2500): Promise<T | null> {
  try {
    return await Promise.race([
      Promise.resolve(op),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
  } catch {
    return null;
  }
}

let memoryToken: string | null = null;
let memoryUser: UserProfile | null = null;
let localProjectsCache: AppProject[] = loadLocalProjects();
let localBuildsCache: BuildJob[] = loadLocalBuilds();

export function getStoredToken(): string | null {
  return memoryToken;
}

export function setStoredToken(token: string) {
  memoryToken = token;
}

export function clearStoredToken() {
  memoryToken = null;
  memoryUser = null;
  try {
    localStorage.removeItem('web2app_session_token');
    localStorage.removeItem('web2app_cached_user');
  } catch {
    // ignore storage restrictions
  }
}

export function getCachedUser(): UserProfile | null {
  return memoryUser;
}

export function setCachedUser(user: UserProfile) {
  memoryUser = user;
}

async function fetchWithAuth(url: string, options: RequestInit = {}, timeoutMs = 10000): Promise<Response> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }

  try {
    return await fetch(apiUrl(url), {
      ...options,
      headers,
      credentials: 'include',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function parseJsonResponse<T = any>(res: Response, fallbackError = 'Request failed'): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  let data: any = {};

  if (text && text.trim().length > 0) {
    if (text.trim().startsWith('<') || contentType.includes('text/html')) {
      if (!res.ok) {
        throw new Error(`Server returned HTTP ${res.status}: ${res.statusText || fallbackError}`);
      }
      throw new Error('Unexpected server response. Please refresh the page and try again.');
    }

    try {
      data = JSON.parse(text);
    } catch {
      if (!res.ok) {
        throw new Error(`Server returned HTTP ${res.status}: ${res.statusText || fallbackError}`);
      }
      throw new Error('Invalid JSON response received from server.');
    }
  } else if (!res.ok) {
    throw new Error(`Request failed (HTTP ${res.status}): ${res.statusText || fallbackError}`);
  }

  if (!res.ok) {
    throw new Error(data?.error || data?.message || fallbackError);
  }

  return data as T;
}

// Helper to check if Supabase error is due to missing table in PostgreSQL
function isTableMissingError(error: any): boolean {
  if (!error) return false;
  const msg = error.message || '';
  const code = error.code || '';
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('schema cache') ||
    msg.includes('Could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

function normalizeWebsiteUrlInput(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export const api = {
  // -------------------------------------------------------------
  // Supabase Status & Helpers
  // -------------------------------------------------------------
  getSupabaseConfig() {
    return SUPABASE_CONFIG;
  },

  async testSupabase() {
    return await testSupabaseConnection();
  },

  // -------------------------------------------------------------
  // Auth (Dual Supabase Auth + Session management)
  // -------------------------------------------------------------
  // Supabase Authentication & Sync
  // -------------------------------------------------------------
  async checkProviderStatus(provider = 'google'): Promise<{ enabled: boolean; message?: string; dashboardUrl?: string }> {
    try {
      const res = await fetch(apiUrl(`/api/auth/provider-status?provider=${encodeURIComponent(provider)}`));
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        return await res.json();
      }
    } catch (e) {
      console.warn('Provider check error:', e);
    }
    return { enabled: true };
  },

  async loginWithGoogle(): Promise<{ token: string; user: UserProfile }> {
    // 1. Preflight check to verify if Google OAuth is enabled in this Supabase project
    const status = await this.checkProviderStatus('google');
    if (status.enabled === false) {
      const err: any = new Error(
        'Google Sign-In is currently unavailable. Please sign in with your email and password.'
      );
      err.isProviderDisabled = true;
      throw err;
    }

    const redirectUrl = `${window.location.origin}/auth/callback`;
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectUrl,
        skipBrowserRedirect: true,
        queryParams: {
          access_type: 'offline',
          prompt: 'select_account',
        },
      },
    });

    if (error) {
      if (error.message?.includes('not enabled') || error.message?.includes('Unsupported provider')) {
        const err: any = new Error(
          'Google Sign-In is currently unavailable. Please sign in with your email and password.'
        );
        err.isProviderDisabled = true;
        throw err;
      }
      throw new Error(error.message || 'Failed to initiate Google sign-in.');
    }

    if (!data?.url) {
      throw new Error('Could not generate Google OAuth authorization URL.');
    }

    const width = 520;
    const height = 680;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
    const popup = window.open(
      data.url,
      'web2app_google_oauth',
      `width=${width},height=${height},left=${left},top=${top},popup=yes,resizable=yes,scrollbars=yes`
    );

    if (!popup) {
      throw new Error('Pop-up window was blocked by your browser. Please allow pop-ups for this site and try again.');
    }

    const oauthPayload = await new Promise<{
      access_token?: string;
      refresh_token?: string;
      code?: string;
      error?: string;
      error_description?: string;
    }>((resolve, reject) => {
      let settled = false;
      let bc: BroadcastChannel | null = null;
      let closeCheckTimer: number | null = null;
      let timeoutTimer: number | null = null;

      const cleanup = () => {
        window.removeEventListener('message', onMessage);
        if (bc) {
          try {
            bc.close();
          } catch {
            // ignore
          }
        }
        if (closeCheckTimer !== null) window.clearInterval(closeCheckTimer);
        if (timeoutTimer !== null) window.clearTimeout(timeoutTimer);
      };

      const finishPayload = (payload: any) => {
        if (!payload || payload.type !== 'WEB2APP_GOOGLE_AUTH' || settled) return;
        settled = true;
        cleanup();
        try {
          if (!popup.closed) popup.close();
        } catch {
          // ignore
        }
        if (payload.error) {
          reject(new Error(payload.error_description || payload.error || 'Google sign-in was cancelled or failed.'));
        } else {
          resolve(payload);
        }
      };

      const onMessage = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        finishPayload(event.data);
      };

      window.addEventListener('message', onMessage);

      try {
        if (typeof BroadcastChannel !== 'undefined') {
          bc = new BroadcastChannel('web2app_auth_channel');
          bc.onmessage = (event) => finishPayload(event.data);
        }
      } catch {
        // ignore
      }

      closeCheckTimer = window.setInterval(async () => {
        if (settled) return;
        if (popup.closed) {
          // Give BroadcastChannel/postMessage a brief tick before rejecting
          window.setTimeout(async () => {
            if (settled) return;
            try {
              const { data: sessionData } = await supabase.auth.getSession();
              if (sessionData?.session?.access_token) {
                settled = true;
                cleanup();
                resolve({
                  access_token: sessionData.session.access_token,
                  refresh_token: sessionData.session.refresh_token,
                });
                return;
              }
            } catch {
              // ignore
            }
            settled = true;
            cleanup();
            reject(new Error('Google sign-in window was closed before completing authentication.'));
          }, 350);
        }
      }, 500);

      timeoutTimer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Google sign-in timed out. Please try again.'));
      }, 180000);
    });

    let sessionUser: any = null;
    let accessToken = oauthPayload.access_token || '';

    if (oauthPayload.code) {
      const { data: exchData, error: exchError } = await supabase.auth.exchangeCodeForSession(oauthPayload.code);
      if (exchError) {
        throw new Error(exchError.message || 'Failed to exchange Google OAuth authorization code.');
      }
      sessionUser = exchData?.user || exchData?.session?.user;
      accessToken = exchData?.session?.access_token || accessToken;
    } else if (oauthPayload.access_token) {
      if (oauthPayload.refresh_token) {
        const { data: sessData } = await supabase.auth.setSession({
          access_token: oauthPayload.access_token,
          refresh_token: oauthPayload.refresh_token,
        });
        sessionUser = sessData?.user || sessData?.session?.user;
      }
      if (!sessionUser) {
        const { data: userData } = await supabase.auth.getUser(oauthPayload.access_token);
        sessionUser = userData?.user;
      }
    }

    if (!accessToken || !sessionUser) {
      throw new Error('Google authentication succeeded, but no session token was returned.');
    }

    return await this.syncSupabaseUser(sessionUser, accessToken);
  },

  async quickLogin(email: string): Promise<{ token: string; user: UserProfile }> {
    const cleanEmail = email.trim().toLowerCase();
    const res = await fetch(apiUrl('/api/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      credentials: 'include',
      body: JSON.stringify({ email: cleanEmail, password: '1005Denmark' }),
    });

    const data = await parseJsonResponse<{ token: string; user: UserProfile }>(res, 'Quick login failed');
    if (data.token) {
      setStoredToken(data.token);
    }
    if (data.user) {
      setCachedUser(data.user);
      await ensureSupabaseSessionMatchesUser(data.user.email);
    }
    return data;
  },

  async syncSupabaseUser(
    supabaseUser: any,
    accessToken?: string
  ): Promise<{ token: string; user: UserProfile }> {
    const email = supabaseUser?.email;
    const name =
      supabaseUser?.user_metadata?.full_name ||
      supabaseUser?.user_metadata?.name ||
      email?.split('@')[0] ||
      'User';
    const avatarUrl =
      supabaseUser?.user_metadata?.avatar_url ||
      supabaseUser?.user_metadata?.picture ||
      undefined;

    try {
      const res = await fetch(apiUrl('/api/auth/supabase-sync'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
        body: JSON.stringify({
          email,
          name,
          avatarUrl,
          supabaseId: supabaseUser?.id,
          accessToken,
        }),
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const data = await parseJsonResponse<{ token: string; user: UserProfile }>(
          res,
          'Failed to sync Supabase user profile'
        );
        if (data.token) {
          setStoredToken(data.token);
        }
        if (data.user) {
          setCachedUser(data.user);
        }
        return data;
      }

      const rawText = await res.text();
      if (!isBackendUnavailable(res, rawText)) {
        try {
          const parsed = JSON.parse(rawText);
          throw new Error(parsed.error || parsed.message || 'Failed to sync Supabase user profile');
        } catch (innerErr: any) {
          if (innerErr instanceof SyntaxError) {
            throw new Error(`Failed to sync Supabase user profile (${res.status})`);
          }
          throw innerErr;
        }
      }
    } catch (networkOrHttpErr: any) {
      // Fall through cleanly to direct Supabase session mode when /api/* backend is not hosted (e.g., static Netlify)
      if (
        networkOrHttpErr?.message &&
        !networkOrHttpErr.message.includes('Failed to fetch') &&
        !networkOrHttpErr.message.includes('NetworkError') &&
        !networkOrHttpErr.message.includes('Load failed') &&
        !networkOrHttpErr.message.includes('HTTP 404')
      ) {
        console.warn('Backend sync fallback to direct Supabase profile:', networkOrHttpErr.message);
      }
    }

    let verifiedUser = supabaseUser;
    if (!verifiedUser && accessToken) {
      const { data: userData } = await supabase.auth.getUser(accessToken);
      verifiedUser = userData?.user;
    }
    if (!verifiedUser) {
      throw new Error('Unable to verify authenticated user profile.');
    }

    const profile = buildProfileFromSupabaseUser(verifiedUser);
    setStoredToken(accessToken || '');
    setCachedUser(profile);

    try {
      await supabase.from('profiles').upsert([
        {
          id: profile.id,
          name: profile.name,
          email: profile.email,
          role: profile.role,
          plan: profile.plan,
          status: profile.status || 'active',
          createdAt: profile.createdAt,
          lastLogin: new Date().toISOString(),
        },
      ]);
    } catch {
      // Ignore optional profile table schema errors
    }

    return { token: accessToken || '', user: profile };
  },

  async login(
    email: string,
    password: string,
    twoFactorCode?: string
  ): Promise<{ token: string; user: UserProfile; requiresVerification?: boolean; simulatedCode?: string }> {
    const cleanEmail = email.trim().toLowerCase();

    // 1. Authenticate directly with Supabase Auth when an email is provided
    let supabaseUser: any = null;
    let supabaseToken: string | null = null;
    let supabaseError: any = null;
    if (cleanEmail.includes('@')) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (!error && data?.user) {
          supabaseUser = data.user;
          supabaseToken = data.session?.access_token || null;
        } else if (error) {
          supabaseError = error;
        }
      } catch (e: any) {
        supabaseError = e;
        console.warn('Supabase auth sign-in notice:', e);
      }
    }

    // 2. Authenticate with Express backend (always authoritative, syncs password hash & canonical account)
    try {
      const res = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
        body: JSON.stringify({ email: cleanEmail, password, twoFactorCode, supabaseToken }),
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const data = await parseJsonResponse<{
          token: string;
          user: UserProfile;
          requiresVerification?: boolean;
          simulatedCode?: string;
        }>(res, 'Failed to log in');
        if (data.token) {
          setStoredToken(data.token);
        }
        if (data.user) {
          setCachedUser(data.user);
          await ensureSupabaseSessionMatchesUser(data.user.email);
        }
        return data;
      }

      const errorText = await res.text();
      if (!isBackendUnavailable(res, errorText)) {
        let errorMsg = 'Failed to log in';
        try {
          const parsed = JSON.parse(errorText);
          errorMsg = parsed.error || parsed.message || errorMsg;
          if (parsed.requiresVerification) {
            const err: any = new Error(errorMsg);
            err.requiresVerification = true;
            err.simulatedCode = parsed.simulatedCode;
            throw err;
          }
        } catch (jsonErr: any) {
          if (jsonErr.requiresVerification) throw jsonErr;
          errorMsg = errorText || `Server returned error (${res.status})`;
        }
        throw new Error(errorMsg);
      }
    } catch (err: any) {
      if (err?.requiresVerification) throw err;
      if (!isActualNetworkError(err)) {
        throw err;
      }
    }

    // Static host fallback when Express backend is unavailable and Supabase succeeded
    if (supabaseUser && supabaseToken) {
      const syncData = await this.syncSupabaseUser(supabaseUser, supabaseToken);
      return { token: syncData.token, user: syncData.user };
    }

    // 3. Static host fallback (e.g., www.web2app.site on Netlify without Express /api/* backend)
    if (!cleanEmail.includes('@')) {
      throw new Error('Please sign in with your registered email address or Continue with Google.');
    }

    if (supabaseError) {
      const msg = String(supabaseError.message || '');
      if (msg.toLowerCase().includes('email not confirmed')) {
        const err: any = new Error(
          'Please verify your email with the 6-digit code sent to your inbox before signing in.'
        );
        err.requiresVerification = true;
        throw err;
      }
      if (msg.toLowerCase().includes('invalid login credentials')) {
        throw new Error(
          'Invalid email or password. Please check your credentials, reset your password, or create an account.'
        );
      }
      throw new Error(msg || 'Invalid email or password.');
    }

    throw new Error('Invalid email or password. Please check your credentials or create an account.');
  },

  async register(
    name: string,
    email: string,
    password: string,
    confirmPassword: string
  ): Promise<{
    token?: string;
    user?: UserProfile;
    requiresVerification?: boolean;
    email?: string;
    message?: string;
    simulatedCode?: string;
  }> {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();
    if (password !== confirmPassword) {
      throw new Error('Passwords do not match. Please re-enter.');
    }

    // 1. Attempt Supabase Auth registration
    let sbData: any = null;
    let sbError: any = null;
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: { name: cleanName, full_name: cleanName },
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      sbData = data;
      sbError = error;
    } catch (e: any) {
      sbError = e;
      console.warn('Supabase auth signup notice:', e);
    }

    // 2. Try backend registration endpoint when available
    try {
      const res = await fetch(apiUrl('/api/auth/register'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
        body: JSON.stringify({ name: cleanName, email: cleanEmail, password, confirmPassword }),
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const data = await parseJsonResponse<{
          token?: string;
          user?: UserProfile;
          requiresVerification?: boolean;
          email?: string;
          message?: string;
          simulatedCode?: string;
        }>(res, 'Failed to register');
        if (data.token) {
          setStoredToken(data.token);
        }
        if (data.user) {
          setCachedUser(data.user);
          await ensureSupabaseSessionMatchesUser(data.user.email);
          try {
            await supabase.from('profiles').upsert([
              {
                id: data.user.id,
                name: data.user.name,
                email: data.user.email,
                role: data.user.role,
                plan: data.user.plan,
                status: 'active',
                createdAt: new Date().toISOString(),
                lastLogin: new Date().toISOString(),
              },
            ]);
          } catch {
            // Ignore table schema notice
          }
        }
        return data;
      }

      const rawText = await res.text();
      if (!isBackendUnavailable(res, rawText)) {
        let errMsg = 'Failed to register';
        try {
          const parsed = JSON.parse(rawText);
          errMsg = parsed.error || parsed.message || errMsg;
        } catch {
          errMsg = rawText || `Registration failed (${res.status})`;
        }
        throw new Error(errMsg);
      }
    } catch (err: any) {
      const isNetworkOrStaticError =
        !err?.message ||
        err.message.includes('Failed to fetch') ||
        err.message.includes('NetworkError') ||
        err.message.includes('Load failed') ||
        err.message.includes('HTTP 404');
      if (!isNetworkOrStaticError) {
        throw err;
      }
    }

    // 3. Static host fallback using Supabase Auth result
    if (sbError) {
      throw new Error(sbError.message || 'Registration failed. Please try again.');
    }

    if (sbData?.user && Array.isArray(sbData.user.identities) && sbData.user.identities.length === 0) {
      throw new Error('An account with this email already exists. Please sign in instead.');
    }

    if (sbData?.session?.access_token && sbData?.user) {
      const synced = await this.syncSupabaseUser(sbData.user, sbData.session.access_token);
      return { token: synced.token, user: synced.user };
    }

    return {
      requiresVerification: true,
      email: cleanEmail,
      message: `A verification code has been dispatched to ${cleanEmail}.`,
    };
  },

  async verifyEmail(email: string, code: string): Promise<{ token: string; user: UserProfile; message: string }> {
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = code.trim();

    // 1. Attempt Supabase Auth OTP verification
    let supabaseSession: any = null;
    let supabaseUser: any = null;
    let sbVerifyError: string | null = null;
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanCode,
        type: 'signup',
      });
      if (!error && data?.user) {
        supabaseUser = data.user;
        supabaseSession = data.session;
      } else {
        const retry = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: cleanCode,
          type: 'email',
        });
        if (!retry.error && retry.data?.user) {
          supabaseUser = retry.data.user;
          supabaseSession = retry.data.session;
        } else {
          sbVerifyError = retry.error?.message || error?.message || null;
        }
      }
    } catch (e: any) {
      sbVerifyError = e?.message || null;
      console.warn('Supabase client verifyOtp notice:', e);
    }

    // 2. Call backend verification endpoint when available
    try {
      const res = await fetch(apiUrl('/api/auth/verify-email'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
        body: JSON.stringify({
          email: cleanEmail,
          code: cleanCode,
          supabaseVerified: !!supabaseUser,
          supabaseToken: supabaseSession?.access_token || undefined,
        }),
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const data = await parseJsonResponse<{ token: string; user: UserProfile; message: string }>(
          res,
          'Verification failed'
        );
        if (data.token) {
          setStoredToken(data.token);
        }
        if (data.user) {
          setCachedUser(data.user);
          await ensureSupabaseSessionMatchesUser(data.user.email);
        }
        return data;
      }
      const rawText = await res.text();
      if (!isBackendUnavailable(res, rawText)) {
        try {
          const parsed = JSON.parse(rawText);
          throw new Error(parsed.error || parsed.message || 'Verification failed');
        } catch (innerErr: any) {
          if (innerErr instanceof SyntaxError) throw new Error('Verification failed.');
          throw innerErr;
        }
      }
    } catch (err: any) {
      const isNetworkOrStaticError =
        !err?.message ||
        err.message.includes('Failed to fetch') ||
        err.message.includes('NetworkError') ||
        err.message.includes('Load failed') ||
        err.message.includes('HTTP 404');
      if (!isNetworkOrStaticError) {
        throw err;
      }
    }

    // 3. Static host fallback using verified Supabase session
    if (supabaseUser) {
      const synced = await this.syncSupabaseUser(supabaseUser, supabaseSession?.access_token);
      return {
        token: synced.token,
        user: synced.user,
        message: 'Email verified successfully! You are now logged in.',
      };
    }

    throw new Error(sbVerifyError || 'Invalid or expired 6-digit verification code. Please check your email or resend.');
  },

  async resendVerification(email: string): Promise<{ ok: boolean; message: string; simulatedCode?: string }> {
    const cleanEmail = email.trim().toLowerCase();
    let sbError: any = null;
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) sbError = error;
    } catch (e: any) {
      sbError = e;
      console.warn('Supabase resend signup notice:', e);
    }

    try {
      const res = await fetch(apiUrl('/api/auth/resend-verification'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
        body: JSON.stringify({ email: cleanEmail }),
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        return await parseJsonResponse<{ ok: boolean; message: string; simulatedCode?: string }>(
          res,
          'Failed to resend verification code'
        );
      }
      const rawText = await res.text();
      if (!isBackendUnavailable(res, rawText)) {
        try {
          const parsed = JSON.parse(rawText);
          throw new Error(parsed.error || parsed.message || 'Failed to resend verification code');
        } catch (innerErr: any) {
          if (innerErr instanceof SyntaxError) throw new Error('Failed to resend verification code.');
          throw innerErr;
        }
      }
    } catch (err: any) {
      const isNetworkOrStaticError =
        !err?.message ||
        err.message.includes('Failed to fetch') ||
        err.message.includes('NetworkError') ||
        err.message.includes('Load failed');
      if (!isNetworkOrStaticError) throw err;
    }

    if (sbError) {
      throw new Error(sbError.message || 'Failed to resend verification code.');
    }
    return {
      ok: true,
      message: `A new verification code has been dispatched to ${cleanEmail}.`,
    };
  },

  async forgotPassword(
    email: string
  ): Promise<{ ok: boolean; message: string; simulatedCode?: string; email: string }> {
    const cleanEmail = email.trim().toLowerCase();
    let sbError: any = null;
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/#reset-password`,
      });
      if (error) sbError = error;
    } catch (e: any) {
      sbError = e;
      console.warn('Supabase reset password email notice:', e);
    }

    try {
      const res = await fetch(apiUrl('/api/auth/forgot-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
        body: JSON.stringify({ email: cleanEmail }),
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        return await parseJsonResponse<{ ok: boolean; message: string; simulatedCode?: string; email: string }>(
          res,
          'Failed to send password recovery email'
        );
      }
      const rawText = await res.text();
      if (!isBackendUnavailable(res, rawText)) {
        try {
          const parsed = JSON.parse(rawText);
          throw new Error(parsed.error || parsed.message || 'Failed to send password recovery email');
        } catch (innerErr: any) {
          if (innerErr instanceof SyntaxError) throw new Error('Failed to send password recovery email.');
          throw innerErr;
        }
      }
    } catch (err: any) {
      const isNetworkOrStaticError =
        !err?.message ||
        err.message.includes('Failed to fetch') ||
        err.message.includes('NetworkError') ||
        err.message.includes('Load failed');
      if (!isNetworkOrStaticError) throw err;
    }

    if (sbError) {
      throw new Error(sbError.message || 'Failed to send password recovery email.');
    }

    return {
      ok: true,
      email: cleanEmail,
      message: `Password recovery instructions and code have been sent to ${cleanEmail}.`,
    };
  },

  async resetPassword(
    email: string,
    code: string,
    newPassword: string,
    confirmNewPassword: string
  ): Promise<{ token: string; user: UserProfile; message: string }> {
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = code.trim();
    if (newPassword !== confirmNewPassword) {
      throw new Error('Passwords do not match. Please verify your new password.');
    }

    try {
      const res = await fetch(apiUrl('/api/auth/reset-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
        body: JSON.stringify({ email: cleanEmail, code: cleanCode, newPassword, confirmNewPassword }),
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const data = await parseJsonResponse<{ token: string; user: UserProfile; message: string }>(
          res,
          'Failed to reset password'
        );
        if (data.token) setStoredToken(data.token);
        if (data.user) {
          setCachedUser(data.user);
          await ensureSupabaseSessionMatchesUser(data.user.email);
        }
        return data;
      }
      const rawText = await res.text();
      if (!isBackendUnavailable(res, rawText)) {
        try {
          const parsed = JSON.parse(rawText);
          throw new Error(parsed.error || parsed.message || 'Failed to reset password');
        } catch (innerErr: any) {
          if (innerErr instanceof SyntaxError) throw new Error('Failed to reset password.');
          throw innerErr;
        }
      }
    } catch (err: any) {
      const isNetworkOrStaticError =
        !err?.message ||
        err.message.includes('Failed to fetch') ||
        err.message.includes('NetworkError') ||
        err.message.includes('Load failed');
      if (!isNetworkOrStaticError) throw err;
    }

    // Static host fallback via Supabase OTP recovery + password update
    const { data: otpData, error: otpErr } = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanCode,
      type: 'recovery',
    });
    if (otpErr) {
      throw new Error(otpErr.message || 'Invalid or expired recovery code.');
    }

    const { data: updData, error: updErr } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (updErr) {
      throw new Error(updErr.message || 'Failed to update password.');
    }

    const activeUser = updData?.user || otpData?.user;
    if (!activeUser) {
      throw new Error('Password updated, please sign in with your new password.');
    }
    const synced = await this.syncSupabaseUser(activeUser, otpData?.session?.access_token);
    return {
      token: synced.token,
      user: synced.user,
      message: 'Your password has been successfully reset.',
    };
  },

  async getCurrentUser(): Promise<UserProfile | null> {
    try {
      const res = await fetchWithAuth('/api/auth/me');
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const data = await parseJsonResponse<{ user: UserProfile }>(res, 'Session expired');
        setCachedUser(data.user);
        await ensureSupabaseSessionMatchesUser(data.user.email);
        return data.user;
      }
    } catch {
      // ignore backend absence on static hosting
    }

    // Fallback to active Supabase session and sync with backend if available
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user && session?.access_token) {
        const synced = await this.syncSupabaseUser(session.user, session.access_token);
        if (synced?.user) {
          return synced.user;
        }
        const profile = buildProfileFromSupabaseUser(session.user);
        setStoredToken(session.access_token);
        setCachedUser(profile);
        return profile;
      }
    } catch {
      // ignore
    }

    clearStoredToken();
    return null;
  },

  async logout(): Promise<void> {
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // ignore
    }
    try {
      await fetchWithAuth('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore static host 404
    } finally {
      clearStoredToken();
    }
  },

  // -------------------------------------------------------------
  // Validation
  // -------------------------------------------------------------
  async validateUrl(url: string): Promise<UrlValidationResult> {
    const normalized = normalizeWebsiteUrlInput(url);
    try {
      const res = await fetch(apiUrl('/api/validate-url'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: normalized }),
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        return await parseJsonResponse<UrlValidationResult>(res, 'Failed to validate URL');
      }
      if (isBackendUnavailable(res)) {
        return {
          ok: Boolean(normalized),
          statusCode: 200,
          canEmbed: true,
          isHttps: normalized.toLowerCase().startsWith('https://'),
          normalizedUrl: normalized,
        };
      }
      return {
        ok: false,
        statusCode: res.status,
        canEmbed: false,
        warning: 'Could not validate website',
        isHttps: normalized.toLowerCase().startsWith('https://'),
        normalizedUrl: normalized,
      };
    } catch {
      return {
        ok: Boolean(normalized),
        statusCode: 200,
        canEmbed: true,
        isHttps: normalized.toLowerCase().startsWith('https://'),
        normalizedUrl: normalized,
      };
    }
  },

  // -------------------------------------------------------------
  // User Projects with Supabase Queries & Storage
  // -------------------------------------------------------------
  async _refreshAuthFromSupabaseIfNeeded(res: Response): Promise<boolean> {
    if (res.status !== 401) return false;
    const cachedEmail = String(getCachedUser()?.email || '').trim().toLowerCase();
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user && session?.access_token) {
        const sbEmail = String(session.user.email || '').trim().toLowerCase();
        if (cachedEmail && sbEmail && cachedEmail !== sbEmail) {
          return false;
        }
        await this.syncSupabaseUser(session.user, session.access_token);
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  },

  async _fetchWithAuthRetry(url: string, options: RequestInit = {}, timeoutMs = 15000): Promise<Response> {
    let res = await fetchWithAuth(url, options, timeoutMs);
    if (res.status === 401 && (await this._refreshAuthFromSupabaseIfNeeded(res))) {
      res = await fetchWithAuth(url, options, timeoutMs);
    }
    return res;
  },

  async getProjects(): Promise<AppProject[]> {
    const user = getCachedUser();
    if (!user) return [];
    const deletedIds = loadDeletedProjectIds(user.email);

    if (localProjectsCache.length === 0) {
      localProjectsCache = loadLocalProjects();
    }

    const userLocalProjects = localProjectsCache.filter(
      (p) => !deletedIds.has(p.id) && userMatchesRecord(user, p)
    );
    const pendingOfflineProjects = userLocalProjects.filter(
      (p: any) => Boolean(p?._pendingBackendSync)
    );

    let supabaseProjects: AppProject[] = [];
    let backendProjects: AppProject[] = [];
    let backendReachable = false;

    // 1. Query Supabase directly (strictly filtered to current user)
    try {
      let query = supabase.from('projects').select('*').order('lastModified', { ascending: false });
      const cleanEmail = (user.email || '').trim().toLowerCase();
      if (cleanEmail) {
        query = query.or(`userId.eq.${user.id},userEmail.eq.${cleanEmail}`);
      } else {
        query = query.eq('userId', user.id);
      }
      const sbResult = await safeSupabaseSync(query, 3000);
      if (sbResult && !sbResult.error && Array.isArray(sbResult.data)) {
        supabaseProjects = sbResult.data as AppProject[];
      } else if (sbResult?.error && !isTableMissingError(sbResult.error)) {
        let fallbackQuery = supabase
          .from('projects')
          .select('*')
          .eq('userId', user.id)
          .order('lastModified', { ascending: false });
        const fbRes = await safeSupabaseSync(fallbackQuery, 2500);
        if (fbRes && !fbRes.error && Array.isArray(fbRes.data)) {
          supabaseProjects = fbRes.data as AppProject[];
        } else {
          console.warn('Supabase projects query notice:', sbResult.error.message);
        }
      }
    } catch (err) {
      console.warn('Supabase query error, falling back to backend API:', err);
    }

    // 2. Query authoritative Express backend
    try {
      let res = await fetchWithAuth('/api/projects');
      if (res.status === 401 && (await this._refreshAuthFromSupabaseIfNeeded(res))) {
        res = await fetchWithAuth('/api/projects');
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const backendData = await parseJsonResponse<{ projects: AppProject[] }>(res, 'Failed to fetch projects');
        backendProjects = backendData.projects || [];
        backendReachable = true;
      }
    } catch {
      // Static host or offline fallback
    }

    const otherLocalProjects = localProjectsCache.filter((p) => !userMatchesRecord(user, p));

    if (backendReachable) {
      // Push any genuinely offline pending apps up to Express backend once reachable
      const remainingPending: AppProject[] = [];
      for (const pending of pendingOfflineProjects) {
        try {
          const payload = stripInternalProjectFields({
            ...pending,
            userId: user.id,
            userEmail: (user.email || pending.userEmail || '').trim().toLowerCase() || undefined,
          });
          const pushRes = await fetchWithAuth(
            '/api/projects',
            {
              method: 'POST',
              body: JSON.stringify(payload),
            },
            45000
          );
          const pushCt = (pushRes.headers.get('content-type') || '').toLowerCase();
          if (pushRes.ok && !pushCt.includes('text/html')) {
            const pushedData = await parseJsonResponse<{ project: AppProject }>(pushRes, 'Sync failed');
            const syncedProj = stripInternalProjectFields(pushedData.project);
            backendProjects = [syncedProj, ...backendProjects.filter((p) => p.id !== syncedProj.id)];
            continue;
          }
          if (isBackendUnavailable(pushRes)) {
            remainingPending.push(pending);
          }
        } catch (err: any) {
          if (isActualNetworkError(err)) {
            remainingPending.push(pending);
          }
        }
      }

      const authoritativeUserProjects = mergeProjectsList(
        [backendProjects, remainingPending],
        deletedIds
      );
      localProjectsCache = [...authoritativeUserProjects, ...otherLocalProjects];
      persistLocalProjects(localProjectsCache);

      const cleanReturn = authoritativeUserProjects.map(stripInternalProjectFields);
      if (cleanReturn.length > 0) {
        safeSupabaseSync(supabase.from('projects').upsert(cleanReturn), 2500).catch(() => {});
      }
      return cleanReturn;
    }

    // Offline / static host fallback (backend unreachable)
    const mergedUserProjects = mergeProjectsList(
      [supabaseProjects, userLocalProjects],
      deletedIds
    );
    localProjectsCache = [...mergedUserProjects, ...otherLocalProjects];
    persistLocalProjects(localProjectsCache);

    const cleanReturn = mergedUserProjects.map(stripInternalProjectFields);
    if (cleanReturn.length > 0) {
      safeSupabaseSync(supabase.from('projects').upsert(cleanReturn), 2500).catch(() => {});
    }

    return cleanReturn;
  },

  async getProject(id: string): Promise<AppProject> {
    // 1. Query Supabase
    try {
      const sbRes = await safeSupabaseSync(supabase.from('projects').select('*').eq('id', id).maybeSingle(), 2500);
      if (sbRes && !sbRes.error && sbRes.data) {
        return sbRes.data as AppProject;
      }
    } catch (err) {
      console.warn('Supabase getProject notice:', err);
    }

    // 2. Query backend
    try {
      let res = await fetchWithAuth(`/api/projects/${id}`);
      if (res.status === 401 && (await this._refreshAuthFromSupabaseIfNeeded(res))) {
        res = await fetchWithAuth(`/api/projects/${id}`);
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const resData = await parseJsonResponse<{ project: AppProject }>(res, 'Project not found');
        return resData.project;
      }
    } catch {
      // ignore on static host
    }

    const found = localProjectsCache.find((p) => p.id === id);
    if (found) return found;
    throw new Error('Project not found');
  },

  async createProject(project: Partial<AppProject>): Promise<AppProject> {
    const user = getCachedUser();
    const websiteUrl = normalizeWebsiteUrlInput(project.websiteUrl || '');
    let appName = (project.appName || '').trim();
    if (!appName && websiteUrl) {
      try {
        const host = new URL(websiteUrl).hostname.replace(/^www\./i, '');
        const firstLabel = host.split('.')[0] || 'App';
        appName = firstLabel.charAt(0).toUpperCase() + firstLabel.slice(1);
      } catch {
        appName = 'Web2App Application';
      }
    }

    const resolvedEmail = (project.userEmail || user?.email || '').trim().toLowerCase() || undefined;
    const cleanProjectPayload: Partial<AppProject> = stripInternalProjectFields({
      ...project,
      appName: appName || 'Web2App Application',
      websiteUrl: websiteUrl || 'https://web2app.site',
      userId:
        project.userId && project.userId !== 'draft' && project.userId !== 'anonymous'
          ? project.userId
          : user?.id,
      userEmail: resolvedEmail,
      status: project.status && project.status !== 'draft' ? project.status : 'ready',
    } as AppProject);

    // 1. Submit to backend API which generates standard packaging configs
    try {
      let res = await fetchWithAuth(
        '/api/projects',
        {
          method: 'POST',
          body: JSON.stringify(cleanProjectPayload),
        },
        45000
      );
      if (res.status === 401 && (await this._refreshAuthFromSupabaseIfNeeded(res))) {
        res = await fetchWithAuth(
          '/api/projects',
          {
            method: 'POST',
            body: JSON.stringify(cleanProjectPayload),
          },
          45000
        );
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const data = await parseJsonResponse<{ project: AppProject }>(res, 'Failed to create project');
        const created: AppProject = stripInternalProjectFields({
          ...data.project,
          userEmail: data.project.userEmail || resolvedEmail,
        });
        clearProjectDeleted(created.id, user?.email);
        localProjectsCache = [created, ...localProjectsCache.filter((p) => p.id !== created.id)];
        persistLocalProjects(localProjectsCache);

        // 2. Bounded sync to Supabase database so immediate reads include it
        await safeSupabaseSync(supabase.from('projects').upsert([created]), 1500);

        return created;
      }
      const rawText = await res.text();
      if (!isBackendUnavailable(res, rawText)) {
        try {
          const parsed = JSON.parse(rawText);
          throw new Error(parsed.error || parsed.message || 'Failed to create project');
        } catch (parseErr: any) {
          if (parseErr instanceof SyntaxError) {
            throw new Error(`Failed to create project (HTTP ${res.status})`);
          }
          throw parseErr;
        }
      }
    } catch (err: any) {
      if (isAbortError(err)) {
        throw new Error('Saving your app to the server timed out. Please try again.');
      }
      if (!isActualNetworkError(err) && !(err instanceof SyntaxError)) throw err;
    }

    // Static Netlify fallback: assemble full AppProject and sync to Supabase + pending localStorage cache
    const now = new Date().toISOString();
    const resolvedUserId =
      project.userId && project.userId !== 'draft' && project.userId !== 'anonymous'
        ? project.userId
        : user?.id || 'usr_local';

    const created: AppProject = {
      id: project.id || `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: resolvedUserId,
      userEmail: resolvedEmail,
      appName: cleanProjectPayload.appName!,
      websiteUrl: cleanProjectPayload.websiteUrl!,
      shortDescription: project.shortDescription || '',
      developerName: project.developerName || user?.name || 'web2app.site',
      targetPlatform: project.targetPlatform || 'both',
      iconUrl: project.iconUrl || '',
      splashScreen: project.splashScreen || {
        bgColor: '#0F172A',
        durationSeconds: 2,
        mode: 'dark',
        titleText: cleanProjectPayload.appName!,
      },
      androidConfig: project.androidConfig || {
        packageName: 'com.web2app.app',
        versionName: '1.0.0',
        versionCode: 1,
        minSdk: 24,
        targetSdk: 35,
        format: 'apk',
        orientation: 'portrait',
        swipeNavigation: true,
        backButtonBehavior: 'history_or_confirm',
        pullToRefresh: true,
        externalLinks: 'browser',
        allowedDomains: [],
        fullScreenMode: 'normal',
      },
      iosConfig: project.iosConfig || {
        bundleId: 'com.web2app.app',
        appName: cleanProjectPayload.appName!,
        version: '1.0.0',
        buildNumber: 1,
        orientation: 'portrait',
        statusBarStyle: 'default',
        safeAreaHandling: true,
        externalLinks: 'browser',
        allowedDomains: [],
      },
      permissions: project.permissions || {
        camera: false,
        microphone: false,
        location: false,
        photos: false,
        notifications: true,
        storage: false,
      },
      webViewEngine: project.webViewEngine || {
        javaScriptEnabled: true,
        domStorageEnabled: true,
        databaseEnabled: true,
        geolocationEnabled: false,
        userAgent: '',
        allowFileAccess: true,
        cacheMode: 'default',
      },
      status: 'ready',
      reviewStatus: 'approved',
      createdAt: project.createdAt || now,
      lastModified: now,
    };

    clearProjectDeleted(created.id, user?.email);
    const pendingLocal: any = { ...created, _pendingBackendSync: true };
    localProjectsCache = [pendingLocal, ...localProjectsCache.filter((p) => p.id !== created.id)];
    persistLocalProjects(localProjectsCache);
    await safeSupabaseSync(supabase.from('projects').upsert([created]), 1500);
    return created;
  },

  async updateProject(id: string, updates: Partial<AppProject>): Promise<AppProject> {
    const user = getCachedUser();
    const now = new Date().toISOString();
    const existingLocal = localProjectsCache.find((p) => p.id === id);

    const normalizedUpdates: Partial<AppProject> = stripInternalProjectFields({
      ...updates,
      websiteUrl: updates.websiteUrl ? normalizeWebsiteUrlInput(updates.websiteUrl) : undefined,
      userEmail: (updates.userEmail || existingLocal?.userEmail || user?.email || '').trim().toLowerCase() || undefined,
    } as AppProject);
    if (!normalizedUpdates.websiteUrl) {
      delete normalizedUpdates.websiteUrl;
    }

    // 1. Update backend API
    try {
      let res = await fetchWithAuth(
        `/api/projects/${id}`,
        {
          method: 'PUT',
          body: JSON.stringify(normalizedUpdates),
        },
        45000
      );
      if (res.status === 401 && (await this._refreshAuthFromSupabaseIfNeeded(res))) {
        res = await fetchWithAuth(
          `/api/projects/${id}`,
          {
            method: 'PUT',
            body: JSON.stringify(normalizedUpdates),
          },
          45000
        );
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const data = await parseJsonResponse<{ project: AppProject }>(res, 'Failed to update project');
        const savedProject: AppProject = stripInternalProjectFields({
          ...data.project,
          userEmail: data.project.userEmail || normalizedUpdates.userEmail,
        });
        localProjectsCache = [
          savedProject,
          ...localProjectsCache.filter((p) => p.id !== id),
        ];
        persistLocalProjects(localProjectsCache);
        await safeSupabaseSync(supabase.from('projects').upsert([savedProject]), 1500);
        return savedProject;
      }
      const rawText = await res.text();
      if (!isBackendUnavailable(res, rawText)) {
        try {
          const parsed = JSON.parse(rawText);
          throw new Error(parsed.error || parsed.message || 'Failed to update project');
        } catch (parseErr: any) {
          if (parseErr instanceof SyntaxError) {
            throw new Error(`Failed to update project (HTTP ${res.status})`);
          }
          throw parseErr;
        }
      }
    } catch (err: any) {
      if (isAbortError(err)) {
        throw new Error('Updating your app on the server timed out. Please try again.');
      }
      if (!isActualNetworkError(err) && !(err instanceof SyntaxError)) throw err;
    }

    const existing = existingLocal || (await this.getProject(id));
    const merged: AppProject = stripInternalProjectFields({
      ...existing,
      ...normalizedUpdates,
      id: existing.id,
      userId: existing.userId || user?.id || 'usr_local',
      userEmail: normalizedUpdates.userEmail || existing.userEmail,
      androidConfig: {
        ...existing.androidConfig,
        ...(normalizedUpdates.androidConfig || {}),
        packageName: normalizedUpdates.androidConfig?.packageName || existing.androidConfig?.packageName || 'com.web2app.app',
      },
      iosConfig: {
        ...existing.iosConfig,
        ...(normalizedUpdates.iosConfig || {}),
        bundleId: normalizedUpdates.iosConfig?.bundleId || existing.iosConfig?.bundleId || 'com.web2app.app',
      },
      lastModified: now,
    });
    const pendingLocal: any = { ...merged, _pendingBackendSync: true };
    localProjectsCache = [pendingLocal, ...localProjectsCache.filter((p) => p.id !== id)];
    persistLocalProjects(localProjectsCache);
    await safeSupabaseSync(supabase.from('projects').upsert([merged]), 1500);
    return merged;
  },

  async deleteProject(id: string): Promise<void> {
    const user = getCachedUser();
    markProjectDeleted(id, user?.email);
    localProjectsCache = localProjectsCache.filter((p) => p.id !== id);
    persistLocalProjects(localProjectsCache);
    // 1. Delete from Supabase
    safeSupabaseSync(supabase.from('projects').delete().eq('id', id), 2000).catch(() => {});

    // 2. Delete on backend
    try {
      let res = await fetchWithAuth(`/api/projects/${id}`, {
        method: 'DELETE',
      });
      if (res.status === 401 && (await this._refreshAuthFromSupabaseIfNeeded(res))) {
        res = await fetchWithAuth(`/api/projects/${id}`, {
          method: 'DELETE',
        });
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        await parseJsonResponse<{ success: boolean }>(res, 'Failed to delete project');
        return;
      }
      const rawText = await res.text();
      if (!isBackendUnavailable(res, rawText)) {
        const parsed = JSON.parse(rawText);
        throw new Error(parsed.error || parsed.message || 'Failed to delete project');
      }
    } catch (err: any) {
      if (isAbortError(err)) {
        throw new Error('Deleting the app timed out. Please refresh and verify.');
      }
      if (!isActualNetworkError(err) && !(err instanceof SyntaxError)) throw err;
    }
  },

  async duplicateProject(id: string): Promise<AppProject> {
    const user = getCachedUser();
    try {
      let res = await fetchWithAuth(`/api/projects/${id}/duplicate`, {
        method: 'POST',
      });
      if (res.status === 401 && (await this._refreshAuthFromSupabaseIfNeeded(res))) {
        res = await fetchWithAuth(`/api/projects/${id}/duplicate`, {
          method: 'POST',
        });
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const data = await parseJsonResponse<{ project: AppProject }>(res, 'Failed to duplicate project');
        const dup = stripInternalProjectFields(data.project);
        clearProjectDeleted(dup.id, user?.email);
        localProjectsCache = [dup, ...localProjectsCache];
        persistLocalProjects(localProjectsCache);

        safeSupabaseSync(supabase.from('projects').upsert([dup]), 2500).catch(() => {});

        return dup;
      }
      const rawText = await res.text();
      if (!isBackendUnavailable(res, rawText)) {
        try {
          const parsed = JSON.parse(rawText);
          throw new Error(parsed.error || parsed.message || 'Failed to duplicate project');
        } catch (parseErr: any) {
          if (parseErr instanceof SyntaxError) {
            throw new Error(`Failed to duplicate project (HTTP ${res.status})`);
          }
          throw parseErr;
        }
      }
    } catch (err: any) {
      if (isAbortError(err)) {
        throw new Error('Duplicating app timed out. Please try again.');
      }
      if (!isActualNetworkError(err) && !(err instanceof SyntaxError)) throw err;
    }

    const source = await this.getProject(id);
    const now = new Date().toISOString();
    const copy: AppProject = {
      ...source,
      id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: user?.id || source.userId,
      userEmail: (user?.email || source.userEmail || '').trim().toLowerCase() || undefined,
      appName: `${source.appName} (Copy)`,
      createdAt: now,
      lastModified: now,
      lastBuildId: undefined,
    };
    clearProjectDeleted(copy.id, user?.email);
    const pendingCopy: any = { ...copy, _pendingBackendSync: true };
    localProjectsCache = [pendingCopy, ...localProjectsCache];
    persistLocalProjects(localProjectsCache);
    safeSupabaseSync(supabase.from('projects').upsert([copy]), 2500).catch(() => {});
    return copy;
  },

  async findUserByEmail(
    email: string
  ): Promise<{ id: string; name: string; email: string; avatarUrl?: string; isSelf?: boolean } | null> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }

    const currentUser = getCachedUser();

    // 1. Try Express backend directory
    try {
      let res = await fetchWithAuth(`/api/users/find?email=${encodeURIComponent(cleanEmail)}`);
      if (res.status === 401 && (await this._refreshAuthFromSupabaseIfNeeded(res))) {
        res = await fetchWithAuth(`/api/users/find?email=${encodeURIComponent(cleanEmail)}`);
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const data = await parseJsonResponse<{
          user: { id: string; name: string; email: string; avatarUrl?: string; isSelf?: boolean };
        }>(res, 'Failed to look up user');
        return data.user || null;
      }

      const rawText = await res.text();
      if (!isBackendUnavailable(res, rawText)) {
        if (res.status === 404) {
          return null;
        }
        try {
          const parsed = JSON.parse(rawText);
          throw new Error(parsed.error || parsed.message || 'Failed to find user');
        } catch (parseErr: any) {
          if (parseErr instanceof SyntaxError) {
            throw new Error(`User lookup failed (HTTP ${res.status})`);
          }
          throw parseErr;
        }
      }
    } catch (err: any) {
      const isNetworkOrStaticError =
        !err?.message ||
        err?.name === 'AbortError' ||
        err.message.includes('aborted') ||
        err.message.includes('Failed to fetch') ||
        err.message.includes('NetworkError') ||
        err.message.includes('Load failed') ||
        err instanceof SyntaxError;
      if (!isNetworkOrStaticError) throw err;
    }

    // 2. Static host fallback: query Supabase profiles table
    try {
      const sbRes = await safeSupabaseSync(
        supabase.from('profiles').select('id, name, email, status').ilike('email', cleanEmail).maybeSingle(),
        2500
      );
      if (sbRes && !sbRes.error && sbRes.data?.email) {
        const status = sbRes.data.status || 'active';
        if (status !== 'suspended' && status !== 'banned') {
          const matchedEmail = String(sbRes.data.email).trim().toLowerCase();
          return {
            id: sbRes.data.id || `usr_${Date.now()}`,
            name: sbRes.data.name || matchedEmail.split('@')[0],
            email: matchedEmail,
            isSelf: !!currentUser?.email && matchedEmail === currentUser.email.trim().toLowerCase(),
          };
        }
      }
    } catch {
      // ignore optional Supabase profile lookup error
    }

    return null;
  },

  async transferProjectOwnership(
    projectId: string,
    targetEmail: string
  ): Promise<{
    project: AppProject;
    newOwner: { id: string; name: string; email: string; avatarUrl?: string };
  }> {
    const cleanTargetEmail = targetEmail.trim().toLowerCase();
    if (!cleanTargetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTargetEmail)) {
      throw new Error('Please enter a valid recipient email address.');
    }

    const syncLocalAndSupabaseAfterTransfer = async (
      transferredProject: AppProject,
      newOwner: { id: string; name: string; email: string; avatarUrl?: string }
    ) => {
      localProjectsCache = localProjectsCache.map((p) =>
        p.id === transferredProject.id ? transferredProject : p
      );
      persistLocalProjects(localProjectsCache);

      const updatedBuilds: BuildJob[] = [];
      localBuildsCache = localBuildsCache.map((b) => {
        if (b.projectId === transferredProject.id) {
          const nextBuild = {
            ...b,
            userId: newOwner.id,
            userEmail: newOwner.email.toLowerCase(),
          };
          updatedBuilds.push(nextBuild);
          return nextBuild;
        }
        return b;
      });
      persistLocalBuilds(localBuildsCache);

      await safeSupabaseSync(supabase.from('projects').upsert([transferredProject]), 2000);
      if (updatedBuilds.length > 0) {
        safeSupabaseSync(supabase.from('builds').upsert(updatedBuilds), 2000).catch(() => {});
      }
    };

    // 1. Try Express backend transfer endpoint
    try {
      let res = await fetchWithAuth(
        `/api/projects/${projectId}/transfer`,
        {
          method: 'POST',
          body: JSON.stringify({ targetEmail: cleanTargetEmail }),
        },
        45000
      );
      if (res.status === 401 && (await this._refreshAuthFromSupabaseIfNeeded(res))) {
        res = await fetchWithAuth(
          `/api/projects/${projectId}/transfer`,
          {
            method: 'POST',
            body: JSON.stringify({ targetEmail: cleanTargetEmail }),
          },
          45000
        );
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const data = await parseJsonResponse<{
          ok: boolean;
          project: AppProject;
          newOwner: { id: string; name: string; email: string; avatarUrl?: string };
        }>(res, 'Failed to transfer ownership');
        await syncLocalAndSupabaseAfterTransfer(data.project, data.newOwner);
        return { project: data.project, newOwner: data.newOwner };
      }

      const rawText = await res.text();
      if (!isBackendUnavailable(res, rawText)) {
        try {
          const parsed = JSON.parse(rawText);
          throw new Error(parsed.error || parsed.message || 'Failed to transfer ownership');
        } catch (parseErr: any) {
          if (parseErr instanceof SyntaxError) {
            throw new Error(`Failed to transfer ownership (HTTP ${res.status})`);
          }
          throw parseErr;
        }
      }
    } catch (err: any) {
      if (isAbortError(err)) {
        throw new Error('Ownership transfer request timed out. Please refresh and verify.');
      }
      if (!isActualNetworkError(err) && !(err instanceof SyntaxError)) throw err;
    }

    // 2. Static host fallback
    const foundUser = await this.findUserByEmail(cleanTargetEmail);
    if (!foundUser) {
      throw new Error('No active registered user found with that email address.');
    }
    if (foundUser.isSelf) {
      throw new Error('This app already belongs to your account.');
    }

    const existing = localProjectsCache.find((p) => p.id === projectId) || (await this.getProject(projectId));
    const transferred: AppProject = {
      ...existing,
      userId: foundUser.id,
      userEmail: foundUser.email.toLowerCase(),
      lastModified: new Date().toISOString(),
    };
    await syncLocalAndSupabaseAfterTransfer(transferred, foundUser);
    return { project: transferred, newOwner: foundUser };
  },

  // User Appeals & Reports
  async submitAppeal(appId: string, reason: string, additionalInfo?: string): Promise<AppAppeal> {
    const res = await fetchWithAuth('/api/appeals', {
      method: 'POST',
      body: JSON.stringify({ appId, reason, additionalInfo }),
    });
    const data = await parseJsonResponse<{ appeal: AppAppeal }>(res, 'Failed to submit appeal');
    const appeal = data.appeal;

    safeSupabaseSync(supabase.from('appeals').upsert([appeal]), 2000).catch(() => {});
    return appeal;
  },

  async submitReport(appId: string, reason: string, description?: string, reporterEmail?: string): Promise<ReportItem> {
    const res = await fetchWithAuth('/api/reports', {
      method: 'POST',
      body: JSON.stringify({ appId, reason, description, reporterEmail }),
    });
    const data = await parseJsonResponse<{ report: ReportItem }>(res, 'Failed to submit report');
    const report = data.report;

    safeSupabaseSync(supabase.from('reports').upsert([report]), 2000).catch(() => {});
    return report;
  },

  // -------------------------------------------------------------
  // Builds (Compilation & Artifacts)
  // -------------------------------------------------------------
  async getBuilds(projectId?: string): Promise<BuildJob[]> {
    const user = getCachedUser();
    if (!user) return [];
    if (localBuildsCache.length === 0) {
      localBuildsCache = loadLocalBuilds();
    }

    const userLocalBuilds = localBuildsCache.filter((b) => userMatchesRecord(user, b));

    let supabaseBuilds: BuildJob[] = [];
    let backendBuilds: BuildJob[] = [];
    let backendReachable = false;

    // 1. Query Supabase builds table (strictly filtered to current user)
    try {
      let query = supabase.from('builds').select('*').order('startedAt', { ascending: false });
      if (projectId) {
        query = query.eq('projectId', projectId);
      } else {
        const cleanEmail = (user.email || '').trim().toLowerCase();
        if (cleanEmail) {
          query = query.or(`userId.eq.${user.id},userEmail.eq.${cleanEmail}`);
        } else {
          query = query.eq('userId', user.id);
        }
      }
      const sbRes = await safeSupabaseSync(query, 2500);
      if (sbRes && !sbRes.error && Array.isArray(sbRes.data)) {
        supabaseBuilds = sbRes.data as BuildJob[];
      }
    } catch (err) {
      console.warn('Supabase builds query notice:', err);
    }

    // 2. Query authoritative backend builds
    try {
      const url = projectId ? `/api/builds?projectId=${encodeURIComponent(projectId)}` : '/api/builds';
      let res = await fetchWithAuth(url);
      if (res.status === 401 && (await this._refreshAuthFromSupabaseIfNeeded(res))) {
        res = await fetchWithAuth(url);
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const data = await parseJsonResponse<{ builds: BuildJob[] }>(res, 'Failed to fetch builds');
        backendBuilds = data.builds || [];
        backendReachable = true;
      }
    } catch {
      // ignore on static host
    }

    const otherLocalBuilds = localBuildsCache.filter((b) => !userMatchesRecord(user, b));

    if (backendReachable) {
      if (!projectId) {
        localBuildsCache = mergeBuildsList([backendBuilds, otherLocalBuilds]);
        persistLocalBuilds(localBuildsCache);
      } else {
        const userOtherProjectBuilds = userLocalBuilds.filter((b) => b.projectId !== projectId);
        localBuildsCache = mergeBuildsList([backendBuilds, userOtherProjectBuilds, otherLocalBuilds]);
        persistLocalBuilds(localBuildsCache);
      }
      if (backendBuilds.length > 0) {
        safeSupabaseSync(supabase.from('builds').upsert(backendBuilds), 2500).catch(() => {});
      }
      return projectId ? backendBuilds.filter((b) => b.projectId === projectId) : backendBuilds;
    }

    const mergedUserBuilds = mergeBuildsList([supabaseBuilds, userLocalBuilds]);
    localBuildsCache = mergeBuildsList([mergedUserBuilds, otherLocalBuilds]);
    persistLocalBuilds(localBuildsCache);

    if (mergedUserBuilds.length > 0) {
      safeSupabaseSync(supabase.from('builds').upsert(mergedUserBuilds), 2500).catch(() => {});
    }

    return projectId ? mergedUserBuilds.filter((b) => b.projectId === projectId) : mergedUserBuilds;
  },

  async getBuild(id: string): Promise<BuildJob> {
    // 1. Check Supabase
    try {
      const sbRes = await safeSupabaseSync(supabase.from('builds').select('*').eq('id', id).maybeSingle(), 2500);
      if (sbRes && !sbRes.error && sbRes.data) {
        return sbRes.data as BuildJob;
      }
    } catch {
      // ignore
    }

    try {
      let res = await fetchWithAuth(`/api/builds/${id}`);
      if (res.status === 401 && (await this._refreshAuthFromSupabaseIfNeeded(res))) {
        res = await fetchWithAuth(`/api/builds/${id}`);
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const data = await parseJsonResponse<{ build: BuildJob }>(res, 'Failed to fetch build status');
        return data.build;
      }
    } catch {
      // ignore on static host
    }

    const found = localBuildsCache.find((b) => b.id === id);
    if (found) return found;
    throw new Error('Build job not found');
  },

  async startBuild(projectId: string, platform?: Platform, format?: BuildFormat): Promise<BuildJob> {
    try {
      let res = await fetchWithAuth('/api/builds', {
        method: 'POST',
        body: JSON.stringify({ projectId, platform, format }),
      });
      if (res.status === 401 && (await this._refreshAuthFromSupabaseIfNeeded(res))) {
        res = await fetchWithAuth('/api/builds', {
          method: 'POST',
          body: JSON.stringify({ projectId, platform, format }),
        });
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        const data = await parseJsonResponse<{ build: BuildJob }>(res, 'Failed to start build job');
        const build = data.build;
        localBuildsCache = [build, ...localBuildsCache.filter((b) => b.id !== build.id)];
        persistLocalBuilds(localBuildsCache);

        // Non-blocking sync build record to Supabase
        safeSupabaseSync(supabase.from('builds').upsert([build]), 2500).catch(() => {});

        return build;
      }
      const rawText = await res.text();
      if (!isBackendUnavailable(res, rawText)) {
        try {
          const parsed = JSON.parse(rawText);
          throw new Error(parsed.error || parsed.message || 'Failed to start build job');
        } catch (parseErr: any) {
          if (parseErr instanceof SyntaxError) {
            throw new Error(`Failed to start build job (HTTP ${res.status})`);
          }
          throw parseErr;
        }
      }
    } catch (err: any) {
      if (isAbortError(err)) {
        throw new Error('Starting build job timed out. Please try again.');
      }
      if (!isActualNetworkError(err) && !(err instanceof SyntaxError)) throw err;
    }

    // Static Netlify fallback: create completed build record with artifacts compatible with packageDownloader
    const project = await this.getProject(projectId);
    const user = getCachedUser();
    const targetPlatform = platform || project.targetPlatform || 'both';
    const targetFormat = format || (targetPlatform === 'ios' ? 'ios_project' : project.androidConfig?.format || 'apk');
    const safeName = (project.appName || 'app').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const version = project.androidConfig?.versionName || project.iosConfig?.version || '1.0.0';
    const buildId = `build_${Date.now()}`;
    const now = new Date().toISOString();

    const artifacts: BuildJob['artifacts'] = [];
    if (targetPlatform === 'android' || targetPlatform === 'both') {
      if (targetFormat === 'apk' || targetFormat === 'both') {
        artifacts.push({
          id: `art_apk_${Date.now()}`,
          name: `${safeName}-v${version}.apk`,
          type: 'apk',
          sizeBytes: 1850000,
          downloadUrl: '',
        });
      }
      if (targetFormat === 'aab' || targetFormat === 'both') {
        artifacts.push({
          id: `art_aab_${Date.now()}`,
          name: `${safeName}-v${version}.aab`,
          type: 'aab',
          sizeBytes: 1790000,
          downloadUrl: '',
        });
      }
    }
    if (targetPlatform === 'ios' || targetPlatform === 'both') {
      artifacts.push({
        id: `art_ios_${Date.now()}`,
        name: `${safeName}-iOS-Xcode-v${version}.zip`,
        type: 'ios_project',
        sizeBytes: 940000,
        downloadUrl: '',
      });
    }
    artifacts.push({
      id: `art_src_${Date.now()}`,
      name: `${safeName}-native-source.zip`,
      type: 'source_zip',
      sizeBytes: 620000,
      downloadUrl: '',
    });

    const build: BuildJob = {
      id: buildId,
      projectId: project.id,
      appName: project.appName,
      userId: project.userId || user?.id || 'usr_local',
      userEmail: user?.email,
      platform: targetPlatform,
      format: targetFormat,
      version,
      status: 'completed',
      progress: 100,
      currentStepText: 'Build ready for download',
      startedAt: now,
      completedAt: now,
      durationSeconds: 1,
      logs: [
        { timestamp: now, level: 'info', message: `Initialized ${project.appName} (${targetPlatform})` },
        { timestamp: now, level: 'success', message: 'Native WebView wrapper & package manifests assembled.' },
      ],
      artifacts,
    };

    localBuildsCache = [build, ...localBuildsCache];
    persistLocalBuilds(localBuildsCache);
    localProjectsCache = localProjectsCache.map((p) =>
      p.id === project.id ? { ...p, status: 'build_successful', lastBuildId: build.id, lastModified: now } : p
    );
    persistLocalProjects(localProjectsCache);

    safeSupabaseSync(supabase.from('builds').upsert([build]), 2500).catch(() => {});
    safeSupabaseSync(
      supabase
        .from('projects')
        .update({ status: 'build_successful', lastBuildId: build.id, lastModified: now })
        .eq('id', project.id),
      2500
    ).catch(() => {});

    return build;
  },

  // -------------------------------------------------------------
  // Public & User Data
  // -------------------------------------------------------------
  async getNotifications(): Promise<NotificationItem[]> {
    const user = getCachedUser();
    try {
      let query = supabase.from('notifications').select('*').order('createdAt', { ascending: false });
      if (user) {
        query = query.eq('userId', user.id);
      }
      const { data, error } = await query;
      if (!error && Array.isArray(data) && data.length > 0) {
        return data as NotificationItem[];
      }
    } catch {
      // ignore
    }

    try {
      const res = await fetchWithAuth('/api/notifications');
      if (!res.ok) return [];
      const data = await parseJsonResponse<{ notifications: NotificationItem[] }>(res, 'Failed to fetch notifications');
      return data.notifications || [];
    } catch {
      return [];
    }
  },

  async markNotificationsRead(): Promise<void> {
    const user = getCachedUser();
    if (user) {
      try {
        await supabase.from('notifications').update({ read: true }).eq('userId', user.id);
      } catch {
        // ignore
      }
    }
    try {
      await fetchWithAuth('/api/notifications/mark-read', { method: 'POST' });
    } catch {
      // ignore
    }
  },

  async clearNotifications(): Promise<void> {
    const user = getCachedUser();
    if (user) {
      try {
        await supabase.from('notifications').delete().eq('userId', user.id);
      } catch {
        // ignore
      }
    }
    try {
      await fetchWithAuth('/api/notifications/clear', { method: 'POST' });
    } catch {
      // ignore
    }
  },

  async getActiveAnnouncements(): Promise<Announcement[]> {
    try {
      const res = await fetch(apiUrl('/api/announcements'));
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !ct.includes('text/html')) {
        const data = await parseJsonResponse<{ announcements: Announcement[] }>(res, 'Failed to fetch announcements');
        return data.announcements || [];
      }
    } catch {
      // ignore
    }

    try {
      const { data, error } = await supabase
        .from('announcements')
        .select('*')
        .eq('isActive', true)
        .order('createdAt', { ascending: false });
      if (!error && Array.isArray(data)) {
        return data as Announcement[];
      }
    } catch {
      // ignore
    }

    return [];
  },

  async getPublicSettings(): Promise<any> {
    try {
      const res = await fetch(apiUrl('/api/settings'));
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !ct.includes('text/html')) {
        return await parseJsonResponse(res, 'Failed to load settings');
      }
    } catch {
      // ignore
    }

    try {
      const { data, error } = await supabase.from('platform_settings').select('*').limit(1).maybeSingle();
      if (!error && data?.settings) {
        return data.settings;
      }
    } catch {
      // ignore
    }

    return null;
  },

  async getPublicContent(): Promise<WebsiteContent | null> {
    try {
      const res = await fetch(apiUrl('/api/content'));
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !ct.includes('text/html')) {
        const data = await parseJsonResponse<{ content: WebsiteContent }>(res, 'Failed to load content');
        return data.content;
      }
    } catch {
      // ignore
    }

    try {
      const { data, error } = await supabase.from('website_content').select('*').limit(1).maybeSingle();
      if (!error && data?.content) {
        return data.content as WebsiteContent;
      }
    } catch {
      // ignore
    }

    return null;
  },

  // User Account Warnings (Popup warnings issued by Admins)
  async getMyWarnings(): Promise<UserWarning[]> {
    try {
      const res = await this._fetchWithAuthRetry('/api/warnings');
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || contentType.includes('text/html')) return [];
      const data = await parseJsonResponse<{ warnings: UserWarning[] }>(res, 'Failed to fetch account warnings');
      return data.warnings || [];
    } catch {
      return [];
    }
  },

  async acknowledgeWarning(warningId: string): Promise<UserWarning | null> {
    const res = await this._fetchWithAuthRetry(`/api/warnings/${encodeURIComponent(warningId)}/acknowledge`, {
      method: 'POST',
    });
    const data = await parseJsonResponse<{ ok: boolean; warning: UserWarning }>(res, 'Failed to acknowledge warning');
    return data.warning || null;
  },

  // -------------------------------------------------------------
  // Comprehensive Admin Console Endpoints (/api/admin/*)
  // -------------------------------------------------------------
  async getAdminDashboard(): Promise<AdminStats> {
    const res = await this._fetchWithAuthRetry('/api/admin/dashboard');
    const data = await parseJsonResponse<{ stats: AdminStats }>(res, 'Failed to fetch admin dashboard metrics');
    return data.stats;
  },

  // Users
  async getAdminUsers(): Promise<(UserProfile & { appCount: number; buildCount: number })[]> {
    const res = await this._fetchWithAuthRetry('/api/admin/users');
    const data = await parseJsonResponse<{ users: (UserProfile & { appCount: number; buildCount: number })[] }>(
      res,
      'Failed to fetch admin users list'
    );
    return data.users || [];
  },

  async createAdminUser(user: { name: string; email: string; role: string; plan: string }): Promise<UserProfile> {
    const res = await this._fetchWithAuthRetry('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(user),
    });
    const data = await parseJsonResponse<{ user: UserProfile }>(res, 'Failed to create user');
    safeSupabaseSync(supabase.from('profiles').upsert([data.user]), 2000).catch(() => {});
    return data.user;
  },

  async updateAdminUserStatus(userId: string, status: string, reason?: string): Promise<void> {
    const res = await this._fetchWithAuthRetry(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status, reason }),
    });
    await parseJsonResponse(res, 'Failed to update user status');
    safeSupabaseSync(supabase.from('profiles').update({ status }).eq('id', userId), 2000).catch(() => {});
  },

  async deleteAdminUser(userId: string, reason?: string): Promise<void> {
    const res = await this._fetchWithAuthRetry(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      body: JSON.stringify({ reason }),
    });
    await parseJsonResponse(res, 'Failed to delete user');
    safeSupabaseSync(supabase.from('profiles').delete().eq('id', userId), 2000).catch(() => {});
  },

  async addUserInternalNote(userId: string, note: string): Promise<InternalAdminNote[]> {
    const res = await this._fetchWithAuthRetry(`/api/admin/users/${encodeURIComponent(userId)}/notes`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
    const data = await parseJsonResponse<{ ok: boolean; notes?: InternalAdminNote[] }>(res, 'Failed to add note');
    return data.notes || [];
  },

  async warnUser(
    userId: string,
    payload: {
      title: string;
      message: string;
      severity?: 'warning' | 'critical';
      appId?: string;
      appName?: string;
    }
  ): Promise<UserWarning> {
    const res = await this._fetchWithAuthRetry(`/api/admin/users/${encodeURIComponent(userId)}/warn`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse<{ ok: boolean; warning: UserWarning }>(res, 'Failed to send user warning');
    return data.warning;
  },

  // Apps & Moderation
  async getAdminApps(): Promise<AppProject[]> {
    const res = await this._fetchWithAuthRetry('/api/admin/apps');
    const data = await parseJsonResponse<{ apps: AppProject[] }>(res, 'Failed to fetch platform apps');
    return data.apps || [];
  },

  async reviewApp(
    id: string,
    action: 'approve' | 'reject' | 'request_changes' | 'suspend' | 'disable',
    category?: string,
    reason?: string,
    note?: string
  ): Promise<AppProject> {
    const res = await this._fetchWithAuthRetry(`/api/admin/apps/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: JSON.stringify({ action, category, reason, note }),
    });
    const data = await parseJsonResponse<{ project: AppProject }>(res, 'Failed to review application');
    safeSupabaseSync(supabase.from('projects').upsert([data.project]), 2000).catch(() => {});
    return data.project;
  },

  async adminDeleteApp(id: string, reason?: string): Promise<void> {
    const res = await this._fetchWithAuthRetry(`/api/admin/apps/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      body: JSON.stringify({ reason }),
    });
    await parseJsonResponse(res, 'Failed to delete application');
    localProjectsCache = localProjectsCache.filter((p) => p.id !== id);
    persistLocalProjects(localProjectsCache);
    localBuildsCache = localBuildsCache.filter((b) => b.projectId !== id);
    persistLocalBuilds(localBuildsCache);
    safeSupabaseSync(supabase.from('projects').delete().eq('id', id), 2000).catch(() => {});
  },

  async addAppInternalNote(id: string, note: string): Promise<void> {
    const res = await this._fetchWithAuthRetry(`/api/admin/apps/${encodeURIComponent(id)}/notes`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
    await parseJsonResponse(res, 'Failed to record internal note');
  },

  // Reports
  async getAdminReports(): Promise<ReportItem[]> {
    const res = await this._fetchWithAuthRetry('/api/admin/reports');
    const data = await parseJsonResponse<{ reports: ReportItem[] }>(res, 'Failed to fetch reports');
    return data.reports || [];
  },

  async updateReportStatus(id: string, status: ReportItem['status'], resolutionNote?: string): Promise<ReportItem> {
    const res = await this._fetchWithAuthRetry(`/api/admin/reports/${encodeURIComponent(id)}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status, resolutionNote }),
    });
    const data = await parseJsonResponse<{ report: ReportItem }>(res, 'Failed to update report status');
    safeSupabaseSync(supabase.from('reports').upsert([data.report]), 2000).catch(() => {});
    return data.report;
  },

  // Appeals
  async getAdminAppeals(): Promise<AppAppeal[]> {
    const res = await this._fetchWithAuthRetry('/api/admin/appeals');
    const data = await parseJsonResponse<{ appeals: AppAppeal[] }>(res, 'Failed to fetch appeals');
    return data.appeals || [];
  },

  async resolveAppeal(id: string, status: 'approved' | 'rejected', adminResponse?: string): Promise<AppAppeal> {
    const res = await this._fetchWithAuthRetry(`/api/admin/appeals/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ status, adminResponse }),
    });
    const data = await parseJsonResponse<{ appeal: AppAppeal }>(res, 'Failed to resolve appeal');
    safeSupabaseSync(supabase.from('appeals').upsert([data.appeal]), 2000).catch(() => {});
    return data.appeal;
  },

  // Builds Monitor
  async getAdminBuilds(): Promise<BuildJob[]> {
    const res = await this._fetchWithAuthRetry('/api/admin/builds');
    const data = await parseJsonResponse<{ builds: BuildJob[] }>(res, 'Failed to fetch build jobs');
    return data.builds || [];
  },

  async cancelAdminBuild(id: string, reason?: string): Promise<void> {
    const res = await this._fetchWithAuthRetry(`/api/admin/builds/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    await parseJsonResponse(res, 'Failed to cancel build');
  },

  async retryAdminBuild(id: string): Promise<void> {
    const res = await this._fetchWithAuthRetry(`/api/admin/builds/${encodeURIComponent(id)}/retry`, {
      method: 'POST',
    });
    await parseJsonResponse(res, 'Failed to retry build');
  },

  // Website Content
  async getAdminContent(): Promise<WebsiteContent> {
    const res = await this._fetchWithAuthRetry('/api/admin/content');
    const data = await parseJsonResponse<{ content: WebsiteContent }>(res, 'Failed to fetch content');
    return data.content;
  },

  async updateAdminContent(content: Partial<WebsiteContent>): Promise<void> {
    const res = await this._fetchWithAuthRetry('/api/admin/content', {
      method: 'PUT',
      body: JSON.stringify(content),
    });
    await parseJsonResponse(res, 'Failed to update website content');
    safeSupabaseSync(supabase.from('website_content').upsert([{ id: 'default', content, updatedAt: new Date().toISOString() }]), 2000).catch(() => {});
  },

  // Platform Settings
  async getAdminSettings(): Promise<PlatformSettings> {
    const res = await this._fetchWithAuthRetry('/api/admin/settings');
    const data = await parseJsonResponse<{ settings: PlatformSettings }>(res, 'Failed to fetch platform settings');
    return data.settings;
  },

  async updateAdminSettings(settings: Partial<PlatformSettings>): Promise<void> {
    const res = await this._fetchWithAuthRetry('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
    await parseJsonResponse(res, 'Failed to update platform settings');
    safeSupabaseSync(supabase.from('platform_settings').upsert([{ id: 'default', settings, updatedAt: new Date().toISOString() }]), 2000).catch(() => {});
  },

  // Announcements
  async getAdminAnnouncements(): Promise<Announcement[]> {
    const res = await this._fetchWithAuthRetry('/api/admin/announcements');
    const data = await parseJsonResponse<{ announcements: Announcement[] }>(res, 'Failed to fetch announcements');
    return data.announcements || [];
  },

  async createAnnouncement(announcement: Partial<Announcement>): Promise<Announcement> {
    const res = await this._fetchWithAuthRetry('/api/admin/announcements', {
      method: 'POST',
      body: JSON.stringify(announcement),
    });
    const data = await parseJsonResponse<{ announcement: Announcement }>(res, 'Failed to create announcement');
    safeSupabaseSync(supabase.from('announcements').upsert([data.announcement]), 2000).catch(() => {});
    return data.announcement;
  },

  async deleteAnnouncement(id: string): Promise<void> {
    const res = await this._fetchWithAuthRetry(`/api/admin/announcements/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    await parseJsonResponse(res, 'Failed to delete announcement');
    safeSupabaseSync(supabase.from('announcements').delete().eq('id', id), 2000).catch(() => {});
  },

  // Security
  async getAdminSecurityEvents(): Promise<SecurityEvent[]> {
    const res = await this._fetchWithAuthRetry('/api/admin/security');
    const data = await parseJsonResponse<{ events: SecurityEvent[] }>(res, 'Failed to fetch security events');
    return data.events || [];
  },

  async resolveSecurityEvent(id: string): Promise<void> {
    const res = await this._fetchWithAuthRetry(`/api/admin/security/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
    });
    await parseJsonResponse(res, 'Failed to resolve security event');
    safeSupabaseSync(supabase.from('security_events').update({ resolved: true }).eq('id', id), 2000).catch(() => {});
  },

  // Audit Logs
  async getAdminAuditLogs(): Promise<AuditLog[]> {
    const res = await this._fetchWithAuthRetry('/api/admin/audit-logs');
    const data = await parseJsonResponse<{ auditLogs: AuditLog[] }>(res, 'Failed to fetch audit logs');
    return data.auditLogs || [];
  },

  // Admin Users Management (SUPER_ADMIN)
  async getAdminAdmins(): Promise<UserProfile[]> {
    const res = await this._fetchWithAuthRetry('/api/admin/admin-users');
    const data = await parseJsonResponse<{ admins: UserProfile[] }>(res, 'Failed to fetch admin accounts');
    return data.admins || [];
  },

  async createAdminAccount(adminData: { name: string; email: string; role: string; password?: string }): Promise<UserProfile> {
    const res = await this._fetchWithAuthRetry('/api/admin/admin-users', {
      method: 'POST',
      body: JSON.stringify(adminData),
    });
    const data = await parseJsonResponse<{ admin: UserProfile }>(res, 'Failed to create admin');
    return data.admin;
  },

  async updateAdminAccount(id: string, updates: { role?: string; status?: string }): Promise<void> {
    const res = await this._fetchWithAuthRetry(`/api/admin/admin-users/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
    await parseJsonResponse(res, 'Failed to update admin account');
  },

  // System Health
  async getAdminSystemHealth(): Promise<SystemServiceHealth[]> {
    const res = await this._fetchWithAuthRetry('/api/admin/system-health');
    const data = await parseJsonResponse<{ services: SystemServiceHealth[] }>(res, 'Failed to fetch system health status');
    return data.services || [];
  },

  // Global Search
  async adminGlobalSearch(q: string): Promise<{ type: string; id: string; title: string; subtitle: string }[]> {
    try {
      const res = await this._fetchWithAuthRetry(`/api/admin/search?q=${encodeURIComponent(q)}`);
      if (!res.ok) return [];
      const data = await parseJsonResponse<{ results: { type: string; id: string; title: string; subtitle: string }[] }>(res, 'Search failed');
      return data.results || [];
    } catch {
      return [];
    }
  },

  // APK Diagnostic Inspector
  async inspectApk(base64: string): Promise<{
    validZip: boolean;
    entryCount: number;
    hasBinaryManifest: boolean;
    hasResourcesArsc: boolean;
    hasValidDex: boolean;
    hasV1Signature: boolean;
    hasV2Signature: boolean;
    hasV3Signature: boolean;
    isZipAligned: boolean;
    issues: string[];
  }> {
    const res = await fetch('/api/apk/inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      credentials: 'include',
      body: JSON.stringify({ base64 }),
    });
    const data = await parseJsonResponse<{ report: any }>(res, 'Failed to inspect APK');
    return data.report;
  },

  getCachedUser(): UserProfile | null {
    return getCachedUser();
  },
};
