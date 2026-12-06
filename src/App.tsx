import React, { useState, useEffect, useRef } from 'react';
import { Navbar } from './components/Navbar';
import { LandingPageView } from './components/LandingPageView';
import { DashboardView } from './components/DashboardView';
import { AppWizard } from './components/AppWizard';
import { BuildQueueView } from './components/BuildQueueView';
import { BuildsHistoryView } from './components/BuildsHistoryView';
import { AdminPanelView } from './components/AdminPanelView';
import { AdminOverviewDashboard } from './components/AdminOverviewDashboard';
import { DocsView } from './components/DocsView';
import { PrivacySecurityView } from './components/PrivacySecurityView';
import { AuthModal } from './components/AuthModal';
import { MobileDevicePreview } from './components/MobileDevicePreview';
import { api } from './lib/api';
import { supabase } from './lib/supabase';
import { downloadProjectPackage, resolveSharedProjectForQrDownload } from './lib/packageDownloader';
import { AppProject, BuildJob, Platform, BuildFormat, UserProfile, UserWarning } from './types';
import { Smartphone, X, ShieldAlert, Heart, Download, CheckCircle2, AlertTriangle } from 'lucide-react';

const isStaffUser = (u: UserProfile | null | undefined): boolean =>
  Boolean(u && ['super_admin', 'admin', 'moderator'].includes(u.role));

const defaultHomeForUser = (u: UserProfile | null | undefined): string =>
  isStaffUser(u) ? 'dashboard' : 'my_apps';

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<string>('landing');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'forgot' | 'admin'>('login');

  // Data States
  const [projects, setProjects] = useState<AppProject[]>([]);
  const [builds, setBuilds] = useState<BuildJob[]>([]);
  const [editingProject, setEditingProject] = useState<AppProject | null>(null);
  const [activeBuildId, setActiveBuildId] = useState<string | null>(null);
  const [previewingProject, setPreviewingProject] = useState<AppProject | null>(null);
  const [pendingConvertUrl, setPendingConvertUrl] = useState<string | null>(null);
  const pendingConvertUrlRef = useRef<string | null>(null);
  const [announcements, setAnnouncements] = useState<{ id: string; title: string; message: string; type: string }[]>([]);
  const [qrDownloadTask, setQrDownloadTask] = useState<{
    project: AppProject;
    format: 'apk' | 'aab' | 'ios' | 'source_zip';
    status: 'downloading' | 'ready' | 'error';
    error?: string;
  } | null>(null);
  const [appError, setAppError] = useState<string | null>(null);
  const [accountWarnings, setAccountWarnings] = useState<UserWarning[]>([]);
  const [acknowledgingWarningId, setAcknowledgingWarningId] = useState<string | null>(null);

  useEffect(() => {
    pendingConvertUrlRef.current = pendingConvertUrl;
  }, [pendingConvertUrl]);

  // Handle QR code app download links (?download=apk|aab|ios|source_zip) WITHOUT login
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fmt = (params.get('download') || '').toLowerCase();
    if (!['apk', 'aab', 'ios', 'source_zip'].includes(fmt)) return;

    const format = fmt as 'apk' | 'aab' | 'ios' | 'source_zip';
    const rawSite = params.get('websiteUrl') || 'https://www.web2app.site';
    const safeSite = /^https?:\/\//i.test(rawSite) ? rawSite : `https://${rawSite}`;
    const appName = params.get('appName') || 'Web2App';
    const pkg = params.get('pkg') || 'com.web2app.app';
    const version = params.get('version') || '1.0.0';
    const versionCode = Math.max(1, Number(params.get('versionCode')) || 1);
    const minSdk = Math.max(21, Math.min(35, Number(params.get('minSdk')) || 24));
    const targetSdk = Math.max(minSdk, Math.min(35, Number(params.get('targetSdk')) || 35));
    const rawOrientation = (params.get('orientation') || 'portrait').toLowerCase();
    const orientation: 'portrait' | 'landscape' | 'both' =
      rawOrientation === 'landscape' ? 'landscape' : rawOrientation === 'both' || rawOrientation === 'auto' ? 'both' : 'portrait';
    const splashBg = params.get('splashBg') || '#4F46E5';
    const projectId = params.get('projectId') || 'qr_download';
    const shareId = params.get('shareId');
    const rawIconUrl = params.get('iconUrl') || '';
    const safeIconUrl = /^https?:\/\//i.test(rawIconUrl) ? rawIconUrl : '';

    const qrProject: AppProject = {
      id: projectId,
      userId: 'anonymous',
      appName,
      websiteUrl: safeSite,
      iconUrl: safeIconUrl,
      shortDescription: '',
      developerName: 'web2app.site',
      targetPlatform: format === 'ios' ? 'ios' : 'android',
      splashScreen: { bgColor: splashBg, durationSeconds: 2, mode: 'dark' },
      androidConfig: {
        packageName: pkg,
        versionName: version,
        versionCode,
        minSdk,
        targetSdk,
        format: format === 'aab' ? 'aab' : 'apk',
        orientation,
        swipeNavigation: true,
        backButtonBehavior: 'history_or_confirm',
        pullToRefresh: true,
        externalLinks: 'browser',
        allowedDomains: [],
        fullScreenMode: 'normal',
      },
      iosConfig: {
        bundleId: pkg,
        appName,
        version,
        buildNumber: versionCode,
        orientation,
        statusBarStyle: 'default',
        safeAreaHandling: true,
        externalLinks: 'browser',
        allowedDomains: [],
      },
      permissions: {
        camera: false,
        microphone: false,
        location: false,
        photos: false,
        notifications: true,
        storage: false,
      },
      webViewEngine: {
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
      createdAt: new Date().toISOString(),
      lastModified: new Date().toISOString(),
    };

    let cancelled = false;
    setQrDownloadTask({ project: qrProject, format, status: 'downloading' });
    (async () => {
      try {
        const resolvedProject = await resolveSharedProjectForQrDownload(qrProject, shareId);
        if (cancelled) return;
        setQrDownloadTask({ project: resolvedProject, format, status: 'downloading' });
        await downloadProjectPackage(resolvedProject, format);
        if (!cancelled) {
          setQrDownloadTask({ project: resolvedProject, format, status: 'ready' });
        }
      } catch (err: any) {
        if (!cancelled) {
          setQrDownloadTask((prev) => ({
            project: prev?.project || qrProject,
            format,
            status: 'error',
            error: err?.message || 'Tap the button below to download.',
          }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Check route for /admin, #admin, /privacy, or #privacy
  useEffect(() => {
    const handleLocation = () => {
      const isPathAdmin = window.location.pathname === '/admin';
      const isHashAdmin = window.location.hash === '#admin';
      const isPathPrivacy = window.location.pathname === '/privacy';
      const isHashPrivacy = window.location.hash === '#privacy';

      if (isPathAdmin || isHashAdmin) {
        if (currentUser && ['super_admin', 'admin', 'moderator'].includes(currentUser.role)) {
          setActiveTab('admin');
        } else {
          setAuthModalMode('admin');
          setIsAuthModalOpen(true);
        }
      } else if (isPathPrivacy || isHashPrivacy) {
        setActiveTab('privacy');
      }
    };

    handleLocation();
    window.addEventListener('hashchange', handleLocation);
    window.addEventListener('popstate', handleLocation);
    return () => {
      window.removeEventListener('hashchange', handleLocation);
      window.removeEventListener('popstate', handleLocation);
    };
  }, [currentUser]);

  // Fetch active announcements
  useEffect(() => {
    const fetchAnnouncements = async () => {
      try {
        const list = await api.getActiveAnnouncements();
        setAnnouncements(list);
      } catch {
        // ignore
      }
    };
    fetchAnnouncements();
  }, []);

  // Initialize theme
  useEffect(() => {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (prefersDark) {
      setIsDarkMode(true);
      document.documentElement.classList.add('dark');
    }
  }, []);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Handle ESC key to dismiss preview modal easily
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && previewingProject) {
        setPreviewingProject(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewingProject]);

  // Check current session on startup (HttpOnly Cookie & Supabase Auth)
  useEffect(() => {
    // Fallback relay if OAuth provider redirected popup back to root '/'
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const queryParams = new URLSearchParams(window.location.search);
    const hasOAuthParams =
      hashParams.has('access_token') ||
      queryParams.has('code') ||
      hashParams.has('error') ||
      queryParams.has('error');

    if (hasOAuthParams && window.opener && !window.opener.closed) {
      const payload = {
        type: 'WEB2APP_GOOGLE_AUTH',
        access_token: hashParams.get('access_token') || '',
        refresh_token: hashParams.get('refresh_token') || '',
        code: queryParams.get('code') || '',
        error: queryParams.get('error') || hashParams.get('error') || '',
        error_description: queryParams.get('error_description') || hashParams.get('error_description') || '',
      };
      try {
        window.opener.postMessage(payload, window.location.origin);
      } catch {
        // ignore
      }
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const bc = new BroadcastChannel('web2app_auth_channel');
          bc.postMessage(payload);
          bc.close();
        }
      } catch {
        // ignore
      }
      window.setTimeout(() => window.close(), 300);
      return;
    }

    let cancelled = false;
    const initAuth = async () => {
      try {
        const user = await api.getCurrentUser();
        if (!cancelled && user) {
          setCurrentUser(user);
          setActiveTab((prev) => (prev === 'landing' ? defaultHomeForUser(user) : prev));
        }
      } catch (err) {
        console.warn('Auth initialization note:', err);
      }
    };
    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if ((event === 'SIGNED_IN' || event === 'USER_UPDATED') && session?.user && session?.access_token) {
        const existingCached = api.getCachedUser();
        const sbEmail = String(session.user.email || '').trim().toLowerCase();
        const cachedEmail = String(existingCached?.email || '').trim().toLowerCase();

        // Never allow a background Supabase event to overwrite an already-signed-in account
        if (existingCached && cachedEmail && sbEmail && cachedEmail !== sbEmail) {
          return;
        }
        // Skip redundant sync if AuthModal/login flow already authenticated this exact user
        if (event === 'SIGNED_IN' && existingCached && cachedEmail === sbEmail) {
          return;
        }

        try {
          const synced = await api.syncSupabaseUser(session.user, session.access_token);
          if (!cancelled && synced?.user) {
            setCurrentUser(synced.user);
            if (pendingConvertUrlRef.current) {
              const target = pendingConvertUrlRef.current;
              pendingConvertUrlRef.current = null;
              setPendingConvertUrl(null);
              setEditingProject(createPresetDraftProject(target));
              setActiveTab('wizard');
            } else {
              setActiveTab((prev) =>
                prev === 'wizard' || (prev === 'admin' && isStaffUser(synced.user))
                  ? prev
                  : defaultHomeForUser(synced.user)
              );
            }
            setIsAuthModalOpen(false);
          }
        } catch (e) {
          console.warn('Supabase auth state sync note:', e);
        }
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  // Fetch Projects and Builds when user is logged in
  const refreshProjects = async (targetUser: UserProfile | null = currentUser) => {
    if (!targetUser) return;
    try {
      const data = await api.getProjects();
      setProjects(data);
    } catch {
      // ignore
    }
  };

  const refreshBuilds = async (targetUser: UserProfile | null = currentUser) => {
    if (!targetUser) return;
    try {
      const data = await api.getBuilds();
      setBuilds(data);
    } catch {
      // ignore
    }
  };

  const refreshWarnings = async (targetUser: UserProfile | null = currentUser) => {
    if (!targetUser) return;
    try {
      const items = await api.getMyWarnings();
      setAccountWarnings(items.filter((w) => !w.acknowledgedAt));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!currentUser) {
      setAccountWarnings([]);
      return;
    }
    refreshProjects(currentUser);
    refreshBuilds(currentUser);
    refreshWarnings(currentUser);

    const interval = setInterval(() => refreshWarnings(currentUser), 20000);
    const onFocus = () => refreshWarnings(currentUser);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [currentUser?.id, currentUser?.email]);

  // Enforce role separation: regular users cannot access admin-only dashboard or admin console
  useEffect(() => {
    if (!currentUser) return;
    if (!isStaffUser(currentUser) && (activeTab === 'dashboard' || activeTab === 'admin')) {
      setActiveTab('my_apps');
    }
  }, [currentUser, activeTab]);

  const createPresetDraftProject = (presetUrl?: string): AppProject | null => {
    if (!presetUrl) return null;
    return {
      id: '',
      userId: currentUser?.id || 'draft',
      appName: '',
      websiteUrl: presetUrl,
      shortDescription: '',
      developerName: 'web2app.site',
      targetPlatform: 'both',
      iconUrl: '',
      splashScreen: {
        bgColor: '#0F172A',
        durationSeconds: 2,
        mode: 'dark',
        titleText: '',
      },
      androidConfig: {
        packageName: 'com.example.app',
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
      iosConfig: {
        bundleId: 'com.example.app',
        appName: '',
        version: '1.0.0',
        buildNumber: 1,
        orientation: 'portrait',
        statusBarStyle: 'default',
        safeAreaHandling: true,
        externalLinks: 'browser',
        allowedDomains: [],
      },
      permissions: {
        camera: false,
        microphone: false,
        location: false,
        photos: false,
        notifications: true,
        storage: false,
      },
      webViewEngine: {
        javaScriptEnabled: true,
        domStorageEnabled: true,
        databaseEnabled: true,
        geolocationEnabled: false,
        userAgent: '',
        allowFileAccess: true,
        cacheMode: 'default',
      },
      status: 'draft',
      reviewStatus: 'approved',
      createdAt: new Date().toISOString(),
      lastModified: new Date().toISOString(),
    };
  };

  // Auth Actions
  const handleAuthSuccess = (user: UserProfile) => {
    if (currentUser?.id !== user.id || currentUser?.email !== user.email) {
      setProjects([]);
      setBuilds([]);
    }
    setCurrentUser(user);
    setAppError(null);
    if (pendingConvertUrl) {
      const target = pendingConvertUrl;
      pendingConvertUrlRef.current = null;
      setPendingConvertUrl(null);
      setEditingProject(createPresetDraftProject(target));
      setActiveTab('wizard');
    } else {
      setActiveTab(defaultHomeForUser(user));
    }
    refreshProjects(user);
    refreshBuilds(user);
    refreshWarnings(user);
  };

  const handleLogout = async () => {
    await api.logout();
    setCurrentUser(null);
    pendingConvertUrlRef.current = null;
    setPendingConvertUrl(null);
    setEditingProject(null);
    setPreviewingProject(null);
    setActiveBuildId(null);
    setAppError(null);
    setAccountWarnings([]);
    setActiveTab('landing');
    setProjects([]);
    setBuilds([]);
  };

  // App Creation & Editing
  const handleStartNewApp = (presetUrl?: string) => {
    setAppError(null);
    if (!currentUser) {
      setPendingConvertUrl(presetUrl || null);
      setAuthModalMode('login');
      setIsAuthModalOpen(true);
      return;
    }
    setEditingProject(createPresetDraftProject(presetUrl));
    setActiveTab('wizard');
  };

  const handleEditApp = (project: AppProject) => {
    setAppError(null);
    setEditingProject(project);
    setActiveTab('wizard');
  };

  const handleDeleteApp = async (projectId: string) => {
    setAppError(null);
    try {
      await api.deleteProject(projectId);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
    } catch (err: any) {
      setAppError('Failed to delete project: ' + (err?.message || 'Unknown error'));
    }
  };

  // Build Actions
  const handleStartBuild = async (projectId: string, platform: Platform, format?: BuildFormat) => {
    setAppError(null);
    try {
      const job = await api.startBuild(projectId, platform, format);
      setActiveBuildId(job.id);
      setActiveTab('build_queue');
      refreshProjects();
      refreshBuilds();
    } catch (err: any) {
      setAppError('Error initiating build pipeline: ' + (err?.message || 'Unknown error'));
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors">
      {/* Platform Announcements Banner (if any) */}
      {announcements.length > 0 && activeTab !== 'admin' && (
        <div className="w-full bg-amber-500 text-slate-950 text-xs px-3 sm:px-4 py-2 font-medium shadow-xs">
          <div className="max-w-7xl w-full mx-auto flex items-start sm:items-center gap-2 min-w-0">
            <span className="font-bold uppercase tracking-wider text-[10px] px-1.5 py-0.5 rounded bg-slate-950 text-amber-400 shrink-0">
              Notice
            </span>
            <span className="min-w-0 break-words leading-snug">{announcements[0].message}</span>
          </div>
        </div>
      )}

      {/* Global Navigation Header - only on standard views */}
      {activeTab !== 'admin' && (
        <Navbar
          currentUser={currentUser}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          isDarkMode={isDarkMode}
          setIsDarkMode={setIsDarkMode}
          onOpenAuth={(mode) => {
            setAuthModalMode(mode || 'login');
            setIsAuthModalOpen(true);
          }}
          onLogout={handleLogout}
          onNewApp={() => handleStartNewApp()}
        />
      )}

      {/* Direct QR Scan App Download Banner (No Login Required) */}
      {qrDownloadTask && (
        <div
          id="qr-direct-download-banner"
          className="bg-emerald-950 text-white border-b border-emerald-800 px-4 py-4 shadow-lg"
        >
          <div className="max-w-3xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-center sm:text-left">
              {qrDownloadTask.project.iconUrl ? (
                <img
                  src={qrDownloadTask.project.iconUrl}
                  alt={qrDownloadTask.project.appName}
                  className="w-11 h-11 rounded-2xl border border-emerald-500/40 object-cover bg-white shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-2xl bg-emerald-600/30 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  {qrDownloadTask.status === 'ready' ? (
                    <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                  ) : (
                    <Download className="w-6 h-6 text-emerald-300 animate-bounce" />
                  )}
                </div>
              )}
              <div>
                <div className="text-sm font-bold">
                  {qrDownloadTask.project.appName} (
                  {qrDownloadTask.format === 'ios'
                    ? 'iPhone / iOS Xcode .ZIP'
                    : qrDownloadTask.format === 'source_zip'
                    ? 'Native Source .ZIP'
                    : `.${qrDownloadTask.format.toUpperCase()}`}
                  )
                </div>
                <p className="text-xs text-emerald-200/90 mt-0.5">
                  {qrDownloadTask.status === 'downloading'
                    ? 'Preparing your signed mobile package without login...'
                    : qrDownloadTask.status === 'ready'
                    ? 'Download started! If your mobile browser did not prompt, tap Download Now.'
                    : qrDownloadTask.error || 'Tap Download Now to save the app file.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                id="qr-banner-download-now-btn"
                onClick={async () => {
                  setQrDownloadTask((prev) => (prev ? { ...prev, status: 'downloading' } : prev));
                  try {
                    await downloadProjectPackage(qrDownloadTask.project, qrDownloadTask.format);
                    setQrDownloadTask((prev) => (prev ? { ...prev, status: 'ready' } : prev));
                  } catch (err: any) {
                    setQrDownloadTask((prev) =>
                      prev ? { ...prev, status: 'error', error: err?.message } : prev
                    );
                  }
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Now</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setQrDownloadTask(null);
                  window.history.replaceState({}, document.title, window.location.pathname);
                }}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                title="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {appError && (
        <div className="bg-rose-50 dark:bg-rose-950/80 border-b border-rose-200 dark:border-rose-800 px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <span className="font-medium">{appError}</span>
            <button
              type="button"
              onClick={() => setAppError(null)}
              className="text-rose-600 dark:text-rose-300 hover:underline font-semibold cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Routed View Container */}
      <main className="flex-1 w-full min-w-0">
        {/* LANDING PAGE (Public) */}
        {activeTab === 'landing' && (
          <LandingPageView
            isLoggedIn={Boolean(currentUser)}
            onStartNow={(url) => {
              if (!currentUser) {
                setPendingConvertUrl(url || null);
                setAuthModalMode('login');
                setIsAuthModalOpen(true);
              } else {
                handleStartNewApp(url);
              }
            }}
            onOpenAuth={() => {
              setAuthModalMode('login');
              setIsAuthModalOpen(true);
            }}
            onPreviewModal={(url, appName) => {
              const draft = createPresetDraftProject(url);
              if (draft) {
                draft.appName = appName || 'Web2App Preview';
                setPreviewingProject(draft);
              }
            }}
          />
        )}

        {/* ADMIN-ONLY PLATFORM DASHBOARD (User Name + App directory with Check, Download, Warn, Delete) */}
        {activeTab === 'dashboard' && isStaffUser(currentUser) && currentUser && (
          <AdminOverviewDashboard
            currentUser={currentUser}
            onPreviewApp={(proj) => setPreviewingProject(proj)}
            onRefreshUserProjects={() => refreshProjects()}
          />
        )}

        {/* MY APPS (Regular User Workspace + Staff Personal Apps) */}
        {activeTab === 'my_apps' && (
          <DashboardView
            projects={projects}
            currentUserEmail={currentUser?.email}
            onNewApp={() => handleStartNewApp()}
            onEditApp={handleEditApp}
            onPreviewApp={(proj) => setPreviewingProject(proj)}
            onBuildApp={handleStartBuild}
            onDeleteApp={handleDeleteApp}
            onProjectUpdated={(updated) => {
              setProjects((prev) => [updated, ...prev.filter((p) => p.id !== updated.id)]);
              refreshProjects();
            }}
            onProjectTransferred={(projectId) => {
              setProjects((prev) => prev.filter((p) => p.id !== projectId));
              refreshProjects();
              refreshBuilds();
            }}
          />
        )}

        {/* APP CREATION & CONFIG WIZARD */}
        {activeTab === 'wizard' && (
          <AppWizard
            initialProject={editingProject}
            currentUser={currentUser}
            onSave={(saved) => {
              setEditingProject(saved);
              setProjects((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
              refreshProjects();
            }}
            onStartBuild={handleStartBuild}
            onCancel={() => setActiveTab(defaultHomeForUser(currentUser))}
            onPreviewApp={(proj) => setPreviewingProject(proj)}
          />
        )}

        {/* BUILD WORKER QUEUE & LOGS */}
        {activeTab === 'build_queue' && activeBuildId && (
          <BuildQueueView
            buildId={activeBuildId}
            onBackToDashboard={() => setActiveTab(defaultHomeForUser(currentUser))}
            onEditProject={(pid) => {
              const proj = projects.find((p) => p.id === pid);
              if (proj) handleEditApp(proj);
            }}
          />
        )}

        {/* BUILD HISTORY */}
        {activeTab === 'builds' && (
          <BuildsHistoryView
            builds={builds}
            onViewBuild={(bid) => {
              setActiveBuildId(bid);
              setActiveTab('build_queue');
            }}
            onRefresh={refreshBuilds}
          />
        )}

        {/* DEDICATED ADMIN CONSOLE */}
        {activeTab === 'admin' &&
          currentUser &&
          isStaffUser(currentUser) && (
            <AdminPanelView
              currentUser={currentUser}
              onBackToDashboard={() => setActiveTab('dashboard')}
              onPreviewApp={(proj) => setPreviewingProject(proj)}
            />
          )}

        {/* DOCUMENTATION & GUIDES */}
        {activeTab === 'docs' && (
          <DocsView
            onOpenPrivacy={() => {
              setActiveTab('privacy');
              window.location.hash = '#privacy';
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {/* PRIVACY & SECURITY POLICY */}
        {activeTab === 'privacy' && (
          <PrivacySecurityView onBack={() => setActiveTab(currentUser ? defaultHomeForUser(currentUser) : 'landing')} />
        )}
      </main>

      {/* Standalone Interactive Device Preview Modal */}
      {previewingProject && (
        <div
          id="mobile-preview-backdrop-overlay"
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewingProject(null);
          }}
        >
          <div className="relative max-w-4xl w-full flex flex-col items-center my-auto">
            {/* Prominent Sticky Header Bar with Clear Exit Button */}
            <div className="w-full max-w-xl flex items-center justify-between mb-2.5 px-3.5 py-2 bg-slate-900/95 text-white rounded-2xl border border-slate-700/80 shadow-2xl backdrop-blur-md">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <span className="text-xs font-bold text-slate-100 truncate">
                  {previewingProject.appName}
                </span>
                <span className="hidden sm:inline text-[10px] px-2 py-0.5 rounded-full bg-indigo-950/80 text-indigo-300 font-medium border border-indigo-800/60">
                  Interactive Simulator
                </span>
              </div>
              <button
                type="button"
                id="preview-header-exit-btn"
                onClick={() => setPreviewingProject(null)}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-md shadow-rose-600/30 cursor-pointer shrink-0"
                title="Exit Preview (Esc)"
              >
                <X className="w-4 h-4" />
                <span>Exit Preview</span>
                <kbd className="hidden sm:inline text-[9px] bg-rose-700 px-1.5 py-0.5 rounded text-white/90 font-mono">ESC</kbd>
              </button>
            </div>

            <div className="w-full">
              <MobileDevicePreview
                url={previewingProject.websiteUrl}
                appName={previewingProject.appName}
                targetPlatform={previewingProject.targetPlatform}
                splashBg={previewingProject.splashScreen?.bgColor}
                pullToRefresh={previewingProject.androidConfig?.pullToRefresh}
                iconUrl={previewingProject.iconUrl}
                packageName={previewingProject.androidConfig?.packageName}
                version={previewingProject.androidConfig?.versionName}
                versionCode={previewingProject.androidConfig?.versionCode}
                projectId={previewingProject.id}
                defaultShowQr={true}
                allowAppDownloadQr={Boolean(currentUser)}
                onClose={() => setPreviewingProject(null)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Admin Warning Popup Modal for User Account */}
      {currentUser && accountWarnings.length > 0 && (() => {
        const activeWarning = accountWarnings[0];
        const isCritical = activeWarning.severity === 'critical';
        return (
          <div
            id="user-warning-popup-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in"
          >
            <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
              <div
                className={`px-6 py-4 border-b flex items-center justify-between gap-3 ${
                  isCritical
                    ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-200 dark:border-rose-800/70'
                    : 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800/70'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`p-2 rounded-xl shrink-0 ${
                      isCritical
                        ? 'bg-rose-600 text-white'
                        : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider ${
                        isCritical ? 'text-rose-700 dark:text-rose-300' : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {isCritical ? 'Critical Policy Notice' : 'Administrator Warning'}
                    </span>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                      {activeWarning.title}
                    </h3>
                  </div>
                </div>

                {accountWarnings.length > 1 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900/10 dark:bg-white/10 shrink-0">
                    1 of {accountWarnings.length}
                  </span>
                )}
              </div>

              <div className="p-6 space-y-4">
                {activeWarning.appName && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                    <Smartphone className="w-3.5 h-3.5 text-indigo-500" />
                    <span>App: {activeWarning.appName}</span>
                  </div>
                )}

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                  {activeWarning.message}
                </div>

                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span>Issued by Web2App Moderation Team</span>
                  <span>{new Date(activeWarning.createdAt).toLocaleString()}</span>
                </div>

                <div className="pt-2 flex items-center justify-end">
                  <button
                    id="acknowledge-user-warning-btn"
                    type="button"
                    disabled={acknowledgingWarningId === activeWarning.id}
                    onClick={async () => {
                      setAcknowledgingWarningId(activeWarning.id);
                      try {
                        await api.acknowledgeWarning(activeWarning.id);
                        setAccountWarnings((prev) => prev.filter((w) => w.id !== activeWarning.id));
                      } catch (err: any) {
                        setAppError(err?.message || 'Could not acknowledge warning.');
                      } finally {
                        setAcknowledgingWarningId(null);
                      }
                    }}
                    className={`w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer disabled:opacity-50 ${
                      isCritical
                        ? 'bg-rose-600 hover:bg-rose-700 text-white'
                        : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    }`}
                  >
                    {acknowledgingWarningId === activeWarning.id
                      ? 'Confirming...'
                      : 'Acknowledge & Dismiss'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Global Auth Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        initialMode={authModalMode}
        onClose={() => {
          setIsAuthModalOpen(false);
          setPendingConvertUrl(null);
        }}
        onSuccess={handleAuthSuccess}
      />

      {/* Footer (hidden in admin console) */}
      {activeTab !== 'admin' && (
        <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-8 px-4 sm:px-6 mt-12 transition-colors">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <div className="w-5 h-5 rounded-md bg-indigo-600 flex items-center justify-center text-white font-bold text-[10px]">
                W
              </div>
              <span className="font-semibold text-slate-800 dark:text-slate-200">Web2App Studio</span>
              <span>—</span>
              <span>Native Android &amp; iOS Packaging Platform</span>
            </div>

            <div className="flex items-center gap-6">
              <button
                onClick={() => {
                  setActiveTab('docs');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
              >
                Documentation
              </button>
              <button
                onClick={() => {
                  setActiveTab('docs');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
              >
                Store Guidelines
              </button>
              <button
                onClick={() => {
                  setActiveTab('privacy');
                  window.location.hash = '#privacy';
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`transition-colors font-medium ${
                  activeTab === 'privacy'
                    ? 'text-indigo-600 dark:text-indigo-400 font-bold underline'
                    : 'hover:text-indigo-600 dark:hover:text-indigo-400'
                }`}
              >
                Privacy &amp; Security
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
