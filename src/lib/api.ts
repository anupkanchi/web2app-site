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
} from '../types';
import { supabase, SUPABASE_PROJECT_ID, SUPABASE_URL, SUPABASE_CONFIG, testSupabaseConnection } from './supabase';

let memoryToken: string | null = null;
let memoryUser: UserProfile | null = null;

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

async function fetchWithAuth(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  return await fetch(url, { ...options, headers, credentials: 'include' });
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
    msg.includes('relation') && msg.includes('does not exist')
  );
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
      const res = await fetch(`/api/auth/provider-status?provider=${encodeURIComponent(provider)}`);
      if (res.ok) {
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
        'Google Sign-In is not enabled yet in your Supabase project (gkmhmuaoztrnqgjjtzsj). Please enable Google in your Supabase Dashboard > Authentication > Providers.'
      );
      err.isProviderDisabled = true;
      err.dashboardUrl = status.dashboardUrl || 'https://supabase.com/dashboard/project/gkmhmuaoztrnqgjjtzsj/auth/providers';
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
          'Google Sign-In is not enabled in your Supabase project. Please enable Google in Supabase Dashboard > Authentication > Providers.'
        );
        err.isProviderDisabled = true;
        err.dashboardUrl = 'https://supabase.com/dashboard/project/gkmhmuaoztrnqgjjtzsj/auth/providers';
        throw err;
      }
      throw new Error(error.message || 'Failed to initiate Google sign-in with Supabase');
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
    const res = await fetch('/api/auth/login', {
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

    const res = await fetch('/api/auth/supabase-sync', {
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
  },

  async login(
    email: string,
    password: string,
    twoFactorCode?: string
  ): Promise<{ token: string; user: UserProfile; requiresVerification?: boolean; simulatedCode?: string }> {
    const cleanEmail = email.trim().toLowerCase();

    // 1. Authenticate with Supabase Auth in parallel/first
    let supabaseUser: any = null;
    let supabaseToken: string | null = null;
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: password,
      });
      if (!error && data?.user) {
        supabaseUser = data.user;
        supabaseToken = data.session?.access_token || null;
      }
    } catch (e) {
      console.warn('Supabase auth sign-in notice:', e);
    }

    // 2. Call backend login endpoint
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
        body: JSON.stringify({ email: cleanEmail, password, twoFactorCode, supabaseToken }),
      });

      if (res.ok) {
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
        }
        return data;
      }

      // If backend returned error response, extract error message
      const errorText = await res.text();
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

      // If Supabase authenticated successfully, sync with backend
      if (supabaseUser) {
        const syncData = await this.syncSupabaseUser(supabaseUser, supabaseToken || undefined);
        return { token: syncData.token, user: syncData.user };
      }

      throw new Error(errorMsg);
    } catch (err: any) {
      if (err.requiresVerification) throw err;
      if (supabaseUser) {
        const syncData = await this.syncSupabaseUser(supabaseUser, supabaseToken || undefined);
        return { token: syncData.token, user: syncData.user };
      }
      throw err;
    }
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
    // 1. Attempt Supabase Auth registration
    try {
      await supabase.auth.signUp({
        email: email.trim(),
        password: password,
        options: {
          data: { name: name.trim() },
        },
      });
    } catch (e) {
      console.warn('Supabase auth signup notice:', e);
    }

    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      credentials: 'include',
      body: JSON.stringify({ name, email, password, confirmPassword }),
    });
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
  },

  async verifyEmail(email: string, code: string): Promise<{ token: string; user: UserProfile; message: string }> {
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = code.trim();

    // 1. Attempt Supabase Auth OTP verification
    let supabaseSession: any = null;
    let supabaseUser: any = null;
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
        }
      }
    } catch (e) {
      console.warn('Supabase client verifyOtp notice:', e);
    }

    // 2. Call backend verification endpoint
    const res = await fetch('/api/auth/verify-email', {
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
    const data = await parseJsonResponse<{ token: string; user: UserProfile; message: string }>(
      res,
      'Verification failed'
    );
    if (data.token) {
      setStoredToken(data.token);
    }
    if (data.user) {
      setCachedUser(data.user);
    }
    return data;
  },

  async resendVerification(email: string): Promise<{ ok: boolean; message: string; simulatedCode?: string }> {
    try {
      await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
      });
    } catch (e) {
      console.warn('Supabase resend signup notice:', e);
    }
    const res = await fetch('/api/auth/resend-verification', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      credentials: 'include',
      body: JSON.stringify({ email: email.trim() }),
    });
    return await parseJsonResponse<{ ok: boolean; message: string; simulatedCode?: string }>(
      res,
      'Failed to resend verification code'
    );
  },

  async forgotPassword(
    email: string
  ): Promise<{ ok: boolean; message: string; simulatedCode?: string; email: string }> {
    try {
      await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/#reset-password`,
      });
    } catch (e) {
      console.warn('Supabase reset password email notice:', e);
    }
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      credentials: 'include',
      body: JSON.stringify({ email: email.trim() }),
    });
    return await parseJsonResponse<{ ok: boolean; message: string; simulatedCode?: string; email: string }>(
      res,
      'Failed to send password recovery email'
    );
  },

  async resetPassword(
    email: string,
    code: string,
    newPassword: string,
    confirmNewPassword: string
  ): Promise<{ token: string; user: UserProfile; message: string }> {
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      credentials: 'include',
      body: JSON.stringify({ email, code, newPassword, confirmNewPassword }),
    });
    const data = await parseJsonResponse<{ token: string; user: UserProfile; message: string }>(
      res,
      'Failed to reset password'
    );
    setStoredToken(data.token);
    setCachedUser(data.user);
    return data;
  },

  async getCurrentUser(): Promise<UserProfile | null> {
    try {
      const res = await fetchWithAuth('/api/auth/me');
      if (!res.ok) {
        clearStoredToken();
        return null;
      }
      const data = await parseJsonResponse<{ user: UserProfile }>(res, 'Session expired');
      setCachedUser(data.user);
      return data.user;
    } catch {
      return null;
    }
  },

  async logout(): Promise<void> {
    try {
      await supabase.auth.signOut();
    } catch {
      // ignore
    }
    try {
      await fetchWithAuth('/api/auth/logout', { method: 'POST' });
    } finally {
      clearStoredToken();
    }
  },

  // -------------------------------------------------------------
  // Validation
  // -------------------------------------------------------------
  async validateUrl(url: string): Promise<UrlValidationResult> {
    try {
      const res = await fetch('/api/validate-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      if (!res.ok) {
        return {
          ok: false,
          statusCode: 0,
          canEmbed: false,
          warning: 'Could not contact server to validate website',
          isHttps: url.toLowerCase().startsWith('https://'),
        };
      }
      return await parseJsonResponse<UrlValidationResult>(res, 'Failed to validate URL');
    } catch {
      return {
        ok: false,
        statusCode: 0,
        canEmbed: false,
        warning: 'Website validation service unavailable',
        isHttps: url.toLowerCase().startsWith('https://'),
      };
    }
  },

  // -------------------------------------------------------------
  // User Projects with Supabase Queries & Storage
  // -------------------------------------------------------------
  async getProjects(): Promise<AppProject[]> {
    const user = getCachedUser();

    // 1. Query Supabase directly
    try {
      let query = supabase.from('projects').select('*').order('lastModified', { ascending: false });
      if (user && user.role !== 'admin' && user.role !== 'super_admin') {
        query = query.eq('userId', user.id);
      }
      const { data, error } = await query;
      if (!error && Array.isArray(data) && data.length > 0) {
        return data as AppProject[];
      }
      if (error && !isTableMissingError(error)) {
        console.warn('Supabase projects query notice:', error.message);
      }
    } catch (err) {
      console.warn('Supabase query error, falling back to backend API:', err);
    }

    // 2. Seamlessly query backend / local store
    const res = await fetchWithAuth('/api/projects');
    const backendData = await parseJsonResponse<{ projects: AppProject[] }>(res, 'Failed to fetch projects');
    const projects = backendData.projects || [];

    // 3. Try to sync projects into Supabase in background
    if (projects.length > 0) {
      Promise.resolve(supabase.from('projects').upsert(projects)).catch(() => {});
    }

    return projects;
  },

  async getProject(id: string): Promise<AppProject> {
    // 1. Query Supabase
    try {
      const { data, error } = await supabase.from('projects').select('*').eq('id', id).maybeSingle();
      if (!error && data) {
        return data as AppProject;
      }
    } catch (err) {
      console.warn('Supabase getProject notice:', err);
    }

    // 2. Query backend
    const res = await fetchWithAuth(`/api/projects/${id}`);
    const resData = await parseJsonResponse<{ project: AppProject }>(res, 'Project not found');
    return resData.project;
  },

  async createProject(project: Partial<AppProject>): Promise<AppProject> {
    // 1. Submit to backend API which generates standard packaging configs
    const res = await fetchWithAuth('/api/projects', {
      method: 'POST',
      body: JSON.stringify(project),
    });
    const data = await parseJsonResponse<{ project: AppProject }>(res, 'Failed to create project');
    const created = data.project;

    // 2. Persist to Supabase database
    try {
      const { error } = await supabase.from('projects').upsert([created]);
      if (error) {
        console.warn('Supabase project upsert notice:', error.message);
      } else {
        console.info(`Project ${created.id} synced to Supabase (${SUPABASE_PROJECT_ID})`);
      }
    } catch (err) {
      console.warn('Supabase sync notice:', err);
    }

    return created;
  },

  async updateProject(id: string, updates: Partial<AppProject>): Promise<AppProject> {
    // 1. Update on Supabase
    try {
      await supabase
        .from('projects')
        .update({
          ...updates,
          lastModified: new Date().toISOString(),
        })
        .eq('id', id);
    } catch (err) {
      console.warn('Supabase update notice:', err);
    }

    // 2. Update backend API
    const res = await fetchWithAuth(`/api/projects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
    const data = await parseJsonResponse<{ project: AppProject }>(res, 'Failed to update project');
    return data.project;
  },

  async deleteProject(id: string): Promise<void> {
    // 1. Delete from Supabase
    try {
      await supabase.from('projects').delete().eq('id', id);
    } catch (err) {
      console.warn('Supabase delete notice:', err);
    }

    // 2. Delete on backend
    const res = await fetchWithAuth(`/api/projects/${id}`, {
      method: 'DELETE',
    });
    await parseJsonResponse<{ success: boolean }>(res, 'Failed to delete project');
  },

  async duplicateProject(id: string): Promise<AppProject> {
    const res = await fetchWithAuth(`/api/projects/${id}/duplicate`, {
      method: 'POST',
    });
    const data = await parseJsonResponse<{ project: AppProject }>(res, 'Failed to duplicate project');
    const dup = data.project;

    // Sync to Supabase
    try {
      await supabase.from('projects').upsert([dup]);
    } catch (err) {
      console.warn('Supabase duplicate sync notice:', err);
    }

    return dup;
  },

  // User Appeals & Reports
  async submitAppeal(appId: string, reason: string, additionalInfo?: string): Promise<AppAppeal> {
    const res = await fetchWithAuth('/api/appeals', {
      method: 'POST',
      body: JSON.stringify({ appId, reason, additionalInfo }),
    });
    const data = await parseJsonResponse<{ appeal: AppAppeal }>(res, 'Failed to submit appeal');
    const appeal = data.appeal;

    try {
      await supabase.from('appeals').upsert([appeal]);
    } catch {
      // ignore
    }
    return appeal;
  },

  async submitReport(appId: string, reason: string, description?: string, reporterEmail?: string): Promise<ReportItem> {
    const res = await fetchWithAuth('/api/reports', {
      method: 'POST',
      body: JSON.stringify({ appId, reason, description, reporterEmail }),
    });
    const data = await parseJsonResponse<{ report: ReportItem }>(res, 'Failed to submit report');
    const report = data.report;

    try {
      await supabase.from('reports').upsert([report]);
    } catch {
      // ignore
    }
    return report;
  },

  // -------------------------------------------------------------
  // Builds (Compilation & Artifacts)
  // -------------------------------------------------------------
  async getBuilds(projectId?: string): Promise<BuildJob[]> {
    // 1. Query Supabase builds table
    try {
      let query = supabase.from('builds').select('*').order('startedAt', { ascending: false });
      if (projectId) {
        query = query.eq('projectId', projectId);
      }
      const { data, error } = await query;
      if (!error && Array.isArray(data) && data.length > 0) {
        return data as BuildJob[];
      }
    } catch (err) {
      console.warn('Supabase builds query notice:', err);
    }

    // 2. Query backend builds
    const url = projectId ? `/api/builds?projectId=${encodeURIComponent(projectId)}` : '/api/builds';
    const res = await fetchWithAuth(url);
    const data = await parseJsonResponse<{ builds: BuildJob[] }>(res, 'Failed to fetch builds');
    const builds = data.builds || [];

    if (builds.length > 0) {
      Promise.resolve(supabase.from('builds').upsert(builds)).catch(() => {});
    }

    return builds;
  },

  async getBuild(id: string): Promise<BuildJob> {
    // 1. Check Supabase
    try {
      const { data, error } = await supabase.from('builds').select('*').eq('id', id).maybeSingle();
      if (!error && data) {
        return data as BuildJob;
      }
    } catch {
      // ignore
    }

    const res = await fetchWithAuth(`/api/builds/${id}`);
    const data = await parseJsonResponse<{ build: BuildJob }>(res, 'Failed to fetch build status');
    return data.build;
  },

  async startBuild(projectId: string, platform?: Platform, format?: BuildFormat): Promise<BuildJob> {
    const res = await fetchWithAuth('/api/builds', {
      method: 'POST',
      body: JSON.stringify({ projectId, platform, format }),
    });
    const data = await parseJsonResponse<{ build: BuildJob }>(res, 'Failed to start build job');
    const build = data.build;

    // Sync build record to Supabase
    try {
      await supabase.from('builds').upsert([build]);
    } catch (err) {
      console.warn('Supabase build sync notice:', err);
    }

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
    // 1. Query Supabase announcements
    try {
      const { data, error } = await supabase
        .from('announcements')
        .select('*')
        .eq('isActive', true)
        .order('createdAt', { ascending: false });
      if (!error && Array.isArray(data) && data.length > 0) {
        return data as Announcement[];
      }
    } catch {
      // ignore
    }

    try {
      const res = await fetch('/api/announcements');
      if (!res.ok) return [];
      const data = await parseJsonResponse<{ announcements: Announcement[] }>(res, 'Failed to fetch announcements');
      return data.announcements || [];
    } catch {
      return [];
    }
  },

  async getPublicSettings(): Promise<any> {
    try {
      const { data, error } = await supabase.from('platform_settings').select('*').limit(1).maybeSingle();
      if (!error && data?.settings) {
        return data.settings;
      }
    } catch {
      // ignore
    }

    try {
      const res = await fetch('/api/settings');
      if (!res.ok) return null;
      return await parseJsonResponse(res, 'Failed to load settings');
    } catch {
      return null;
    }
  },

  async getPublicContent(): Promise<WebsiteContent | null> {
    try {
      const { data, error } = await supabase.from('website_content').select('*').limit(1).maybeSingle();
      if (!error && data?.content) {
        return data.content as WebsiteContent;
      }
    } catch {
      // ignore
    }

    try {
      const res = await fetch('/api/content');
      if (!res.ok) return null;
      const data = await parseJsonResponse<{ content: WebsiteContent }>(res, 'Failed to load content');
      return data.content;
    } catch {
      return null;
    }
  },

  // -------------------------------------------------------------
  // Comprehensive Admin Console Endpoints (/api/admin/*)
  // -------------------------------------------------------------
  async getAdminDashboard(): Promise<AdminStats> {
    const res = await fetchWithAuth('/api/admin/dashboard');
    const data = await parseJsonResponse<{ stats: AdminStats }>(res, 'Failed to fetch admin dashboard metrics');
    return data.stats;
  },

  // Users
  async getAdminUsers(): Promise<(UserProfile & { appCount: number; buildCount: number })[]> {
    const res = await fetchWithAuth('/api/admin/users');
    const data = await parseJsonResponse<{ users: (UserProfile & { appCount: number; buildCount: number })[] }>(
      res,
      'Failed to fetch admin users list'
    );
    return data.users || [];
  },

  async createAdminUser(user: { name: string; email: string; role: string; plan: string }): Promise<UserProfile> {
    const res = await fetchWithAuth('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(user),
    });
    const data = await parseJsonResponse<{ user: UserProfile }>(res, 'Failed to create user');
    try {
      await supabase.from('profiles').upsert([data.user]);
    } catch {
      // ignore
    }
    return data.user;
  },

  async updateAdminUserStatus(userId: string, status: string, reason?: string): Promise<void> {
    const res = await fetchWithAuth(`/api/admin/users/${userId}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status, reason }),
    });
    await parseJsonResponse(res, 'Failed to update user status');
    try {
      await supabase.from('profiles').update({ status }).eq('id', userId);
    } catch {
      // ignore
    }
  },

  async deleteAdminUser(userId: string, reason?: string): Promise<void> {
    const res = await fetchWithAuth(`/api/admin/users/${userId}`, {
      method: 'DELETE',
      body: JSON.stringify({ reason }),
    });
    await parseJsonResponse(res, 'Failed to delete user');
    try {
      await supabase.from('profiles').delete().eq('id', userId);
    } catch {
      // ignore
    }
  },

  async addUserInternalNote(userId: string, note: string): Promise<void> {
    const res = await fetchWithAuth(`/api/admin/users/${userId}/notes`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
    await parseJsonResponse(res, 'Failed to add note');
  },

  // Apps & Moderation
  async getAdminApps(): Promise<AppProject[]> {
    try {
      const { data, error } = await supabase.from('projects').select('*').order('lastModified', { ascending: false });
      if (!error && Array.isArray(data) && data.length > 0) {
        return data as AppProject[];
      }
    } catch {
      // ignore
    }

    const res = await fetchWithAuth('/api/admin/apps');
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
    const res = await fetchWithAuth(`/api/admin/apps/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ action, category, reason, note }),
    });
    const data = await parseJsonResponse<{ project: AppProject }>(res, 'Failed to review application');
    try {
      await supabase.from('projects').upsert([data.project]);
    } catch {
      // ignore
    }
    return data.project;
  },

  async adminDeleteApp(id: string, reason?: string): Promise<void> {
    try {
      await supabase.from('projects').delete().eq('id', id);
    } catch {
      // ignore
    }

    const res = await fetchWithAuth(`/api/admin/apps/${id}`, {
      method: 'DELETE',
      body: JSON.stringify({ reason }),
    });
    await parseJsonResponse(res, 'Failed to delete application');
  },

  async addAppInternalNote(id: string, note: string): Promise<void> {
    const res = await fetchWithAuth(`/api/admin/apps/${id}/notes`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
    await parseJsonResponse(res, 'Failed to record internal note');
  },

  // Reports
  async getAdminReports(): Promise<ReportItem[]> {
    try {
      const { data, error } = await supabase.from('reports').select('*').order('createdAt', { ascending: false });
      if (!error && Array.isArray(data) && data.length > 0) {
        return data as ReportItem[];
      }
    } catch {
      // ignore
    }

    const res = await fetchWithAuth('/api/admin/reports');
    const data = await parseJsonResponse<{ reports: ReportItem[] }>(res, 'Failed to fetch reports');
    return data.reports || [];
  },

  async updateReportStatus(id: string, status: ReportItem['status'], resolutionNote?: string): Promise<ReportItem> {
    const res = await fetchWithAuth(`/api/admin/reports/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status, resolutionNote }),
    });
    const data = await parseJsonResponse<{ report: ReportItem }>(res, 'Failed to update report status');
    try {
      await supabase.from('reports').upsert([data.report]);
    } catch {
      // ignore
    }
    return data.report;
  },

  // Appeals
  async getAdminAppeals(): Promise<AppAppeal[]> {
    try {
      const { data, error } = await supabase.from('appeals').select('*').order('createdAt', { ascending: false });
      if (!error && Array.isArray(data) && data.length > 0) {
        return data as AppAppeal[];
      }
    } catch {
      // ignore
    }

    const res = await fetchWithAuth('/api/admin/appeals');
    const data = await parseJsonResponse<{ appeals: AppAppeal[] }>(res, 'Failed to fetch appeals');
    return data.appeals || [];
  },

  async resolveAppeal(id: string, status: 'approved' | 'rejected', adminResponse?: string): Promise<AppAppeal> {
    const res = await fetchWithAuth(`/api/admin/appeals/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ status, adminResponse }),
    });
    const data = await parseJsonResponse<{ appeal: AppAppeal }>(res, 'Failed to resolve appeal');
    try {
      await supabase.from('appeals').upsert([data.appeal]);
    } catch {
      // ignore
    }
    return data.appeal;
  },

  // Builds Monitor
  async getAdminBuilds(): Promise<BuildJob[]> {
    try {
      const { data, error } = await supabase.from('builds').select('*').order('startedAt', { ascending: false });
      if (!error && Array.isArray(data) && data.length > 0) {
        return data as BuildJob[];
      }
    } catch {
      // ignore
    }

    const res = await fetchWithAuth('/api/admin/builds');
    const data = await parseJsonResponse<{ builds: BuildJob[] }>(res, 'Failed to fetch build jobs');
    return data.builds || [];
  },

  async cancelAdminBuild(id: string, reason?: string): Promise<void> {
    const res = await fetchWithAuth(`/api/admin/builds/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    await parseJsonResponse(res, 'Failed to cancel build');
  },

  async retryAdminBuild(id: string): Promise<void> {
    const res = await fetchWithAuth(`/api/admin/builds/${id}/retry`, {
      method: 'POST',
    });
    await parseJsonResponse(res, 'Failed to retry build');
  },

  // Website Content
  async getAdminContent(): Promise<WebsiteContent> {
    try {
      const { data, error } = await supabase.from('website_content').select('*').limit(1).maybeSingle();
      if (!error && data?.content) {
        return data.content as WebsiteContent;
      }
    } catch {
      // ignore
    }

    const res = await fetchWithAuth('/api/admin/content');
    const data = await parseJsonResponse<{ content: WebsiteContent }>(res, 'Failed to fetch content');
    return data.content;
  },

  async updateAdminContent(content: Partial<WebsiteContent>): Promise<void> {
    try {
      await supabase.from('website_content').upsert([{ id: 'default', content, updatedAt: new Date().toISOString() }]);
    } catch {
      // ignore
    }

    const res = await fetchWithAuth('/api/admin/content', {
      method: 'PUT',
      body: JSON.stringify(content),
    });
    await parseJsonResponse(res, 'Failed to update website content');
  },

  // Platform Settings
  async getAdminSettings(): Promise<PlatformSettings> {
    try {
      const { data, error } = await supabase.from('platform_settings').select('*').limit(1).maybeSingle();
      if (!error && data?.settings) {
        return data.settings as PlatformSettings;
      }
    } catch {
      // ignore
    }

    const res = await fetchWithAuth('/api/admin/settings');
    const data = await parseJsonResponse<{ settings: PlatformSettings }>(res, 'Failed to fetch platform settings');
    return data.settings;
  },

  async updateAdminSettings(settings: Partial<PlatformSettings>): Promise<void> {
    try {
      await supabase.from('platform_settings').upsert([{ id: 'default', settings, updatedAt: new Date().toISOString() }]);
    } catch {
      // ignore
    }

    const res = await fetchWithAuth('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
    await parseJsonResponse(res, 'Failed to update platform settings');
  },

  // Announcements
  async getAdminAnnouncements(): Promise<Announcement[]> {
    try {
      const { data, error } = await supabase.from('announcements').select('*').order('createdAt', { ascending: false });
      if (!error && Array.isArray(data) && data.length > 0) {
        return data as Announcement[];
      }
    } catch {
      // ignore
    }

    const res = await fetchWithAuth('/api/admin/announcements');
    const data = await parseJsonResponse<{ announcements: Announcement[] }>(res, 'Failed to fetch announcements');
    return data.announcements || [];
  },

  async createAnnouncement(announcement: Partial<Announcement>): Promise<Announcement> {
    const res = await fetchWithAuth('/api/admin/announcements', {
      method: 'POST',
      body: JSON.stringify(announcement),
    });
    const data = await parseJsonResponse<{ announcement: Announcement }>(res, 'Failed to create announcement');
    try {
      await supabase.from('announcements').upsert([data.announcement]);
    } catch {
      // ignore
    }
    return data.announcement;
  },

  async deleteAnnouncement(id: string): Promise<void> {
    try {
      await supabase.from('announcements').delete().eq('id', id);
    } catch {
      // ignore
    }

    const res = await fetchWithAuth(`/api/admin/announcements/${id}`, {
      method: 'DELETE',
    });
    await parseJsonResponse(res, 'Failed to delete announcement');
  },

  // Security
  async getAdminSecurityEvents(): Promise<SecurityEvent[]> {
    try {
      const { data, error } = await supabase.from('security_events').select('*').order('timestamp', { ascending: false });
      if (!error && Array.isArray(data) && data.length > 0) {
        return data as SecurityEvent[];
      }
    } catch {
      // ignore
    }

    const res = await fetchWithAuth('/api/admin/security');
    const data = await parseJsonResponse<{ events: SecurityEvent[] }>(res, 'Failed to fetch security events');
    return data.events || [];
  },

  async resolveSecurityEvent(id: string): Promise<void> {
    try {
      await supabase.from('security_events').update({ resolved: true }).eq('id', id);
    } catch {
      // ignore
    }

    const res = await fetchWithAuth(`/api/admin/security/${id}/resolve`, {
      method: 'POST',
    });
    await parseJsonResponse(res, 'Failed to resolve security event');
  },

  // Audit Logs
  async getAdminAuditLogs(): Promise<AuditLog[]> {
    try {
      const { data, error } = await supabase.from('audit_logs').select('*').order('timestamp', { ascending: false });
      if (!error && Array.isArray(data) && data.length > 0) {
        return data as AuditLog[];
      }
    } catch {
      // ignore
    }

    const res = await fetchWithAuth('/api/admin/audit-logs');
    const data = await parseJsonResponse<{ auditLogs: AuditLog[] }>(res, 'Failed to fetch audit logs');
    return data.auditLogs || [];
  },

  // Admin Users Management (SUPER_ADMIN)
  async getAdminAdmins(): Promise<UserProfile[]> {
    const res = await fetchWithAuth('/api/admin/admin-users');
    const data = await parseJsonResponse<{ admins: UserProfile[] }>(res, 'Failed to fetch admin accounts');
    return data.admins || [];
  },

  async createAdminAccount(adminData: { name: string; email: string; role: string; password?: string }): Promise<UserProfile> {
    const res = await fetchWithAuth('/api/admin/admin-users', {
      method: 'POST',
      body: JSON.stringify(adminData),
    });
    const data = await parseJsonResponse<{ admin: UserProfile }>(res, 'Failed to create admin');
    return data.admin;
  },

  async updateAdminAccount(id: string, updates: { role?: string; status?: string }): Promise<void> {
    const res = await fetchWithAuth(`/api/admin/admin-users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
    await parseJsonResponse(res, 'Failed to update admin account');
  },

  // System Health
  async getAdminSystemHealth(): Promise<SystemServiceHealth[]> {
    const res = await fetchWithAuth('/api/admin/system-health');
    const data = await parseJsonResponse<{ services: SystemServiceHealth[] }>(res, 'Failed to fetch system health status');
    return data.services || [];
  },

  // Global Search
  async adminGlobalSearch(q: string): Promise<{ type: string; id: string; title: string; subtitle: string }[]> {
    try {
      const res = await fetchWithAuth(`/api/admin/search?q=${encodeURIComponent(q)}`);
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
};
