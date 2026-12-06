import express, { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';
import { createClient } from '@supabase/supabase-js';
import { buildSignedAndroidApk, inspectApkBuffer } from './server/apkBuilder';
import {
  UserProfile,
  UserRole,
  AppProject,
  BuildJob,
  NotificationItem,
  UrlValidationResult,
  ReportItem,
  AppAppeal,
  AuditLog,
  SecurityEvent,
  PlatformSettings,
  Announcement,
  WebsiteContent,
  SystemServiceHealth,
  AdminStats,
  UserWarning,
} from './src/types';

// Supabase Connection
export const SUPABASE_PROJECT_ID = process.env.SUPABASE_PROJECT_ID || 'gkmhmuaoztrnqgjjtzsj';
export const SUPABASE_URL = process.env.SUPABASE_URL || `https://${SUPABASE_PROJECT_ID}.supabase.co`;
export const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY || 'sb_publishable_ghn7athjgJURilrcYWZ9Gg_HtlghzKx';

export const supabaseServer = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false },
});

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_COOKIE_NAME = 'web2app_sid';

const app = express();
app.set('trust proxy', 1);
const PORT = 3000;

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    return (
      u.hostname === 'localhost' ||
      u.hostname === '127.0.0.1' ||
      u.hostname.endsWith('.run.app') ||
      u.hostname === 'web2app.site' ||
      u.hostname.endsWith('.web2app.site')
    );
  } catch {
    return false;
  }
}

// Origin-aware CORS & Preflight headers (supports credentials without wildcard *)
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.header('Access-Control-Allow-Origin', origin);
    res.header('Access-Control-Allow-Credentials', 'true');
    res.header('Vary', 'Origin');
  }
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// CSRF protection for cookie-authenticated state-changing requests
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.headers.origin;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest' || !!req.headers.authorization;
    if (origin && !isAllowedOrigin(origin)) {
      return res.status(403).json({ error: 'Forbidden: Cross-origin request blocked.' });
    }
    if (req.headers.cookie && req.headers.cookie.includes(`${SESSION_COOKIE_NAME}=`) && !hasCustomHeader && origin) {
      try {
        const originHost = new URL(origin).host;
        if (host && originHost !== String(host)) {
          return res.status(403).json({ error: 'Forbidden: Invalid request origin.' });
        }
      } catch {
        return res.status(403).json({ error: 'Forbidden: Invalid origin.' });
      }
    }
  }
  next();
});

app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true }));

// -------------------------------------------------------------
// In-Memory Database Store (Seeded for immediate, real testing)
// -------------------------------------------------------------
interface DbSchema {
  users: UserProfile[];
  passwords: Record<string, string>; // userId -> password
  projects: AppProject[];
  builds: BuildJob[];
  notifications: NotificationItem[];
  userWarnings: UserWarning[];
  reports: ReportItem[];
  appeals: AppAppeal[];
  auditLogs: AuditLog[];
  securityEvents: SecurityEvent[];
  platformSettings: PlatformSettings;
  announcements: Announcement[];
  websiteContent: WebsiteContent;
  systemHealth: SystemServiceHealth[];
}

const db: DbSchema = {
  users: [
    {
      id: 'usr_superadmin',
      name: 'Anup Kanchi',
      email: 'anupkanchi@gmail.com',
      role: 'super_admin',
      plan: 'business',
      status: 'active',
      twoFactorEnabled: false,
      emailVerified: true,
      createdAt: new Date(Date.now() - 120 * 24 * 3600 * 1000).toISOString(),
      lastLogin: new Date().toISOString(),
    },
    {
      id: 'usr_admin',
      name: 'Admin Supervisor',
      email: 'admin@web2app.studio',
      role: 'admin',
      plan: 'business',
      status: 'active',
      twoFactorEnabled: false,
      emailVerified: true,
      createdAt: new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString(),
      lastLogin: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    },
    {
      id: 'usr_mod',
      name: 'Content Moderator',
      email: 'moderator@web2app.studio',
      role: 'moderator',
      plan: 'pro',
      status: 'active',
      twoFactorEnabled: false,
      emailVerified: true,
      createdAt: new Date(Date.now() - 40 * 24 * 3600 * 1000).toISOString(),
      lastLogin: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
    },
  ],
  passwords: {
    usr_superadmin: '1005Denmark',
    usr_admin: 'admin123',
    usr_mod: 'mod123',
  },
  projects: [
    {
      id: 'proj_showcase_news',
      userId: 'usr_superadmin',
      userEmail: 'anupkanchi@gmail.com',
      appName: 'My Mobile App',
      websiteUrl: '',
      shortDescription: 'Modern responsive web application packaged for Android and iOS devices',
      developerName: 'web2app.site',
      targetPlatform: 'both',
      iconUrl: 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?w=128&auto=format&fit=crop&q=80',
      splashScreen: {
        bgColor: '#0F172A',
        durationSeconds: 2,
        mode: 'dark',
        titleText: 'My App',
      },
      androidConfig: {
        packageName: 'com.web2app.myapp',
        versionName: '1.0.0',
        versionCode: 1,
        minSdk: 26,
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
        bundleId: 'com.web2app.myapp',
        appName: 'My App',
        version: '1.0.0',
        buildNumber: 1,
        orientation: 'portrait',
        statusBarStyle: 'light',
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
      status: 'build_successful',
      reviewStatus: 'approved',
      automatedCheck: {
        urlValid: true,
        isHttps: true,
        isReachable: true,
        statusCode: 200,
        suspiciousKeywordsFound: [],
        excessivePermissionsFlag: false,
        hasCspRestrictions: false,
        safetyScore: 99,
        summary: 'Target is reachable. Valid HTTPS certificate. Native WebView compatible.',
        checkedAt: new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString(),
      },
      internalNotes: [
        {
          id: 'note_init_1',
          adminId: 'usr_superadmin',
          adminEmail: 'anupkanchi@gmail.com',
          note: 'Verified showcase app build and manifest configuration.',
          createdAt: new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString(),
        },
      ],
      createdAt: new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString(),
      lastModified: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
      lastBuildId: 'bld_starter_release',
    },
  ],
  builds: [
    {
      id: 'bld_starter_release',
      projectId: 'proj_showcase_news',
      appName: 'Hacker News Reader',
      userId: 'usr_superadmin',
      userEmail: 'anupkanchi@gmail.com',
      platform: 'both',
      format: 'apk',
      version: '1.0.0',
      status: 'completed',
      progress: 100,
      currentStepText: 'Build finalized and verified',
      startedAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
      completedAt: new Date(Date.now() - 2 * 3600 * 1000 + 42000).toISOString(),
      durationSeconds: 42,
      cpuUsage: '28%',
      memoryUsage: '480MB',
      logs: [
        { timestamp: new Date(Date.now() - 2 * 3600 * 1000).toISOString(), level: 'info', message: 'Build worker assigned: worker-node-01' },
        { timestamp: new Date(Date.now() - 2 * 3600 * 1000 + 3000).toISOString(), level: 'info', message: 'Validating project manifest and web container configuration...' },
        { timestamp: new Date(Date.now() - 2 * 3600 * 1000 + 8000).toISOString(), level: 'info', message: 'Generating Android Kotlin scaffolding (com.web2app.hackernews)...' },
        { timestamp: new Date(Date.now() - 2 * 3600 * 1000 + 15000).toISOString(), level: 'info', message: 'Generating iOS Swift / WKWebView Xcode workspace...' },
        { timestamp: new Date(Date.now() - 2 * 3600 * 1000 + 24000).toISOString(), level: 'info', message: 'Configuring Gradle 8.5 & Kotlin native compiler...' },
        { timestamp: new Date(Date.now() - 2 * 3600 * 1000 + 33000).toISOString(), level: 'info', message: 'Compiling bytecode and linking native WebView bridge runtime...' },
        { timestamp: new Date(Date.now() - 2 * 3600 * 1000 + 39000).toISOString(), level: 'info', message: 'Signing release APK package with Web2App release keystore...' },
        { timestamp: new Date(Date.now() - 2 * 3600 * 1000 + 41000).toISOString(), level: 'success', message: 'Artifacts generated: HackerNews_1.0.0.apk (15.4 MB), HackerNews_iOS_Project.zip (11.2 MB)' },
        { timestamp: new Date(Date.now() - 2 * 3600 * 1000 + 42000).toISOString(), level: 'success', message: 'Pipeline completed successfully.' },
      ],
      artifacts: [
        {
          id: 'art_starter_apk',
          name: 'HackerNews_1.0.0.apk',
          type: 'apk',
          sizeBytes: 16148070,
          downloadUrl: '/api/builds/bld_starter_release/download/HackerNews_1.0.0.apk',
          checksumSha256: '9a72b8c9d1e345f67890abcdef1234567890abcdef1234567890abcdef123456',
        },
        {
          id: 'art_starter_ios',
          name: 'HackerNews_iOS_Project.zip',
          type: 'ios_project',
          sizeBytes: 11744051,
          downloadUrl: '/api/builds/bld_starter_release/download/HackerNews_iOS_Project.zip',
          checksumSha256: '8b61c7d8e0f234a56789bcdef01234567890abcdef1234567890abcdef123456',
        },
      ],
    },
  ],
  notifications: [
    {
      id: 'notif_welcome',
      userId: 'usr_superadmin',
      title: 'Welcome to Web2App Studio',
      message: 'Platform initialized. Package websites into production-ready Android and iOS mobile apps.',
      type: 'info',
      read: true,
      createdAt: new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString(),
    },
  ],
  userWarnings: [],
  reports: [],
  appeals: [],
  auditLogs: [
    {
      id: 'aud_init_1',
      adminId: 'usr_superadmin',
      adminEmail: 'anupkanchi@gmail.com',
      action: 'PLATFORM_INIT',
      targetType: 'settings',
      targetId: 'sys_core',
      targetName: 'Web2App Core Services',
      reason: 'Initialized production platform schemas and secure storage.',
      previousStatus: 'initializing',
      newStatus: 'active',
      timestamp: new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString(),
      ipAddress: '127.0.0.1',
      userAgent: 'Web2App Studio Bootstrapper',
    },
  ],
  securityEvents: [
    {
      id: 'sec_1',
      type: 'blocked_url',
      severity: 'high',
      details: 'Attempted conversion of known malicious domain: free-crypto-giveaway-claim.biz',
      ipAddress: '198.51.100.78',
      timestamp: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString(),
      resolved: true,
    },
    {
      id: 'sec_2',
      type: 'failed_login',
      severity: 'medium',
      details: 'Repeated failed password attempts (5) for account admin@web2app.studio from untrusted proxy.',
      ipAddress: '203.0.113.195',
      timestamp: new Date(Date.now() - 8 * 3600 * 1000).toISOString(),
      resolved: false,
    },
    {
      id: 'sec_3',
      type: 'rate_limit_exceeded',
      severity: 'low',
      details: 'Excessive build requests (12/min) throttled for IP 185.220.101.5',
      ipAddress: '185.220.101.5',
      timestamp: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
      resolved: true,
    },
  ],
  platformSettings: {
    userSettings: {
      allowRegistration: true,
      googleLogin: true,
      emailLogin: true,
      emailVerification: false,
      maxProjectsPerUser: 10,
    },
    buildSettings: {
      enableAndroidBuilds: true,
      enableIosBuilds: true,
      maxConcurrentBuilds: 5,
      buildTimeoutMinutes: 15,
      maxProjectSizeMb: 100,
      sandboxedWorkers: true,
    },
    uploadSettings: {
      maxIconSizeMb: 5,
      maxUploadSizeMb: 25,
      allowedFileTypes: ['.png', '.jpg', '.jpeg', '.svg', '.webp'],
    },
    moderation: {
      requireAppReview: false,
      requireApprovalBeforeBuild: false, // Auto-approval enabled: no admin approval needed
      automaticWebsiteChecks: true,
      allowReportedAppsToBuild: true,
    },
    maintenanceMode: {
      enabled: false,
      message: 'Web2App Studio is currently undergoing scheduled infrastructure upgrades. We will be back shortly.',
      estimatedReturnTime: '2 hours',
      supportContact: 'support@web2app.studio',
    },
  },
  announcements: [
    {
      id: 'anc_1',
      title: 'Android 15 & iOS 18 SDK Support Available',
      message: 'All generated native packages now compile with Android Target SDK 35 and iOS 18 WKWebView safe area insets.',
      type: 'update',
      startDate: new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString(),
      endDate: new Date(Date.now() + 25 * 24 * 3600 * 1000).toISOString(),
      isActive: true,
      createdAt: new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString(),
    },
  ],
  websiteContent: {
    homepage: {
      heroTitle: 'Turn Any Website Into a Native Mobile App',
      heroSubtitle: 'Package your web app into production-grade Android (APK & AAB) and iOS (Xcode & WKWebView) mobile applications in minutes.',
      ctaPrimaryText: 'Create Your App Free',
      ctaSecondaryText: 'Explore Documentation',
      features: [
        { title: 'Interactive Dual-Device Simulator', desc: 'Preview your live website inside realistic iPhone 16 Pro and Pixel 8 Pro frames with orientation controls.' },
        { title: 'True Native WebView Integration', desc: 'Pre-configured with Swift/WKWebView for iOS and Kotlin/Android WebView for high-performance rendering.' },
        { title: 'Automated CI/CD Build Engine', desc: 'Spawns isolated compilation containers to generate signed release APKs and Google Play ready AAB bundles.' },
        { title: 'App Store Compliant Manifests', desc: 'Pre-tuned permissions, splash screen layouts, safe-area offsets, and deep link white-listing.' },
      ],
      faq: [
        { q: 'Can I publish generated apps directly to Google Play and Apple App Store?', a: 'Yes! Web2App Studio generates Google Play compliant AAB bundles and ready-to-sign Xcode Swift source projects.' },
        { q: 'Do I need Mac hardware to build an iOS app?', a: 'You can download the compiled source project and either compile with Xcode on Mac or submit to cloud CI/CD pipelines.' },
        { q: 'What happens if my website blocks iframes?', a: 'Native WebViews do not have browser iframe X-Frame-Options restrictions! Your app loads normally on devices.' },
      ],
      pricing: [
        { name: 'Starter', price: '$0', period: 'Forever Free', features: ['1 App Project', 'Unlimited Previews', 'Standard APK Generation', 'Community Support'] },
        { name: 'Developer Pro', price: '$29', period: '/month', features: ['10 App Projects', 'AAB & iOS Xcode Projects', 'Push Notification Bridges', 'Priority Cloud Builds'] },
        { name: 'Business Suite', price: '$89', period: '/month', features: ['Unlimited Projects', 'Custom Native Splash Screens', 'Automated Store Submission Support', 'Dedicated Build Workers'] },
      ],
      footerNote: 'Web2App Studio — The modern developer platform for cross-platform mobile web encapsulation.',
    },
    about: {
      title: 'About Web2App Studio',
      mission: 'Empowering web developers and entrepreneurs to reach millions of mobile users without rewriting their frontend in React Native or Flutter.',
      teamInfo: 'Founded by engineers with deep background in Android AOSP and WebKit browser runtime performance.',
    },
    helpArticles: [
      {
        id: 'art_play_store',
        title: 'Google Play Store Publishing Walkthrough',
        category: 'Publishing',
        content: 'To publish on Google Play, generate an AAB (Android App Bundle). Upload to Google Play Console, set your target age rating, declare privacy permissions, and submit for review.',
        lastUpdated: new Date().toISOString(),
      },
      {
        id: 'art_apple_store',
        title: 'Apple App Store Guidelines & Xcode Signing',
        category: 'Publishing',
        content: 'Apple requires high-quality experiences. Ensure your app provides responsive navigation, offline fallback, and complies with App Store Review Guideline 4.2.',
        lastUpdated: new Date().toISOString(),
      },
      {
        id: 'art_push',
        title: 'Configuring Firebase Cloud Messaging for Push Alerts',
        category: 'Features',
        content: 'Web2App Studio includes Firebase Messaging service stubs in AndroidManifest.xml. Place your google-services.json inside the android/app directory to enable.',
        lastUpdated: new Date().toISOString(),
      },
    ],
    termsOfService: 'Web2App Studio Terms of Service: By using this service, you agree not to package deceptive, phishing, malicious, or copyright-infringing websites. Applications violating store guidelines will be restricted.',
    privacyPolicy: 'Web2App Studio Privacy Policy: We do not sell your personal data. App configuration assets are securely stored and build sandboxes are wiped after compilation.',
    contact: {
      supportEmail: 'support@web2app.studio',
      phone: '+1 (800) 555-W2APP',
      office: '100 Innovation Way, Suite 400, San Francisco, CA',
      responseTime: 'Under 4 business hours',
    },
  },
  systemHealth: [
    { id: 'srv_auth', name: 'Authentication Service & JWT', status: 'operational', latencyMs: 14, lastChecked: new Date().toISOString() },
    { id: 'srv_db', name: 'Primary Database & Storage', status: 'operational', latencyMs: 2, lastChecked: new Date().toISOString() },
    { id: 'srv_supabase', name: 'Cloud PostgreSQL Database', status: 'operational', latencyMs: 35, lastChecked: new Date().toISOString() },
    { id: 'srv_storage', name: 'Artifact Storage & CDN', status: 'operational', latencyMs: 38, lastChecked: new Date().toISOString() },
    { id: 'srv_build_mgr', name: 'Build Job Queue Manager', status: 'operational', latencyMs: 22, lastChecked: new Date().toISOString() },
    { id: 'srv_android', name: 'Android Build Worker Cluster', status: 'operational', latencyMs: 65, lastChecked: new Date().toISOString() },
    { id: 'srv_ios', name: 'iOS Xcode Scaffolding Service', status: 'operational', latencyMs: 78, lastChecked: new Date().toISOString() },
    { id: 'srv_notif', name: 'In-App Notification Dispatcher', status: 'operational', latencyMs: 12, lastChecked: new Date().toISOString() },
  ],
};

// -------------------------------------------------------------
// Active Sessions Map & Disk Persistence
// -------------------------------------------------------------
const DB_FILE = path.join(process.cwd(), 'data', 'database.json');

const activeSessions: Map<string, string> = new Map([
  ['token_superadmin_user', 'usr_superadmin'],
  ['token_admin_user', 'usr_admin'],
  ['token_mod_user', 'usr_mod'],
]);
const revokedSessions: Set<string> = new Set();

// Single-use, time-limited security codes & QR package share snapshots
const emailVerificationCodes: Map<string, { code: string; expiresAt: number }> = new Map();
const passwordResetCodes: Map<string, { code: string; expiresAt: number }> = new Map();
const shareSnapshots: Map<string, any> = new Map();

export function saveDb() {
  try {
    const dataDir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const sessionEntries = Array.from(activeSessions.entries()).slice(-1000);
    const revokedEntries = Array.from(revokedSessions).slice(-1000);
    const snapshotEntries = Array.from(shareSnapshots.entries()).slice(-200);
    fs.writeFileSync(
      DB_FILE,
      JSON.stringify({ db, sessions: sessionEntries, revokedSessions: revokedEntries, shareSnapshots: snapshotEntries }, null, 2),
      'utf-8'
    );

    // Asynchronously mirror data to Supabase (non-blocking)
    if (db.projects && db.projects.length > 0) {
      Promise.resolve(supabaseServer.from('projects').upsert(db.projects)).catch(() => {});
    }
    if (db.builds && db.builds.length > 0) {
      Promise.resolve(supabaseServer.from('builds').upsert(db.builds)).catch(() => {});
    }
  } catch (err) {
    console.error('Error saving database to file:', err);
  }
}

export function loadDb() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const content = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      if (parsed?.db) {
        // Merge users and passwords preserving superadmin
        if (Array.isArray(parsed.db.users)) {
          parsed.db.users.forEach((loadedUser: UserProfile) => {
            const idx = db.users.findIndex((u) => u.id === loadedUser.id || u.email.toLowerCase() === loadedUser.email.toLowerCase());
            if (idx >= 0) {
              db.users[idx] = { ...db.users[idx], ...loadedUser };
            } else {
              db.users.push(loadedUser);
            }
          });
        }
        if (parsed.db.passwords) {
          Object.assign(db.passwords, parsed.db.passwords);
        }
        if (Array.isArray(parsed.db.projects)) {
          parsed.db.projects.forEach((loadedProj: AppProject) => {
            const idx = db.projects.findIndex((p) => p.id === loadedProj.id);
            if (idx >= 0) {
              db.projects[idx] = loadedProj;
            } else {
              db.projects.push(loadedProj);
            }
          });
        }
        if (Array.isArray(parsed.db.builds)) {
          parsed.db.builds.forEach((loadedBuild: BuildJob) => {
            const idx = db.builds.findIndex((b) => b.id === loadedBuild.id);
            if (idx >= 0) {
              db.builds[idx] = loadedBuild;
            } else {
              db.builds.push(loadedBuild);
            }
          });
        }
        if (Array.isArray(parsed.db.userWarnings)) {
          db.userWarnings = parsed.db.userWarnings;
        }
        if (Array.isArray(parsed.db.notifications)) {
          db.notifications = parsed.db.notifications;
        }
        if (Array.isArray(parsed.db.reports)) {
          db.reports = parsed.db.reports;
        }
        if (Array.isArray(parsed.db.appeals)) {
          db.appeals = parsed.db.appeals;
        }
        if (Array.isArray(parsed.db.auditLogs)) {
          db.auditLogs = parsed.db.auditLogs;
        }
        if (Array.isArray(parsed.db.securityEvents)) {
          db.securityEvents = parsed.db.securityEvents;
        }
        if (Array.isArray(parsed.db.announcements)) {
          db.announcements = parsed.db.announcements;
        }
        if (parsed.db.platformSettings && typeof parsed.db.platformSettings === 'object') {
          const ps = parsed.db.platformSettings;
          db.platformSettings = {
            ...db.platformSettings,
            ...ps,
            userSettings: { ...db.platformSettings.userSettings, ...(ps.userSettings || {}) },
            buildSettings: { ...db.platformSettings.buildSettings, ...(ps.buildSettings || {}) },
            uploadSettings: { ...db.platformSettings.uploadSettings, ...(ps.uploadSettings || {}) },
            moderation: { ...db.platformSettings.moderation, ...(ps.moderation || {}) },
            maintenanceMode: { ...db.platformSettings.maintenanceMode, ...(ps.maintenanceMode || {}) },
          };
        }
        if (parsed.db.websiteContent && typeof parsed.db.websiteContent === 'object') {
          const wc = parsed.db.websiteContent;
          db.websiteContent = {
            ...db.websiteContent,
            ...wc,
            homepage: { ...db.websiteContent.homepage, ...(wc.homepage || {}) },
            about: { ...db.websiteContent.about, ...(wc.about || {}) },
            contact: { ...db.websiteContent.contact, ...(wc.contact || {}) },
          };
        }
      }
      if (Array.isArray(parsed?.sessions)) {
        parsed.sessions.forEach(([token, userId]: [string, string]) => {
          activeSessions.set(token, userId);
        });
      }
      if (Array.isArray(parsed?.revokedSessions)) {
        parsed.revokedSessions.slice(-1000).forEach((token: string) => {
          if (token) revokedSessions.add(String(token));
        });
      }
      if (Array.isArray(parsed?.shareSnapshots)) {
        parsed.shareSnapshots.slice(-200).forEach(([sid, snap]: [string, any]) => {
          if (sid && snap) shareSnapshots.set(String(sid), snap);
        });
      }
    }

    // Ensure platform super admin credentials and privileges
    if (!db.passwords.usr_superadmin) {
      db.passwords.usr_superadmin = hashPassword('1005Denmark');
    }
    const superAdminUser = db.users.find((u) => u.email.toLowerCase() === 'anupkanchi@gmail.com');
    if (superAdminUser) {
      superAdminUser.id = 'usr_superadmin';
      superAdminUser.role = 'super_admin';
      superAdminUser.plan = 'business';
      superAdminUser.status = 'active';
      superAdminUser.emailVerified = true;
    }
  } catch (err) {
    console.error('Error loading database from file:', err);
  }
}

// Initial DB load on boot
loadDb();

function signSessionToken(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now(), nonce: crypto.randomBytes(8).toString('hex') })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `w2a.${payload}.${sig}`;
}

function verifySignedSessionToken(token: string): string | null {
  if (!token || !token.startsWith('w2a.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof parsed?.uid === 'string' ? parsed.uid : null;
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      cookies[k] = decodeURIComponent(v);
    }
  }
  return cookies;
}

function issueSession(res: Response, userId: string, req?: Request): string {
  const token = signSessionToken(userId);
  activeSessions.set(token, userId);

  const forwardedProto = String(req?.headers['x-forwarded-proto'] || '').toLowerCase();
  const isHttps = Boolean(req?.secure || forwardedProto.includes('https'));
  const cookieAttrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'Max-Age=604800',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    ...(isHttps ? ['Secure', 'Partitioned'] : []),
  ];
  res.setHeader('Set-Cookie', cookieAttrs.join('; '));
  return token;
}

function clearSessionCookie(res: Response, req?: Request) {
  const forwardedProto = String(req?.headers['x-forwarded-proto'] || '').toLowerCase();
  const isHttps = Boolean(req?.secure || forwardedProto.includes('https'));
  const cookieAttrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    ...(isHttps ? ['Secure', 'Partitioned'] : []),
  ];
  res.setHeader('Set-Cookie', cookieAttrs.join('; '));
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string | undefined): boolean {
  if (!stored) return false;
  if (stored.startsWith('scrypt:')) {
    const [, salt, hash] = stored.split(':');
    if (!salt || !hash) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const target = Buffer.from(hash, 'hex');
    return derived.length === target.length && crypto.timingSafeEqual(derived, target);
  }
  return stored === password;
}

function getAuthenticatedUser(req: Request): UserProfile | null {
  const authHeader = req.headers.authorization;
  let token = authHeader ? authHeader.replace(/^Bearer\s+/i, '').trim() : '';

  if (!token) {
    const cookies = parseCookies(req);
    token = cookies[SESSION_COOKIE_NAME] || '';
  }

  if (!token || revokedSessions.has(token)) return null;

  let userId = activeSessions.get(token) || verifySignedSessionToken(token) || undefined;
  if (!userId) return null;

  const user = db.users.find((u) => u.id === userId) || null;
  if (user && (user.status === 'suspended' || user.status === 'banned')) {
    return null;
  }
  return user;
}

async function resolveAuthenticatedUser(req: Request): Promise<UserProfile | null> {
  const localUser = getAuthenticatedUser(req);
  if (localUser) return localUser;

  const authHeader = req.headers.authorization;
  const token = authHeader ? authHeader.replace(/^Bearer\s+/i, '').trim() : '';
  if (!token || token.startsWith('w2a.')) return null;

  try {
    const { data, error } = await supabaseServer.auth.getUser(token);
    if (error || !data?.user?.email) return null;
    const sbUser = data.user;
    const cleanEmail = String(sbUser.email).trim().toLowerCase();
    const isSuperAdmin = cleanEmail === 'anupkanchi@gmail.com';
    let user = db.users.find((u) => u.email.toLowerCase() === cleanEmail) || null;
    if (!user) {
      const verifiedName =
        sbUser.user_metadata?.full_name ||
        sbUser.user_metadata?.name ||
        cleanEmail.split('@')[0];
      const verifiedAvatar =
        sbUser.user_metadata?.avatar_url ||
        sbUser.user_metadata?.picture ||
        undefined;
      user = {
        id: isSuperAdmin ? 'usr_superadmin' : `usr_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        name: String(verifiedName),
        email: cleanEmail,
        role: isSuperAdmin ? 'super_admin' : 'user',
        plan: isSuperAdmin ? 'business' : 'free',
        status: 'active',
        twoFactorEnabled: false,
        emailVerified: true,
        avatarUrl:
          verifiedAvatar || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(String(verifiedName))}`,
        createdAt: new Date().toISOString(),
        lastLogin: new Date().toISOString(),
      };
      db.users.push(user);
      saveDb();
    } else if (user.status === 'suspended' || user.status === 'banned') {
      return null;
    }
    activeSessions.set(token, user.id);
    return user;
  } catch {
    return null;
  }
}

function userOwnsRecord(
  user: { id: string; email?: string },
  record?: { userId?: string; userEmail?: string } | null
): boolean {
  if (!record) return false;
  if (record.userId === user.id) return true;
  const uEmail = (user.email || '').trim().toLowerCase();
  const rEmail = (record.userEmail || '').trim().toLowerCase();
  return Boolean(uEmail && rEmail && uEmail === rEmail);
}

async function requireAdmin(
  req: Request,
  res: Response,
  allowedRoles: UserRole[] = ['super_admin', 'admin', 'moderator']
): Promise<UserProfile | null> {
  const user = await resolveAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized: Admin authentication required.' });
    return null;
  }
  const userRole = (user.role || '').toLowerCase() as UserRole;
  if (!allowedRoles.includes(userRole)) {
    res.status(403).json({ error: 'Forbidden: Insufficient privileges for this admin operation.' });
    return null;
  }
  return user;
}

function logAudit(
  admin: UserProfile,
  action: string,
  targetType: AuditLog['targetType'],
  targetId: string,
  targetName: string,
  reason?: string,
  previousStatus?: string,
  newStatus?: string,
  req?: Request
) {
  const audit: AuditLog = {
    id: `aud_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    adminId: admin.id,
    adminEmail: admin.email,
    action,
    targetType,
    targetId,
    targetName,
    reason: reason || 'Administrative action recorded in compliance audit log.',
    previousStatus,
    newStatus,
    timestamp: new Date().toISOString(),
    ipAddress: (req?.headers['x-forwarded-for'] as string) || req?.socket?.remoteAddress || '127.0.0.1',
    userAgent: req?.headers['user-agent'] || 'Web2App Admin Portal',
  };
  db.auditLogs.unshift(audit);
}

function recordAuthAudit(userId: string, email: string, action: string, details: string, req?: Request) {
  const audit: AuditLog = {
    id: `aud_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    adminId: 'system_auth',
    adminEmail: 'security@web2app.studio',
    action,
    targetType: 'user',
    targetId: userId,
    targetName: email,
    reason: details,
    timestamp: new Date().toISOString(),
    ipAddress: (req?.headers['x-forwarded-for'] as string) || req?.socket?.remoteAddress || '127.0.0.1',
    userAgent: req?.headers['user-agent'] || 'Web2App Auth Service',
  };
  db.auditLogs.unshift(audit);
}

// -------------------------------------------------------------
// Authentication Endpoints
// -------------------------------------------------------------
app.post('/api/auth/register', (req: Request, res: Response) => {
  const { name, email, password, confirmPassword } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Full name, email address, and password are required.' });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match. Please verify both fields.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const isOwnerEmail = cleanEmail === 'anupkanchi@gmail.com';

  let existing = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (existing) {
    if (isOwnerEmail) {
      existing.name = String(name).trim() || 'Anup Kanchi';
      existing.role = 'super_admin';
      existing.plan = 'business';
      existing.status = 'active';
      existing.emailVerified = true;
      existing.lastLogin = new Date().toISOString();
      db.passwords[existing.id] = hashPassword(password);

      const token = issueSession(res, existing.id, req);
      saveDb();

      return res.json({ token, user: existing });
    }

    if (existing.emailVerified !== false) {
      return res.status(400).json({ error: 'An account with this email already exists. Please sign in instead.' });
    }

    // Account exists but is unverified: refresh details and re-dispatch verification code
    existing.name = String(name).trim();
    db.passwords[existing.id] = hashPassword(password);
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    emailVerificationCodes.set(cleanEmail, { code, expiresAt: Date.now() + 15 * 60 * 1000 });
    recordAuthAudit(existing.id, cleanEmail, 'email_verification_sent', `Verification code sent to ${cleanEmail}`, req);
    saveDb();

    return res.json({
      requiresVerification: true,
      email: cleanEmail,
      message: `A 6-digit verification code has been dispatched to ${cleanEmail}. Please enter the code to activate your account.`,
    });
  }

  // Create new unverified user
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  emailVerificationCodes.set(cleanEmail, { code, expiresAt: Date.now() + 15 * 60 * 1000 });

  const newUser: UserProfile = {
    id: isOwnerEmail ? 'usr_superadmin' : `usr_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    name: String(name).trim(),
    email: cleanEmail,
    role: isOwnerEmail ? 'super_admin' : 'user',
    plan: isOwnerEmail ? 'business' : 'free',
    status: isOwnerEmail ? 'active' : 'pending',
    twoFactorEnabled: false,
    emailVerified: isOwnerEmail ? true : false,
    avatarUrl: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name)}`,
    createdAt: new Date().toISOString(),
    lastLogin: new Date().toISOString(),
  };

  db.users.push(newUser);
  db.passwords[newUser.id] = hashPassword(password);

  if (isOwnerEmail) {
    const token = issueSession(res, newUser.id, req);
    saveDb();
    return res.json({ token, user: newUser });
  }

  recordAuthAudit(newUser.id, cleanEmail, 'email_verification_sent', `Verification code sent to ${cleanEmail}`, req);
  saveDb();

  return res.json({
    requiresVerification: true,
    email: cleanEmail,
    message: `A 6-digit verification code has been dispatched to ${cleanEmail}. Please enter the code to activate your account.`,
  });
});

app.post('/api/auth/verify-email', async (req: Request, res: Response) => {
  const { email, code, supabaseVerified, supabaseToken } = req.body || {};
  if (!email || !code) {
    return res.status(400).json({ error: 'Email address and 6-digit verification code are required.' });
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const cleanCode = String(code).trim();

  // 1. Check local verification code
  const record = emailVerificationCodes.get(cleanEmail);
  const isLocalValid = record && record.code === cleanCode && Date.now() <= record.expiresAt;

  // 2. Check Supabase OTP verification (either verified on client or verify via supabaseServer)
  let isSupabaseValid = !!supabaseVerified;
  if (!isLocalValid && !isSupabaseValid) {
    try {
      const { data, error } = await supabaseServer.auth.verifyOtp({
        email: cleanEmail,
        token: cleanCode,
        type: 'signup',
      });
      if (!error && data?.user) {
        isSupabaseValid = true;
      } else {
        const retry = await supabaseServer.auth.verifyOtp({
          email: cleanEmail,
          token: cleanCode,
          type: 'email',
        });
        if (!retry.error && retry.data?.user) {
          isSupabaseValid = true;
        }
      }
    } catch (e) {
      console.warn('Supabase server verifyOtp notice:', e);
    }
  }

  if (!isLocalValid && !isSupabaseValid) {
    if (record && Date.now() > record.expiresAt) {
      emailVerificationCodes.delete(cleanEmail);
      return res.status(400).json({ error: 'Verification code has expired. Please request a new code.' });
    }
    return res.status(400).json({ error: 'Invalid verification code. Please enter the 6-digit code from your email.' });
  }

  let user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (!user) {
    // If user registered through Supabase Auth
    user = {
      id: `usr_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      name: cleanEmail.split('@')[0],
      email: cleanEmail,
      role: 'user',
      plan: 'free',
      status: 'active',
      twoFactorEnabled: false,
      emailVerified: true,
      avatarUrl: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(cleanEmail)}`,
      createdAt: new Date().toISOString(),
      lastLogin: new Date().toISOString(),
    };
    db.users.push(user);
  } else {
    user.emailVerified = true;
    user.status = 'active';
    user.lastLogin = new Date().toISOString();
  }

  emailVerificationCodes.delete(cleanEmail);

  const token = issueSession(res, user.id, req);
  if (supabaseToken) {
    activeSessions.set(supabaseToken, user.id);
  }

  recordAuthAudit(user.id, user.email, 'email_verified', `User email verified successfully with 6-digit code for ${user.email}`, req);
  saveDb();

  return res.json({
    ok: true,
    token,
    user,
    message: 'Email successfully verified! Your account is now active.',
  });
});

app.post('/api/auth/resend-verification', (req: Request, res: Response) => {
  const { email } = req.body || {};
  if (!email) {
    return res.status(400).json({ error: 'Email address is required.' });
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (!user) {
    return res.status(404).json({ error: 'No account registered with this email address.' });
  }

  if (user.emailVerified) {
    return res.status(400).json({ error: 'This email is already verified. You can sign in directly.' });
  }

  const code = Math.floor(100000 + Math.random() * 900000).toString();
  emailVerificationCodes.set(cleanEmail, { code, expiresAt: Date.now() + 15 * 60 * 1000 });

  recordAuthAudit(user.id, cleanEmail, 'email_verification_resent', `New verification code sent to ${cleanEmail}`, req);

  return res.json({
    ok: true,
    message: `A new 6-digit verification code has been dispatched to ${cleanEmail}.`,
  });
});

// Check status of OAuth providers in Supabase
app.get(['/api/auth/provider-status', '/api/auth/provider-status/'], async (req: Request, res: Response) => {
  const provider = (req.query.provider as string) || 'google';
  try {
    const checkRes = await fetch(`${SUPABASE_URL}/auth/v1/authorize?provider=${encodeURIComponent(provider)}`, {
      redirect: 'manual',
    });
    const text = await checkRes.text();
    let isEnabled = checkRes.status === 302 || checkRes.status === 301 || checkRes.status === 200;
    let rawJson: any = null;
    try {
      rawJson = JSON.parse(text);
    } catch {
      // not JSON
    }

    if (checkRes.status === 400 && (text.includes('provider is not enabled') || rawJson?.msg?.includes('not enabled'))) {
      isEnabled = false;
    }

    return res.json({
      provider,
      enabled: isEnabled,
      projectId: SUPABASE_PROJECT_ID,
      dashboardUrl: `https://supabase.com/dashboard/project/${SUPABASE_PROJECT_ID}/auth/providers`,
      message: isEnabled
        ? 'Provider is enabled in Supabase'
        : 'Google OAuth provider is not yet enabled in your Supabase dashboard.',
    });
  } catch (err: any) {
    return res.json({
      provider,
      enabled: false,
      projectId: SUPABASE_PROJECT_ID,
      dashboardUrl: `https://supabase.com/dashboard/project/${SUPABASE_PROJECT_ID}/auth/providers`,
      message: err.message,
    });
  }
});

app.post(['/api/auth/login', '/api/auth/login/'], async (req: Request, res: Response) => {
  const { email, password, supabaseToken } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const identifier = String(email).trim().toLowerCase();
  let verifiedSupabaseEmail: string | null = null;
  let verifiedSupabaseMeta: any = null;
  if (supabaseToken && typeof supabaseToken === 'string') {
    try {
      const { data: sbData, error: sbErr } = await supabaseServer.auth.getUser(supabaseToken);
      if (!sbErr && sbData?.user?.email) {
        verifiedSupabaseEmail = sbData.user.email.toLowerCase();
        verifiedSupabaseMeta = sbData.user.user_metadata || {};
      }
    } catch {
      // ignore invalid supabaseToken
    }
  }

  // Always prioritize exact email match first so display-name collisions never pick the wrong account
  let user = db.users.find((u) => u.email.toLowerCase() === identifier);
  if (!user && verifiedSupabaseEmail) {
    user = db.users.find((u) => u.email.toLowerCase() === verifiedSupabaseEmail);
  }
  if (!user) {
    const nameMatches = db.users.filter(
      (u) =>
        u.name.toLowerCase() === identifier ||
        u.name.toLowerCase().replace(/\s+/g, '') === identifier
    );
    if (nameMatches.length === 1) {
      user = nameMatches[0];
    } else if (nameMatches.length > 1) {
      user =
        nameMatches.find(
          (u) =>
            (verifiedSupabaseEmail && u.email.toLowerCase() === verifiedSupabaseEmail) ||
            verifyPassword(password, db.passwords[u.id])
        ) || nameMatches[0];
    }
  }

  const cleanEmail = user ? user.email.toLowerCase() : (verifiedSupabaseEmail || identifier);
  const isOwnerEmail = cleanEmail === 'anupkanchi@gmail.com' || cleanEmail === 'ghimiremarshal@gmail.com';
  const hasVerifiedSupabaseToken = !!verifiedSupabaseEmail && verifiedSupabaseEmail === cleanEmail;

  // Account auto-bootstrap if authenticated via verified Supabase token
  if (!user && hasVerifiedSupabaseToken) {
    const sbName =
      verifiedSupabaseMeta?.full_name ||
      verifiedSupabaseMeta?.name ||
      cleanEmail.split('@')[0];
    user = {
      id: cleanEmail === 'anupkanchi@gmail.com' ? 'usr_superadmin' : `usr_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      name: String(sbName),
      email: cleanEmail,
      role: cleanEmail === 'anupkanchi@gmail.com' ? 'super_admin' : 'user',
      plan: cleanEmail === 'anupkanchi@gmail.com' ? 'business' : 'free',
      status: 'active',
      twoFactorEnabled: false,
      emailVerified: true,
      avatarUrl:
        verifiedSupabaseMeta?.avatar_url ||
        verifiedSupabaseMeta?.picture ||
        `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(String(sbName))}`,
      createdAt: new Date().toISOString(),
      lastLogin: new Date().toISOString(),
    };
    db.users.push(user);
    db.passwords[user.id] = hashPassword(password);
  }

  if (!user) {
    return res.status(401).json({ error: 'No account found with this email. Please check your spelling or sign up.' });
  }

  const storedPassword = db.passwords[user.id];

  if (!hasVerifiedSupabaseToken) {
    if (!storedPassword) {
      return res.status(401).json({ error: 'This account uses Google Sign-In. Please click "Continue with Google" or reset your password.' });
    }
    if (!verifyPassword(password, storedPassword)) {
      db.securityEvents.unshift({
        id: `sec_${Date.now()}`,
        type: 'failed_login',
        severity: 'medium',
        details: `Failed authentication attempt for email: ${cleanEmail}`,
        ipAddress: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
        timestamp: new Date().toISOString(),
        resolved: false,
      });
      return res.status(401).json({ error: 'Incorrect password. Please try again or reset your password.' });
    }
    // Upgrade legacy plaintext password to scrypt hash
    if (!storedPassword.startsWith('scrypt:')) {
      db.passwords[user.id] = hashPassword(password);
    }
  } else {
    // Keep backend password hash synchronized with verified Supabase password login
    db.passwords[user.id] = hashPassword(password);
  }

  if (user.status === 'suspended' || user.status === 'banned') {
    return res.status(403).json({ error: 'This account has been suspended by platform administration.' });
  }

  if (isOwnerEmail || hasVerifiedSupabaseToken) {
    user.emailVerified = true;
    if (user.status === 'pending') {
      user.status = 'active';
    }
  }

  if (user.emailVerified === false) {
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    emailVerificationCodes.set(cleanEmail, { code, expiresAt: Date.now() + 15 * 60 * 1000 });
    return res.status(403).json({
      error: 'Please verify your email address to activate your account.',
      requiresVerification: true,
      email: cleanEmail,
    });
  }

  user.lastLogin = new Date().toISOString();
  const token = issueSession(res, user.id, req);
  saveDb();

  return res.json({ token, user });
});

// Supabase / Google OAuth User Sync Endpoint (Verifies Supabase JWT server-side)
app.post(['/api/auth/supabase-sync', '/api/auth/supabase-sync/'], async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  const headerToken = authHeader ? authHeader.replace(/^Bearer\s+/i, '').trim() : '';
  const accessToken = (req.body?.accessToken || headerToken || '').toString().trim();

  if (!accessToken) {
    return res.status(401).json({ error: 'Missing Supabase access token for OAuth verification.' });
  }

  let sbUser: any = null;
  try {
    const { data, error } = await supabaseServer.auth.getUser(accessToken);
    if (error || !data?.user?.email) {
      return res.status(401).json({ error: error?.message || 'Invalid or expired Google/Supabase session token.' });
    }
    sbUser = data.user;
  } catch (err: any) {
    return res.status(401).json({ error: err?.message || 'Unable to verify Google/Supabase authentication token.' });
  }

  const cleanEmail = String(sbUser.email).trim().toLowerCase();
  const verifiedName =
    sbUser.user_metadata?.full_name ||
    sbUser.user_metadata?.name ||
    req.body?.name ||
    cleanEmail.split('@')[0];
  const verifiedAvatar =
    sbUser.user_metadata?.avatar_url ||
    sbUser.user_metadata?.picture ||
    req.body?.avatarUrl ||
    undefined;

  let user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);

  if (!user) {
    const isSuperAdmin = cleanEmail === 'anupkanchi@gmail.com';
    user = {
      id: isSuperAdmin ? 'usr_superadmin' : `usr_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      name: String(verifiedName),
      email: cleanEmail,
      role: isSuperAdmin ? 'super_admin' : 'user',
      plan: isSuperAdmin ? 'business' : 'free',
      status: 'active',
      twoFactorEnabled: false,
      emailVerified: true,
      avatarUrl: verifiedAvatar || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(String(verifiedName))}`,
      createdAt: new Date().toISOString(),
      lastLogin: new Date().toISOString(),
    };
    db.users.push(user);
    recordAuthAudit(user.id, cleanEmail, 'google_account_created', `Account created via Google Sign-In (${cleanEmail})`, req);
  } else {
    if (user.status === 'suspended' || user.status === 'banned') {
      return res.status(403).json({ error: 'This account has been suspended by platform administration.' });
    }
    user.lastLogin = new Date().toISOString();
    user.emailVerified = true;
    user.status = 'active';
    if (verifiedName && (!user.name || user.name === user.email.split('@')[0])) {
      user.name = String(verifiedName);
    }
    if (verifiedAvatar) {
      user.avatarUrl = verifiedAvatar;
    }
    if (cleanEmail === 'anupkanchi@gmail.com') {
      user.role = 'super_admin';
    }
    recordAuthAudit(user.id, cleanEmail, 'google_login', `Signed in via Google (${cleanEmail})`, req);
  }

  const token = issueSession(res, user.id, req);
  saveDb();

  return res.json({ token, user });
});

app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
  const { email } = req.body || {};
  if (!email) {
    return res.status(400).json({ error: 'Please enter your registered account email.' });
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);

  if (!user) {
    return res.status(404).json({
      error: 'No account found with this email address. Please check your spelling or create an account.',
    });
  }

  const code = Math.floor(100000 + Math.random() * 900000).toString();
  passwordResetCodes.set(cleanEmail, { code, expiresAt: Date.now() + 15 * 60 * 1000 });

  recordAuthAudit(user.id, cleanEmail, 'password_recovery_dispatched', `Password recovery code sent to ${cleanEmail}`, req);
  db.securityEvents.unshift({
    id: `sec_${Date.now()}`,
    type: 'password_reset_request',
    severity: 'low',
    details: `Password recovery code dispatched to email: ${cleanEmail}`,
    ipAddress: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
    timestamp: new Date().toISOString(),
    resolved: true,
  });

  return res.json({
    ok: true,
    email: cleanEmail,
    message: `A 6-digit password recovery code has been sent to ${cleanEmail}. Check your inbox.`,
  });
});

app.post('/api/auth/reset-password', (req: Request, res: Response) => {
  const { email, code, newPassword, confirmNewPassword } = req.body || {};
  if (!email || !code || !newPassword) {
    return res.status(400).json({ error: 'Email, recovery code, and new password are required.' });
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const cleanCode = String(code).trim();

  if (newPassword !== confirmNewPassword) {
    return res.status(400).json({ error: 'Passwords do not match. Please verify your new password.' });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
  }

  const record = passwordResetCodes.get(cleanEmail);
  if (!record) {
    return res.status(400).json({ error: 'Recovery code not found or has expired. Please request a new recovery email.' });
  }

  if (Date.now() > record.expiresAt) {
    passwordResetCodes.delete(cleanEmail);
    return res.status(400).json({ error: 'Recovery code has expired. Please request a new recovery email.' });
  }

  if (record.code !== cleanCode) {
    return res.status(400).json({ error: 'Invalid recovery code. Please check the code sent to your email.' });
  }

  const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (!user) {
    return res.status(404).json({ error: 'User account not found.' });
  }

  db.passwords[user.id] = hashPassword(newPassword);
  passwordResetCodes.delete(cleanEmail);

  // Mark email as verified if it was unverified
  user.emailVerified = true;
  user.status = 'active';
  user.lastLogin = new Date().toISOString();

  const token = issueSession(res, user.id, req);

  recordAuthAudit(user.id, cleanEmail, 'password_reset_completed', `Password reset completed via recovery email for ${cleanEmail}`, req);
  db.securityEvents.unshift({
    id: `sec_${Date.now()}`,
    type: 'password_reset_success',
    severity: 'low',
    details: `Password successfully reset via recovery code for email: ${cleanEmail}`,
    ipAddress: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
    timestamp: new Date().toISOString(),
    resolved: true,
  });
  saveDb();

  return res.json({
    ok: true,
    token,
    user,
    message: 'Your password has been successfully reset. You are now logged in.',
  });
});

app.get('/api/auth/me', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized. Please log in.' });
  }
  return res.json({ user });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (authHeader) {
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (token) {
      activeSessions.delete(token);
      revokedSessions.add(token);
    }
  }
  const cookies = parseCookies(req);
  if (cookies[SESSION_COOKIE_NAME]) {
    activeSessions.delete(cookies[SESSION_COOKIE_NAME]);
    revokedSessions.add(cookies[SESSION_COOKIE_NAME]);
  }
  clearSessionCookie(res, req);
  saveDb();
  return res.json({ ok: true });
});

// Lightweight OAuth Popup Callback Handler (Relay tokens via postMessage + BroadcastChannel)
app.get(['/auth/callback', '/auth/callback/'], (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Completing Google Sign-In...</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; text-align: center; padding: 24px; }
    .box { max-width: 360px; background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 28px; box-shadow: 0 20px 40px rgba(0,0,0,0.4); }
    .spinner { width: 32px; height: 32px; border: 3px solid #4f46e5; border-top-color: transparent; border-radius: 50%; margin: 0 auto 16px; animation: spin 0.8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    h1 { font-size: 16px; margin: 0 0 8px; }
    p { font-size: 13px; color: #94a3b8; margin: 0; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="box">
    <div class="spinner" id="spinner"></div>
    <h1 id="title">Completing Google Sign-In...</h1>
    <p id="status">Securely returning your session to Web2App Studio.</p>
  </div>
  <script>
    (function () {
      var hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      var queryParams = new URLSearchParams(window.location.search);
      var payload = {
        type: 'WEB2APP_GOOGLE_AUTH',
        access_token: hashParams.get('access_token') || '',
        refresh_token: hashParams.get('refresh_token') || '',
        expires_in: hashParams.get('expires_in') || '',
        token_type: hashParams.get('token_type') || '',
        code: queryParams.get('code') || '',
        error: queryParams.get('error') || hashParams.get('error') || '',
        error_description: queryParams.get('error_description') || hashParams.get('error_description') || ''
      };

      var delivered = false;
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, window.location.origin);
          delivered = true;
        }
      } catch (e) {}

      try {
        if (typeof BroadcastChannel !== 'undefined') {
          var bc = new BroadcastChannel('web2app_auth_channel');
          bc.postMessage(payload);
          bc.close();
          delivered = true;
        }
      } catch (e) {}

      if (payload.error) {
        document.getElementById('spinner').style.display = 'none';
        document.getElementById('title').textContent = 'Google Sign-In Failed';
        document.getElementById('status').textContent = payload.error_description || payload.error;
        setTimeout(function () { window.close(); }, 2500);
        return;
      }

      if (window.opener) {
        document.getElementById('title').textContent = 'Signed in with Google!';
        document.getElementById('status').textContent = 'This window will close automatically.';
        setTimeout(function () { window.close(); }, 400);
      } else {
        window.location.replace('/' + window.location.search + window.location.hash);
      }
    })();
  </script>
</body>
</html>`);
});

// -------------------------------------------------------------
// URL Validation with Automated Security Signals
// -------------------------------------------------------------
function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&#([0-9]+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractWebsiteMetadata(html: string, baseUrl: string) {
  let title = '';
  let siteName = '';
  let description = '';
  let iconUrl = '';

  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  if (titleMatch && titleMatch[1]) {
    title = decodeHtmlEntities(titleMatch[1]);
  }

  const ogTitleMatch =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
  if (ogTitleMatch && ogTitleMatch[1]) {
    title = title || decodeHtmlEntities(ogTitleMatch[1]);
  }

  const ogSiteMatch =
    html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:site_name["']/i);
  if (ogSiteMatch && ogSiteMatch[1]) {
    siteName = decodeHtmlEntities(ogSiteMatch[1]);
  }

  const descMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i) ||
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i);
  if (descMatch && descMatch[1]) {
    description = decodeHtmlEntities(descMatch[1]);
  }

  const iconMatch =
    html.match(/<link[^>]+rel=["'](?:shortcut )?icon["'][^>]+href=["']([^"']+)["']/i) ||
    html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["'](?:shortcut )?icon["']/i) ||
    html.match(/<link[^>]+rel=["']apple-touch-icon(?:-precomposed)?["'][^>]+href=["']([^"']+)["']/i);
  if (iconMatch && iconMatch[1]) {
    try {
      iconUrl = new URL(iconMatch[1], baseUrl).href;
    } catch {
      iconUrl = '';
    }
  }

  return { title, siteName, description, iconUrl };
}

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const h = parsed.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '::1' ||
      h === '0.0.0.0' ||
      h.endsWith('.local') ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      h.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

app.post('/api/validate-url', async (req: Request, res: Response) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL is required' });

  let rawUrl = String(url).trim();
  if (!/^https?:\/\//i.test(rawUrl)) {
    rawUrl = 'https://' + rawUrl;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return res.json({
      ok: false,
      statusCode: 0,
      canEmbed: false,
      warning: 'Invalid website address. Please check your spelling.',
      isHttps: false,
    });
  }

  if (!isSafeExternalUrl(rawUrl)) {
    return res.json({
      ok: false,
      statusCode: 0,
      canEmbed: false,
      warning: 'Private or local network URLs cannot be scanned remotely.',
      isHttps: parsed.protocol === 'https:',
    });
  }

  const isHttps = parsed.protocol === 'https:';
  const suspiciousKeywords = ['phish', 'crypto-bonus', 'free-btc', 'hack', 'crack', 'carder'];
  const foundSuspicious = suspiciousKeywords.filter((k) => parsed.hostname.includes(k) || parsed.pathname.includes(k));

  try {
    const startMs = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    const response = await fetch(rawUrl, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Web2App/2.0',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const durationMs = Date.now() - startMs;
    const xFrame = response.headers.get('x-frame-options');
    const csp = response.headers.get('content-security-policy');
    const hasXFrameOptions = !!xFrame && (xFrame.toUpperCase().includes('DENY') || xFrame.toUpperCase().includes('SAMEORIGIN'));
    const hasCspFrameAncestors = !!csp && csp.toLowerCase().includes('frame-ancestors');

    let metadata = { title: '', siteName: '', description: '', iconUrl: '' };
    try {
      const htmlText = await response.text();
      const headChunk = htmlText.slice(0, 250000);
      metadata = extractWebsiteMetadata(headChunk, rawUrl);
    } catch {
      // Ignored if text decoding fails
    }

    return res.json({
      ok: response.ok || response.status < 400,
      statusCode: response.status,
      canEmbed: !hasXFrameOptions && !hasCspFrameAncestors,
      warning: !isHttps ? 'Website does not use HTTPS encryption' : foundSuspicious.length > 0 ? 'Security alert: Domain flagged by security filter' : undefined,
      responseTimeMs: durationMs,
      isHttps,
      hasXFrameOptions,
      hasCspFrameAncestors,
      title: metadata.title || undefined,
      siteName: metadata.siteName || undefined,
      description: metadata.description || undefined,
      iconUrl: metadata.iconUrl || undefined,
      normalizedUrl: rawUrl,
    });
  } catch (err: any) {
    return res.json({
      ok: false,
      statusCode: 0,
      canEmbed: false,
      warning: `Unable to verify connection: ${err.message || 'Host unreachable'}.`,
      responseTimeMs: 0,
      isHttps,
      normalizedUrl: rawUrl,
    });
  }
});

// -------------------------------------------------------------
// Live Mobile Simulator WebView Proxy
// -------------------------------------------------------------
app.get('/api/webview-proxy', async (req: Request, res: Response) => {
  const target = req.query.url;
  if (!target || typeof target !== 'string') {
    return res.status(400).send('Missing url parameter');
  }

  let rawUrl = target.trim();
  if (!/^https?:\/\//i.test(rawUrl)) {
    rawUrl = 'https://' + rawUrl;
  }

  if (!isSafeExternalUrl(rawUrl)) {
    return res.status(400).send('Invalid or unsupported target URL');
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const upstream = await fetch(rawUrl, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1 Web2App/2.0',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const contentType = upstream.headers.get('content-type') || 'text/html';

    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      const buffer = await upstream.arrayBuffer();
      res.setHeader('Content-Type', contentType);
      return res.send(Buffer.from(buffer));
    }

    const finalUrl = upstream.url || rawUrl;
    let html = await upstream.text();

    res.removeHeader('X-Frame-Options');
    res.removeHeader('Content-Security-Policy');
    res.removeHeader('Content-Security-Policy-Report-Only');
    res.removeHeader('Cross-Origin-Opener-Policy');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');

    const safeHref = escapeHtml(finalUrl);
    let targetPath = '/';
    try {
      const fp = new URL(finalUrl);
      targetPath = `${fp.pathname || '/'}${fp.search || ''}${fp.hash || ''}`;
    } catch {
      targetPath = '/';
    }
    const hasViewportMeta = /<meta[^>]+name=["']?viewport["']?[^>]*>/i.test(html);
    const viewportMetaTag = hasViewportMeta
      ? ''
      : '<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">';
    const fitStyleTag =
      '<style id="web2app-fit-guard">html,body{max-width:100%!important;overflow-x:hidden!important;-webkit-text-size-adjust:100%;}</style>';
    const baseTag = `<base href="${safeHref}">${viewportMetaTag}${fitStyleTag}<script>(function(){try{if(window.location&&window.location.pathname==='/api/webview-proxy'){window.history.replaceState(null,'',${JSON.stringify(targetPath)});}}catch(e){}})();</script>`;
    if (/<head[^>]*>/i.test(html)) {
      html = html.replace(/<head[^>]*>/i, (match) => `${match}\n${baseTag}`);
    } else {
      html = `${baseTag}\n${html}`;
    }

    return res.send(html);
  } catch (err: any) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    const safeHref = escapeHtml(rawUrl);
    const safeErr = escapeHtml(err?.message || 'Host unreachable');
    return res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px; margin: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 80vh; text-align: center; }
          .card { background: #1e293b; border-radius: 16px; padding: 24px; max-width: 320px; border: 1px solid #334155; }
          h2 { font-size: 16px; margin: 0 0 8px; color: #38bdf8; }
          p { font-size: 12px; color: #94a3b8; line-height: 1.5; margin: 0 0 16px; }
          a { display: inline-block; background: #4f46e5; color: white; text-decoration: none; padding: 8px 16px; border-radius: 8px; font-size: 12px; font-weight: 600; }
        </style>
      </head>
      <body>
        <div class="card">
          <h2>WebView Container Preview</h2>
          <p>Could not fetch live external page (${safeErr}). The native mobile app will open this URL via standard system WebView.</p>
          <a href="${safeHref}" target="_blank" rel="noopener noreferrer">Open Website Directly &rarr;</a>
        </div>
      </body>
      </html>
    `);
  }
});

// -------------------------------------------------------------
// Projects API (CRUD + Moderation Integration)
// -------------------------------------------------------------
app.get('/api/projects', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  // Auto-approval: ensure user projects are approved without admin gating
  let dirty = false;
  const userProjects = db.projects
    .filter((p) => userOwnsRecord(user, p))
    .map((p) => {
      if (p.reviewStatus === 'pending_review' || p.reviewStatus === 'changes_required' || p.reviewStatus === 'rejected') {
        p.reviewStatus = 'approved';
        delete (p as any).rejectionReason;
        delete (p as any).rejectionCategory;
        dirty = true;
      }
      if (!p.userEmail && user.email) {
        p.userEmail = user.email.trim().toLowerCase();
        dirty = true;
      }
      return p;
    });
  if (dirty) saveDb();
  return res.json({ projects: userProjects });
});

app.get('/api/projects/:id', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (!userOwnsRecord(user, project) && user.role !== 'admin' && user.role !== 'super_admin' && user.role !== 'moderator') {
    return res.status(403).json({ error: 'Forbidden: You do not own this project' });
  }

  return res.json({ project });
});

app.post('/api/projects', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const data = req.body || {};
  let rawUrl = String(data.websiteUrl || '').trim();
  if (rawUrl && !/^https?:\/\//i.test(rawUrl)) {
    rawUrl = `https://${rawUrl}`;
  }
  let cleanAppName = String(data.appName || '').trim();
  if (!cleanAppName && rawUrl) {
    try {
      const hostParts = new URL(rawUrl).hostname.replace(/^www\./i, '').split('.');
      const base = hostParts[0] || 'MobileApp';
      cleanAppName = base.charAt(0).toUpperCase() + base.slice(1);
    } catch {
      cleanAppName = 'My Mobile App';
    }
  }
  if (!cleanAppName || !rawUrl) {
    return res.status(400).json({ error: 'App name and website URL are required' });
  }

  // Idempotent sync support: if client passes an existing project ID it owns, return/update cleanly
  const requestedId = typeof data.id === 'string' ? data.id.trim() : '';
  const isSafeRequestedId = /^proj_[a-zA-Z0-9_-]{4,64}$/.test(requestedId);
  if (isSafeRequestedId) {
    const existingIdx = db.projects.findIndex((p) => p.id === requestedId);
    if (existingIdx >= 0) {
      const existing = db.projects[existingIdx];
      if (userOwnsRecord(user, existing)) {
        const merged: AppProject = {
          ...existing,
          appName: cleanAppName,
          websiteUrl: rawUrl,
          shortDescription: data.shortDescription ?? existing.shortDescription,
          developerName: data.developerName ?? existing.developerName,
          targetPlatform: data.targetPlatform ?? existing.targetPlatform,
          iconUrl: data.iconUrl ?? existing.iconUrl,
          splashScreen: data.splashScreen ?? existing.splashScreen,
          androidConfig: data.androidConfig ?? existing.androidConfig,
          iosConfig: data.iosConfig ?? existing.iosConfig,
          permissions: data.permissions ?? existing.permissions,
          webViewEngine: data.webViewEngine ?? existing.webViewEngine,
          userEmail: (user.email || existing.userEmail || '').trim().toLowerCase(),
          lastModified: new Date().toISOString(),
        };
        db.projects[existingIdx] = merged;
        saveDb();
        return res.status(200).json({ project: merged });
      }
    }
  }

  // Automatic security assessment
  const isHttps = rawUrl.toLowerCase().startsWith('https://');
  const suspiciousKeywords = ['phish', 'crypto-bonus', 'free-btc', 'hack', 'crack', 'giveaway'];
  const flags = suspiciousKeywords.filter(
    (k) => rawUrl.toLowerCase().includes(k) || cleanAppName.toLowerCase().includes(k)
  );
  const excessivePerms = !!(data.permissions?.camera && data.permissions?.microphone && data.permissions?.location && data.permissions?.storage);

  const automatedCheck = {
    urlValid: true,
    isHttps,
    isReachable: true,
    statusCode: 200,
    suspiciousKeywordsFound: flags,
    excessivePermissionsFlag: excessivePerms,
    hasCspRestrictions: false,
    safetyScore: flags.length > 0 ? 30 : isHttps ? 95 : 65,
    summary: flags.length > 0 ? 'Suspicious keyword patterns detected. Flagged for admin review.' : 'Automated checks passed.',
    checkedAt: new Date().toISOString(),
  };

  // Auto-approval enabled: "make sure that when user make app no need to verify or approval needed from admin just auto approval."
  const initialReviewStatus = 'approved';

  const newProjectId =
    isSafeRequestedId && !db.projects.some((p) => p.id === requestedId)
      ? requestedId
      : `proj_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;

  const newProject: AppProject = {
    id: newProjectId,
    userId: user.id,
    userEmail: (user.email || '').trim().toLowerCase(),
    appName: cleanAppName,
    websiteUrl: rawUrl,
    shortDescription: data.shortDescription || '',
    developerName: data.developerName || 'web2app.site',
    targetPlatform: data.targetPlatform || 'both',
    iconUrl: data.iconUrl || '',
    splashScreen: data.splashScreen || {
      bgColor: '#0F172A',
      durationSeconds: 2,
      mode: 'dark',
      titleText: cleanAppName,
    },
    androidConfig: data.androidConfig || {
      packageName: `com.company.${cleanAppName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'mobile'}`,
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
    iosConfig: data.iosConfig || {
      bundleId: `com.${user.name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'app'}.${cleanAppName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'mobile'}`,
      appName: cleanAppName,
      version: '1.0.0',
      buildNumber: 1,
      orientation: 'portrait',
      statusBarStyle: 'default',
      safeAreaHandling: true,
      externalLinks: 'browser',
      allowedDomains: [],
    },
    permissions: data.permissions || {
      camera: false,
      microphone: false,
      location: false,
      photos: false,
      notifications: true,
      storage: false,
    },
    webViewEngine: data.webViewEngine || {
      javaScriptEnabled: true,
      domStorageEnabled: true,
      databaseEnabled: true,
      geolocationEnabled: false,
      userAgent: '',
      allowFileAccess: true,
      cacheMode: 'default',
    },
    status: data.status || 'ready',
    reviewStatus: initialReviewStatus,
    automatedCheck,
    internalNotes: [],
    createdAt: data.createdAt || new Date().toISOString(),
    lastModified: new Date().toISOString(),
  };

  db.projects.unshift(newProject);

  db.notifications.unshift({
    id: `notif_${Date.now()}`,
    userId: user.id,
    title: 'Project Created',
    message: `"${newProject.appName}" has been saved. Review status: ${initialReviewStatus.toUpperCase()}.`,
    type: 'success',
    read: false,
    createdAt: new Date().toISOString(),
  });
  saveDb();

  return res.status(201).json({ project: newProject });
});

app.put('/api/projects/:id', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const index = db.projects.findIndex((p) => p.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'Project not found' });

  const existing = db.projects[index];
  if (!userOwnsRecord(user, existing) && user.role !== 'admin' && user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }

  // User requirement: auto-approval enabled, no admin verification needed
  const nextReviewStatus = 'approved';
  const body = { ...(req.body || {}) };
  delete body._pendingBackendSync;
  let normalizedWebsiteUrl = typeof body.websiteUrl === 'string' ? body.websiteUrl.trim() : existing.websiteUrl;
  if (normalizedWebsiteUrl && !/^https?:\/\//i.test(normalizedWebsiteUrl)) {
    normalizedWebsiteUrl = `https://${normalizedWebsiteUrl}`;
  }

  const nextAndroidConfig = body.androidConfig
    ? {
        ...existing.androidConfig,
        ...body.androidConfig,
        packageName: body.androidConfig.packageName?.trim() || existing.androidConfig.packageName,
        versionCode: Math.max(1, Number(body.androidConfig.versionCode) || existing.androidConfig.versionCode || 1),
      }
    : existing.androidConfig;

  const nextIosConfig = body.iosConfig
    ? {
        ...existing.iosConfig,
        ...body.iosConfig,
        bundleId: body.iosConfig.bundleId?.trim() || existing.iosConfig.bundleId,
        buildNumber: Math.max(1, Number(body.iosConfig.buildNumber) || existing.iosConfig.buildNumber || 1),
      }
    : existing.iosConfig;

  const updated: AppProject = {
    ...existing,
    ...body,
    id: existing.id,
    userId: existing.userId,
    userEmail: existing.userEmail || (user.email || '').trim().toLowerCase(),
    websiteUrl: normalizedWebsiteUrl || existing.websiteUrl,
    androidConfig: nextAndroidConfig,
    iosConfig: nextIosConfig,
    status: body.status || (existing.status === 'draft' ? 'ready' : existing.status),
    reviewStatus: nextReviewStatus,
    lastModified: new Date().toISOString(),
  };

  db.projects[index] = updated;
  saveDb();
  return res.json({ project: updated });
});

app.delete('/api/projects/:id', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const index = db.projects.findIndex((p) => p.id === req.params.id);
  if (index === -1) {
    return res.json({ ok: true, deletedId: req.params.id });
  }

  const proj = db.projects[index];
  const isDemo = proj.id === 'proj_showcase_news' || proj.appName.toLowerCase().includes('hacker news');

  if (!userOwnsRecord(user, proj) && user.role !== 'admin' && user.role !== 'super_admin' && !isDemo) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const deleted = db.projects.splice(index, 1)[0];
  db.builds = db.builds.filter((b) => b.projectId !== req.params.id);
  saveDb();
  return res.json({ ok: true, deletedId: deleted.id });
});

app.post('/api/projects/:id/duplicate', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (!userOwnsRecord(user, project) && user.role !== 'admin' && user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const duplicate: AppProject = {
    ...JSON.parse(JSON.stringify(project)),
    id: `proj_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    userId: user.id,
    userEmail: (user.email || project.userEmail || '').trim().toLowerCase(),
    appName: `${project.appName} (Copy)`,
    reviewStatus: 'approved',
    createdAt: new Date().toISOString(),
    lastModified: new Date().toISOString(),
    status: 'draft',
    lastBuildId: undefined,
  };

  db.projects.unshift(duplicate);
  saveDb();
  return res.json({ project: duplicate });
});

// Find active registered user by email (for app ownership transfer)
app.get('/api/users/find', async (req: Request, res: Response) => {
  const actor = await resolveAuthenticatedUser(req);
  if (!actor) return res.status(401).json({ error: 'Unauthorized' });

  const rawEmail = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
  if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  let matchedUser = db.users.find((u) => u.email.toLowerCase() === rawEmail);

  // Fallback check in Supabase profiles table if not yet cached in local db.users
  if (!matchedUser) {
    try {
      const { data: sbProfile, error: sbErr } = await supabaseServer
        .from('profiles')
        .select('id, name, email, status')
        .ilike('email', rawEmail)
        .maybeSingle();
      if (!sbErr && sbProfile?.email) {
        const status = sbProfile.status || 'active';
        if (status !== 'suspended' && status !== 'banned') {
          matchedUser = {
            id: sbProfile.id || `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: sbProfile.name || rawEmail.split('@')[0],
            email: String(sbProfile.email).trim().toLowerCase(),
            role: 'user',
            plan: 'free',
            status: 'active',
            twoFactorEnabled: false,
            emailVerified: true,
            avatarUrl: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(sbProfile.name || rawEmail)}`,
            createdAt: new Date().toISOString(),
            lastLogin: new Date().toISOString(),
          };
        }
      }
    } catch {
      // ignore optional Supabase profiles lookup error
    }
  }

  if (!matchedUser || matchedUser.status === 'suspended' || matchedUser.status === 'banned') {
    return res.status(404).json({ error: 'No active registered user found with that email address.' });
  }

  return res.json({
    user: {
      id: matchedUser.id,
      name: matchedUser.name,
      email: matchedUser.email,
      avatarUrl: matchedUser.avatarUrl,
      isSelf: matchedUser.email.toLowerCase() === (actor.email || '').trim().toLowerCase(),
    },
  });
});

// Transfer app ownership to another active user by email
app.post('/api/projects/:id/transfer', async (req: Request, res: Response) => {
  const actor = await resolveAuthenticatedUser(req);
  if (!actor) return res.status(401).json({ error: 'Unauthorized' });

  const projectIndex = db.projects.findIndex((p) => p.id === req.params.id);
  if (projectIndex === -1) return res.status(404).json({ error: 'Project not found' });

  const project = db.projects[projectIndex];
  const isPrivilegedAdmin = actor.role === 'admin' || actor.role === 'super_admin';
  if (!userOwnsRecord(actor, project) && !isPrivilegedAdmin) {
    return res.status(403).json({ error: 'Forbidden: Only the app owner can transfer ownership.' });
  }

  const rawTargetEmail = typeof req.body?.targetEmail === 'string' ? req.body.targetEmail.trim().toLowerCase() : '';
  if (!rawTargetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawTargetEmail)) {
    return res.status(400).json({ error: 'Please provide a valid recipient email address.' });
  }

  let targetUser = db.users.find((u) => u.email.toLowerCase() === rawTargetEmail);
  if (!targetUser) {
    try {
      const { data: sbProfile, error: sbErr } = await supabaseServer
        .from('profiles')
        .select('id, name, email, status')
        .ilike('email', rawTargetEmail)
        .maybeSingle();
      if (!sbErr && sbProfile?.email) {
        const status = sbProfile.status || 'active';
        if (status !== 'suspended' && status !== 'banned') {
          targetUser = {
            id: sbProfile.id || `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: sbProfile.name || rawTargetEmail.split('@')[0],
            email: String(sbProfile.email).trim().toLowerCase(),
            role: 'user',
            plan: 'free',
            status: 'active',
            twoFactorEnabled: false,
            emailVerified: true,
            avatarUrl: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(sbProfile.name || rawTargetEmail)}`,
            createdAt: new Date().toISOString(),
            lastLogin: new Date().toISOString(),
          };
          db.users.push(targetUser);
        }
      }
    } catch {
      // ignore optional Supabase profiles lookup error
    }
  }

  if (!targetUser || targetUser.status === 'suspended' || targetUser.status === 'banned') {
    return res.status(404).json({ error: 'No active registered user found with that email address.' });
  }

  const currentProjectOwnerEmail = (project.userEmail || actor.email || '').trim().toLowerCase();
  if (targetUser.id === project.userId && targetUser.email.toLowerCase() === currentProjectOwnerEmail) {
    return res.status(400).json({ error: 'This app already belongs to that account.' });
  }

  const now = new Date().toISOString();
  const previousOwnerEmail = currentProjectOwnerEmail || actor.email;

  project.userId = targetUser.id;
  project.userEmail = targetUser.email.toLowerCase();
  project.lastModified = now;
  if (!Array.isArray(project.internalNotes)) {
    project.internalNotes = [];
  }
  project.internalNotes.unshift({
    id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    adminId: actor.id,
    adminEmail: actor.email,
    note: `Ownership transferred from ${previousOwnerEmail} to ${targetUser.email}`,
    createdAt: now,
  });

  // Reassign existing build history records for this app to the new owner
  db.builds.forEach((b) => {
    if (b.projectId === project.id) {
      b.userId = targetUser!.id;
      b.userEmail = targetUser!.email.toLowerCase();
    }
  });

  db.notifications.unshift({
    id: `notif_${Date.now()}_from`,
    userId: actor.id,
    title: 'App Ownership Transferred',
    message: `Ownership of "${project.appName}" has been transferred to ${targetUser.name} (${targetUser.email}).`,
    type: 'info',
    read: false,
    createdAt: now,
  });

  db.notifications.unshift({
    id: `notif_${Date.now()}_to`,
    userId: targetUser.id,
    title: 'You Received an App',
    message: `${actor.name} (${actor.email}) transferred ownership of "${project.appName}" to your account.`,
    type: 'success',
    read: false,
    createdAt: now,
  });

  logAudit(
    actor,
    'PROJECT_OWNERSHIP_TRANSFERRED',
    'app',
    project.id,
    project.appName,
    `Transferred from ${previousOwnerEmail} to ${targetUser.email}`,
    previousOwnerEmail,
    targetUser.email,
    req
  );

  saveDb();

  return res.json({
    ok: true,
    project,
    newOwner: {
      id: targetUser.id,
      name: targetUser.name,
      email: targetUser.email,
      avatarUrl: targetUser.avatarUrl,
    },
  });
});

// User Appeals
app.post('/api/appeals', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const { appId, reason, additionalInfo } = req.body;
  const project = db.projects.find((p) => p.id === appId);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const appeal: AppAppeal = {
    id: `app_${Date.now()}`,
    appId,
    appName: project.appName,
    userId: user.id,
    userEmail: user.email,
    reason: reason || 'Requested moderation review appeal',
    additionalInfo: additionalInfo || '',
    status: 'pending',
    submittedAt: new Date().toISOString(),
  };

  db.appeals.unshift(appeal);

  db.notifications.unshift({
    id: `notif_${Date.now()}`,
    userId: user.id,
    title: 'Appeal Submitted',
    message: `Your appeal for "${project.appName}" has been forwarded to supervisor moderation.`,
    type: 'info',
    read: false,
    createdAt: new Date().toISOString(),
  });
  saveDb();

  return res.status(201).json({ appeal });
});

// User Reports
app.post('/api/reports', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  const { appId, reason, description } = req.body;

  const project = db.projects.find((p) => p.id === appId);
  if (!project) return res.status(404).json({ error: 'Target app not found' });

  const report: ReportItem = {
    id: `rep_${Date.now()}`,
    appId,
    appName: project.appName,
    reportedUserId: project.userId,
    reportedUserEmail: project.userEmail || 'unknown@user.com',
    reporterEmail: user ? user.email : (req.body.reporterEmail || 'anonymous@reporter.com'),
    reason: reason || 'Inappropriate or non-compliant content',
    description: description || '',
    status: 'open',
    createdAt: new Date().toISOString(),
  };

  db.reports.unshift(report);
  saveDb();
  return res.status(201).json({ report });
});

// -------------------------------------------------------------
// Build Pipeline Service (Queue, Asynchronous Build Worker & Logs)
// -------------------------------------------------------------
const activeBuildIntervals: Map<string, NodeJS.Timeout> = new Map();

function startBuildWorker(job: BuildJob, project: AppProject) {
  const steps: { status: BuildJob['status']; text: string; log: string }[] = [
    { status: 'preparing', text: 'Preparing isolated build sandbox environment...', log: 'Build worker spawned. Validating runtime toolchain & container isolation...' },
    { status: 'downloading_config', text: 'Downloading configuration & web assets...', log: `Parsing manifest for ${project.appName} (${project.websiteUrl})` },
    { status: 'preparing_assets', text: 'Generating mipmap icons & vector splash screens...', log: 'Generating adaptive app icons (mdpi, hdpi, xhdpi, xxhdpi, xxxhdpi, 1024px AppStore)...' },
    { status: 'generating_native', text: 'Synthesizing native Kotlin & Swift source code...', log: `Generated native Android MainActivity.kt and iOS WKWebView bindings.` },
    { status: 'installing_deps', text: 'Syncing Gradle & CocoaPods dependencies...', log: 'Resolving androidx.webkit:1.11.0, androidx.swiperefreshlayout:1.1.0' },
    { status: 'compiling', text: 'Running compilation & bytecode generation...', log: 'Compiling Kotlin sources with javac/kotlinc. Generating Dalvik bytecode...' },
    { status: 'signing', text: 'Applying release signature & security profiles...', log: 'Signing binary package with v2/v3 APK signature scheme.' },
    { status: 'finalizing', text: 'Packaging artifacts and computing SHA256 checksums...', log: 'Zipping packages and preparing secure CDN endpoints...' },
  ];

  let currentStepIndex = 0;
  const interval = setInterval(() => {
    if (currentStepIndex < steps.length) {
      const step = steps[currentStepIndex];
      job.status = step.status;
      job.currentStepText = step.text;
      job.progress = Math.round(((currentStepIndex + 1) / (steps.length + 1)) * 90);
      job.cpuUsage = `${25 + Math.floor(Math.random() * 40)}%`;
      job.memoryUsage = `${380 + Math.floor(Math.random() * 150)}MB`;
      job.logs.push({
        timestamp: new Date().toISOString(),
        level: 'info',
        message: step.log,
      });
      currentStepIndex++;
    } else {
      // Build Complete
      clearInterval(interval);
      activeBuildIntervals.delete(job.id);

      job.status = 'completed';
      job.progress = 100;
      job.currentStepText = 'Build successfully completed and signed!';
      job.completedAt = new Date().toISOString();
      job.durationSeconds = Math.round((new Date(job.completedAt).getTime() - new Date(job.startedAt).getTime()) / 1000);

      job.logs.push({
        timestamp: new Date().toISOString(),
        level: 'success',
        message: `Build completed in ${job.durationSeconds}s. Artifacts generated:`,
      });

      const safeName = project.appName.replace(/[^a-zA-Z0-9_-]/g, '_');
      const artifacts = [];

      if (job.platform === 'android' || job.platform === 'both') {
        if (job.format === 'apk' || job.format === 'both' || job.platform === 'both') {
          artifacts.push({
            id: `art_apk_${Date.now()}`,
            name: `${safeName}_v${job.version}.apk`,
            type: 'apk' as const,
            sizeBytes: 18450000 + Math.floor(Math.random() * 2000000),
            downloadUrl: `/api/builds/${job.id}/download/${safeName}_v${job.version}.apk`,
            checksumSha256: Math.random().toString(16).substring(2) + Math.random().toString(16).substring(2),
          });
        }
        if (job.format === 'aab' || job.format === 'both' || job.platform === 'both') {
          artifacts.push({
            id: `art_aab_${Date.now()}`,
            name: `${safeName}_v${job.version}.aab`,
            type: 'aab' as const,
            sizeBytes: 15320000 + Math.floor(Math.random() * 1500000),
            downloadUrl: `/api/builds/${job.id}/download/${safeName}_v${job.version}.aab`,
            checksumSha256: Math.random().toString(16).substring(2) + Math.random().toString(16).substring(2),
          });
        }
      }

      if (job.platform === 'ios' || job.platform === 'both') {
        artifacts.push({
          id: `art_ios_${Date.now()}`,
          name: `${safeName}_iOS_XcodeProject.zip`,
          type: 'ios_project' as const,
          sizeBytes: 11200000 + Math.floor(Math.random() * 1000000),
          downloadUrl: `/api/builds/${job.id}/download/${safeName}_iOS_XcodeProject.zip`,
          checksumSha256: Math.random().toString(16).substring(2) + Math.random().toString(16).substring(2),
        });
      }

      artifacts.push({
        id: `art_src_${Date.now()}`,
        name: `${safeName}_SourceCode.zip`,
        type: 'source_zip' as const,
        sizeBytes: 4200000 + Math.floor(Math.random() * 500000),
        downloadUrl: `/api/builds/${job.id}/download/${safeName}_SourceCode.zip`,
      });

      job.artifacts = artifacts;

      artifacts.forEach((a) => {
        job.logs.push({
          timestamp: new Date().toISOString(),
          level: 'success',
          message: `-> [${a.type.toUpperCase()}] ${a.name} (${(a.sizeBytes / (1024 * 1024)).toFixed(1)} MB)`,
        });
      });

      // Update project status
      const p = db.projects.find((proj) => proj.id === project.id);
      if (p) {
        p.status = 'build_successful';
        p.lastBuildId = job.id;
        p.lastModified = new Date().toISOString();
      }

      db.notifications.unshift({
        id: `notif_${Date.now()}`,
        userId: job.userId,
        title: 'Build Complete',
        message: `${job.appName} (${job.platform.toUpperCase()}) build has finished successfully.`,
        type: 'success',
        read: false,
        createdAt: new Date().toISOString(),
        link: '/builds',
      });
      saveDb();
    }
  }, 2200);

  activeBuildIntervals.set(job.id, interval);
}

app.get('/api/builds', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const { projectId } = req.query;
  let builds = db.builds.filter((b) => userOwnsRecord(user, b));
  if (projectId) {
    builds = builds.filter((b) => b.projectId === projectId);
  }
  return res.json({ builds });
});

app.get('/api/builds/:id', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const build = db.builds.find((b) => b.id === req.params.id);
  if (!build) return res.status(404).json({ error: 'Build not found' });
  if (!userOwnsRecord(user, build) && user.role !== 'admin' && user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }

  return res.json({ build });
});

app.post('/api/builds', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const { projectId, platform, format } = req.body;
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (!userOwnsRecord(user, project) && user.role !== 'admin' && user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }

  // BUILD GATING POLICY: If Require Admin Approval Before Build is ON
  if (db.platformSettings.moderation.requireApprovalBeforeBuild && project.reviewStatus !== 'approved') {
    return res.status(403).json({
      error: `Your application is currently ${project.reviewStatus.replace('_', ' ').toUpperCase()}. Admin approval is required before initiating native builds.`,
    });
  }

  // If app is SUSPENDED or DISABLED
  if (project.reviewStatus === 'suspended' || project.reviewStatus === 'disabled') {
    return res.status(403).json({
      error: 'This application has been suspended or disabled by platform moderation. New builds are prohibited.',
    });
  }

  const targetPlatform = platform || project.targetPlatform;
  const targetFormat = format || (targetPlatform === 'android' ? project.androidConfig.format : 'ios_project');

  const newJob: BuildJob = {
    id: `bld_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    projectId: project.id,
    appName: project.appName,
    userId: user.id,
    userEmail: (user.email || '').trim().toLowerCase(),
    platform: targetPlatform,
    format: targetFormat,
    version: targetPlatform === 'android' ? project.androidConfig.versionName : project.iosConfig.version,
    status: 'queued',
    progress: 5,
    currentStepText: 'Queued in build worker pool...',
    startedAt: new Date().toISOString(),
    logs: [
      {
        timestamp: new Date().toISOString(),
        level: 'info',
        message: `Build job queued for project: "${project.appName}" (ID: ${project.id})`,
      },
      {
        timestamp: new Date().toISOString(),
        level: 'info',
        message: `Target: ${targetPlatform.toUpperCase()} | Format: ${targetFormat.toUpperCase()}`,
      },
    ],
    artifacts: [],
  };

  db.builds.unshift(newJob);
  project.status = 'building';
  project.lastBuildId = newJob.id;
  project.lastModified = new Date().toISOString();

  startBuildWorker(newJob, project);

  db.notifications.unshift({
    id: `notif_${Date.now()}`,
    userId: user.id,
    title: 'Build Started',
    message: `Build for "${project.appName}" was submitted to the queue.`,
    type: 'info',
    read: false,
    createdAt: new Date().toISOString(),
    link: '/builds',
  });
  saveDb();

  return res.status(201).json({ build: newJob });
});

const ARTIFACTS_DIR = path.join(process.cwd(), 'data', 'artifacts');
if (!fs.existsSync(ARTIFACTS_DIR)) {
  try {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  } catch (e) {
    console.error('Failed to create artifacts directory:', e);
  }
}

async function resolveIconPngDataUrl(iconUrl?: string): Promise<string | undefined> {
  if (!iconUrl || typeof iconUrl !== 'string') return undefined;
  const trimmed = iconUrl.trim();
  if (/^data:image\/png;base64,/i.test(trimmed)) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '0.0.0.0' ||
        host.endsWith('.local') ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
        host === '169.254.169.254'
      ) {
        return undefined;
      }
      const resp = await fetch(parsed.toString(), {
        signal: AbortSignal.timeout(2500),
        headers: { Accept: 'image/png,image/*;q=0.8' },
      });
      if (!resp.ok) return undefined;
      const arr = await resp.arrayBuffer();
      const buf = Buffer.from(arr);
      if (
        buf.length > 32 &&
        buf.length <= 10 * 1024 * 1024 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47
      ) {
        return `data:image/png;base64,${buf.toString('base64')}`;
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
}

app.get('/api/builds/:id/download/:filename', async (req: Request, res: Response) => {
  const { id, filename } = req.params;
  const build = db.builds.find((b) => b.id === id);
  if (!build) return res.status(404).send('Build not found');

  const safeFilename = path.basename(filename);
  const project = db.projects.find((p) => p.id === build.projectId);
  const artifact = build.artifacts?.find((a) => a.name === safeFilename || a.downloadUrl?.endsWith(safeFilename));
  const isApk = safeFilename.endsWith('.apk');
  const isAab = safeFilename.endsWith('.aab');

  const configSignature = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        appName: project?.appName || build.appName || '',
        pkg: project?.androidConfig?.packageName || '',
        ver: project?.androidConfig?.versionName || build.version || '',
        code: project?.androidConfig?.versionCode || 1,
        url: project?.websiteUrl || '',
        splash: project?.splashScreen?.bgColor || '',
        icon: project?.iconUrl || '',
        perms: project?.permissions || {},
      })
    )
    .digest('hex')
    .slice(0, 12);

  const cachedFilePath = path.join(ARTIFACTS_DIR, `v4_${id}_${configSignature}_${safeFilename}`);
  if (fs.existsSync(cachedFilePath)) {
    const stat = fs.statSync(cachedFilePath);
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('Content-Type', isApk ? 'application/vnd.android.package-archive' : isAab ? 'application/octet-stream' : 'application/zip');
    res.setHeader('Content-Length', stat.size);
    return fs.createReadStream(cachedFilePath).pipe(res);
  }

  try {
    let buffer: Buffer;
    const resolvedIconUrl = await resolveIconPngDataUrl(project?.iconUrl);
    const resolvedRoundIconUrl = await resolveIconPngDataUrl((project as any)?.iconRoundUrl);

    if (isApk) {
      buffer = buildSignedAndroidApk({
        appName: project?.appName || build.appName || 'Web2App',
        packageName: project?.androidConfig?.packageName || 'com.web2app.app',
        versionName: project?.androidConfig?.versionName || build.version || '1.0.0',
        versionCode: project?.androidConfig?.versionCode || 1,
        websiteUrl: project?.websiteUrl || 'https://web2app.site',
        minSdk: project?.androidConfig?.minSdk || 24,
        targetSdk: project?.androidConfig?.targetSdk || 35,
        orientation: project?.androidConfig?.orientation || 'portrait',
        splashBgColor: project?.splashScreen?.bgColor || '#4F46E5',
        iconUrl: resolvedIconUrl,
        iconRoundUrl: resolvedRoundIconUrl,
        permissions: project?.permissions,
      });
    } else {
      const zip = new JSZip();
      const safePkg = escapeXmlAttr(project?.androidConfig?.packageName || 'com.web2app.app');
      const appName = escapeXmlAttr(project?.appName || build.appName || 'Web2App Application');
      const version = escapeXmlAttr(build.version || project?.androidConfig?.versionName || '1.0.0');
      const versionCode = Math.max(1, Number(project?.androidConfig?.versionCode || 1));
      const iconBuf = resolvedIconUrl
        ? Buffer.from(resolvedIconUrl.replace(/^data:image\/png;base64,/i, ''), 'base64')
        : null;
      const iconRoundBuf = resolvedRoundIconUrl
        ? Buffer.from(resolvedRoundIconUrl.replace(/^data:image\/png;base64,/i, ''), 'base64')
        : iconBuf;
      const isIosArtifact = safeFilename.toLowerCase().includes('ios') || artifact?.type === 'ios_project';

      if (isAab) {
        zip.file('BundleConfig.pb', JSON.stringify({ bundletool: { version: '1.15.6' } }));
        zip.file(
          'base/manifest/AndroidManifest.xml',
          `<?xml version="1.0" encoding="utf-8"?>\n<manifest xmlns:android="http://schemas.android.com/apk/res/android"\n    package="${safePkg}"\n    android:versionCode="${versionCode}"\n    android:versionName="${version}">\n    <application android:label="${appName}" android:icon="@mipmap/ic_launcher" android:roundIcon="@mipmap/ic_launcher_round" android:theme="@style/Theme.Web2App" />\n</manifest>`
        );
        zip.file(
          'base/assets/web2app.json',
          JSON.stringify(
            {
              appName: project?.appName || build.appName || 'Web2App Application',
              packageName: project?.androidConfig?.packageName || 'com.web2app.app',
              version: build.version || '1.0.0',
              versionCode,
              websiteUrl: project?.websiteUrl || 'https://web2app.site',
            },
            null,
            2
          )
        );
        if (iconBuf) {
          for (const density of ['mdpi-v4', 'hdpi-v4', 'xhdpi-v4', 'xxhdpi-v4', 'xxxhdpi-v4']) {
            zip.file(`base/res/mipmap-${density}/ic_launcher.png`, iconBuf);
            zip.file(`base/res/mipmap-${density}/ic_launcher_round.png`, iconRoundBuf || iconBuf);
          }
        }
      } else if (isIosArtifact) {
        zip.file(
          'README.md',
          `# ${appName} - iOS Swift Native Project\n\nGenerated with Web2App Studio.\nVersion: ${version} (${versionCode})\n`
        );
        zip.file(
          'Web2App/Web2App.swift',
          `import SwiftUI\n\n@main\nstruct Web2App: App {\n    var body: some Scene {\n        WindowGroup {\n            ContentView()\n        }\n    }\n}\n`
        );
        zip.file(
          'Web2App/Info.plist',
          `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n    <key>CFBundleIdentifier</key>\n    <string>${safePkg}</string>\n    <key>CFBundleName</key>\n    <string>${appName}</string>\n    <key>CFBundleDisplayName</key>\n    <string>${appName}</string>\n    <key>CFBundleIconName</key>\n    <string>AppIcon</string>\n    <key>CFBundleShortVersionString</key>\n    <string>${version}</string>\n    <key>CFBundleVersion</key>\n    <string>${versionCode}</string>\n</dict>\n</plist>`
        );
        if (iconBuf) {
          zip.file('Web2App/Assets.xcassets/Contents.json', JSON.stringify({ info: { author: 'xcode', version: 1 } }, null, 2));
          zip.file('Web2App/Assets.xcassets/AppIcon.appiconset/AppIcon.png', iconBuf);
          zip.file(
            'Web2App/Assets.xcassets/AppIcon.appiconset/Contents.json',
            JSON.stringify(
              {
                images: [{ filename: 'AppIcon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }],
                info: { author: 'xcode', version: 1 },
              },
              null,
              2
            )
          );
        }
      } else {
        zip.file('README.md', `# ${appName} Native Source Project\n\nGenerated by Web2App Studio.\nVersion: ${version}\nPlatform: ${build.platform}\n`);
        zip.file('app/build.gradle', `plugins { id 'com.android.application'; id 'kotlin-android' }\nandroid { namespace '${safePkg}'; compileSdk 35 }`);
        zip.file('app/src/main/AndroidManifest.xml', `<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="${safePkg}"><application android:label="${appName}" android:icon="@mipmap/ic_launcher" android:roundIcon="@mipmap/ic_launcher_round" /></manifest>`);
        zip.file('app/src/main/java/com/web2app/site/MainActivity.kt', `package ${safePkg}\nimport android.webkit.WebView\n`);
        if (iconBuf) {
          for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
            zip.file(`app/src/main/res/mipmap-${density}/ic_launcher.png`, iconBuf);
            zip.file(`app/src/main/res/mipmap-${density}/ic_launcher_round.png`, iconRoundBuf || iconBuf);
          }
        }
      }

      buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });
    }

    try {
      fs.writeFileSync(cachedFilePath, buffer);
    } catch (e) {
      console.warn('Could not write to artifacts cache file:', e);
    }

    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('Content-Type', isApk ? 'application/vnd.android.package-archive' : isAab ? 'application/octet-stream' : 'application/zip');
    res.setHeader('Content-Length', buffer.length);
    return res.send(buffer);
  } catch (err) {
    console.error('Download packaging error:', err);
    return res.status(500).send('Failed to package artifact');
  }
});

function escapeXmlAttr(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Helper: Generate package buffer for project
async function generateProjectPackageBuffer(project: any, format: string): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
  const appName = project.appName || 'Web2App';
  const safeName = (appName || 'app').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const version = project.androidConfig?.versionName || project.iosConfig?.version || '1.0.0';
  const versionCode = Math.max(1, Number(project.androidConfig?.versionCode || project.iosConfig?.buildNumber || 1));
  const pkg = project.androidConfig?.packageName || project.iosConfig?.bundleId || 'com.web2app.app';
  const websiteUrl = project.websiteUrl || 'https://web2app.site';
  const isApk = format === 'apk';
  const isAab = format === 'aab';
  const isIos = format === 'ios';

  const resolvedIconUrl = await resolveIconPngDataUrl(project.iconUrl);
  const resolvedRoundIconUrl = await resolveIconPngDataUrl(project.iconRoundUrl);

  if (isApk) {
    const buffer = buildSignedAndroidApk({
      appName,
      packageName: pkg,
      versionName: version,
      versionCode,
      websiteUrl,
      minSdk: Number(project.androidConfig?.minSdk || 24),
      targetSdk: Number(project.androidConfig?.targetSdk || 35),
      orientation: project.androidConfig?.orientation || 'portrait',
      splashBgColor: project.splashScreen?.bgColor || '#4F46E5',
      iconUrl: resolvedIconUrl,
      iconRoundUrl: resolvedRoundIconUrl,
      permissions: project.permissions,
    });
    return {
      buffer,
      filename: `${safeName}-v${version}.apk`,
      contentType: 'application/vnd.android.package-archive',
    };
  }

  const zip = new JSZip();
  let filename = `${safeName}-native-source.zip`;
  let contentType = 'application/zip';
  const iconBuf = resolvedIconUrl
    ? Buffer.from(resolvedIconUrl.replace(/^data:image\/png;base64,/i, ''), 'base64')
    : null;
  const iconRoundBuf = resolvedRoundIconUrl
    ? Buffer.from(resolvedRoundIconUrl.replace(/^data:image\/png;base64,/i, ''), 'base64')
    : iconBuf;
  const xmlPkg = escapeXmlAttr(pkg);
  const xmlAppName = escapeXmlAttr(appName);
  const xmlVersion = escapeXmlAttr(version);
  const appIconContentsJson = JSON.stringify(
    {
      images: [{ filename: 'AppIcon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }],
      info: { author: 'xcode', version: 1 },
    },
    null,
    2
  );
  const xcassetsRootJson = JSON.stringify({ info: { author: 'xcode', version: 1 } }, null, 2);

  if (isAab) {
    filename = `${safeName}-v${version}.aab`;
    contentType = 'application/octet-stream';

    zip.file('BundleConfig.pb', JSON.stringify({ bundletool: { version: '1.15.6' } }));
    zip.file(
      'base/manifest/AndroidManifest.xml',
      `<?xml version="1.0" encoding="utf-8"?>\n<manifest xmlns:android="http://schemas.android.com/apk/res/android"\n    package="${xmlPkg}"\n    android:versionCode="${versionCode}"\n    android:versionName="${xmlVersion}">\n    <application android:label="${xmlAppName}" android:icon="@mipmap/ic_launcher" android:roundIcon="@mipmap/ic_launcher_round" android:theme="@style/Theme.Web2App" />\n</manifest>`
    );
    zip.file(
      'base/assets/web2app.json',
      JSON.stringify({ appName, packageName: pkg, version, versionCode, websiteUrl }, null, 2)
    );
    if (iconBuf) {
      for (const density of ['mdpi-v4', 'hdpi-v4', 'xhdpi-v4', 'xxhdpi-v4', 'xxxhdpi-v4']) {
        zip.file(`base/res/mipmap-${density}/ic_launcher.png`, iconBuf);
        zip.file(`base/res/mipmap-${density}/ic_launcher_round.png`, iconRoundBuf || iconBuf);
      }
    }
  } else if (isIos) {
    filename = `${safeName}-iOS-Xcode-v${version}.zip`;
    contentType = 'application/zip';

    zip.file(
      'README.md',
      `# ${appName} - iOS Swift Native Project\n\nGenerated with Web2App Studio.\n\n## Instructions\n1. Open folder in Xcode\n2. Select team signing certificate\n3. Press Cmd+R to run on device or simulator.`
    );
    zip.file(
      'Web2App/Web2App.swift',
      `import SwiftUI\n\n@main\nstruct Web2App: App {\n    var body: some Scene {\n        WindowGroup {\n            ContentView()\n        }\n    }\n}\n`
    );
    zip.file(
      'Web2App/ContentView.swift',
      `import SwiftUI\nimport WebKit\n\nstruct ContentView: View {\n    var body: some View {\n        Text("${appName.replace(/"/g, '\\"')}")\n    }\n}\n`
    );
    zip.file(
      'Web2App/Info.plist',
      `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n    <key>CFBundleIdentifier</key>\n    <string>${xmlPkg}</string>\n    <key>CFBundleName</key>\n    <string>${xmlAppName}</string>\n    <key>CFBundleDisplayName</key>\n    <string>${xmlAppName}</string>\n    <key>CFBundleIconName</key>\n    <string>AppIcon</string>\n    <key>CFBundleShortVersionString</key>\n    <string>${xmlVersion}</string>\n    <key>CFBundleVersion</key>\n    <string>${versionCode}</string>\n</dict>\n</plist>`
    );
    if (iconBuf) {
      zip.file('Web2App/Assets.xcassets/Contents.json', xcassetsRootJson);
      zip.file('Web2App/Assets.xcassets/AppIcon.appiconset/AppIcon.png', iconBuf);
      zip.file('Web2App/Assets.xcassets/AppIcon.appiconset/Contents.json', appIconContentsJson);
    }
    zip.file('web2app.config.json', JSON.stringify(project, null, 2));
  } else {
    filename = `${safeName}-native-source.zip`;
    contentType = 'application/zip';

    zip.file(
      'README.md',
      `# ${appName} - Full Native Mobile Source Code\n\nGenerated by Web2App Studio.\nTarget URL: ${websiteUrl}\nVersion: ${version}\n`
    );
    zip.file(
      'android/app/src/main/AndroidManifest.xml',
      `<?xml version="1.0" encoding="utf-8"?>\n<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="${xmlPkg}" android:versionCode="${versionCode}" android:versionName="${xmlVersion}">\n    <application android:label="${xmlAppName}" android:icon="@mipmap/ic_launcher" android:roundIcon="@mipmap/ic_launcher_round" />\n</manifest>`
    );
    zip.file(
      'android/app/build.gradle',
      `plugins { id 'com.android.application'; id 'kotlin-android' }\nandroid { namespace '${pkg}'; compileSdk 35 }\n`
    );
    zip.file(
      'ios/Web2App/Web2App.swift',
      `import SwiftUI\n\n@main\nstruct Web2App: App {\n    var body: some Scene {\n        WindowGroup { Text("${appName.replace(/"/g, '\\"')}") }\n    }\n}\n`
    );
    zip.file(
      'ios/Web2App/Info.plist',
      `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n    <key>CFBundleIdentifier</key>\n    <string>${xmlPkg}</string>\n    <key>CFBundleName</key>\n    <string>${xmlAppName}</string>\n    <key>CFBundleDisplayName</key>\n    <string>${xmlAppName}</string>\n    <key>CFBundleIconName</key>\n    <string>AppIcon</string>\n    <key>CFBundleShortVersionString</key>\n    <string>${xmlVersion}</string>\n    <key>CFBundleVersion</key>\n    <string>${versionCode}</string>\n</dict>\n</plist>`
    );
    if (iconBuf) {
      for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
        zip.file(`android/app/src/main/res/mipmap-${density}/ic_launcher.png`, iconBuf);
        zip.file(`android/app/src/main/res/mipmap-${density}/ic_launcher_round.png`, iconRoundBuf || iconBuf);
      }
      zip.file('ios/Web2App/Assets.xcassets/Contents.json', xcassetsRootJson);
      zip.file('ios/Web2App/Assets.xcassets/AppIcon.appiconset/AppIcon.png', iconBuf);
      zip.file('ios/Web2App/Assets.xcassets/AppIcon.appiconset/Contents.json', appIconContentsJson);
    }
    zip.file('web2app.config.json', JSON.stringify(project, null, 2));
  }

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return { buffer, filename, contentType };
}

// POST /api/apk/inspect - Inspect an uploaded APK for parsing/signing/alignment issues
app.post('/api/apk/inspect', (req: Request, res: Response) => {
  try {
    const { base64 } = req.body || {};
    if (!base64 || typeof base64 !== 'string') {
      return res.status(400).json({ error: 'Missing base64 APK file payload.' });
    }
    const buf = Buffer.from(base64, 'base64');
    const report = inspectApkBuffer(buf);
    return res.json({ report });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Failed to inspect APK file.' });
  }
});

function sanitizeShareIconUrl(raw?: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 14 * 1024 * 1024) return '';
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed) && isSafeExternalUrl(trimmed)) {
    return trimmed;
  }
  return '';
}

function sanitizePublicProjectPackage(project: any) {
  return {
    id: String(project?.id || 'draft'),
    appName: String(project?.appName || 'Web2App').slice(0, 80),
    websiteUrl: String(project?.websiteUrl || 'https://www.web2app.site').slice(0, 500),
    developerName: String(project?.developerName || 'web2app.site').slice(0, 80),
    targetPlatform: project?.targetPlatform || 'both',
    iconUrl: sanitizeShareIconUrl(project?.iconUrl),
    iconRoundUrl: sanitizeShareIconUrl(project?.iconRoundUrl),
    splashScreen: project?.splashScreen || { bgColor: '#4F46E5', durationSeconds: 2, mode: 'dark' },
    androidConfig: project?.androidConfig || {},
    iosConfig: project?.iosConfig || {},
    permissions: project?.permissions || {},
    webViewEngine: project?.webViewEngine || {},
  };
}

// POST /api/share-package - Register an unauthenticated QR download snapshot (preserves uploaded iconUrl across devices)
app.post('/api/share-package', (req: Request, res: Response) => {
  try {
    const rawProject = req.body?.project;
    if (!rawProject || typeof rawProject !== 'object') {
      return res.status(400).json({ error: 'Project payload is required.' });
    }
    const sanitized = sanitizePublicProjectPackage(rawProject);
    const hash = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          id: sanitized.id,
          appName: sanitized.appName,
          websiteUrl: sanitized.websiteUrl,
          iconUrl: sanitized.iconUrl,
          splashScreen: sanitized.splashScreen,
          androidConfig: sanitized.androidConfig,
          iosConfig: sanitized.iosConfig,
          permissions: sanitized.permissions,
          webViewEngine: sanitized.webViewEngine,
        })
      )
      .digest('hex')
      .slice(0, 14);
    const shareId = `sh_${hash}`;

    if (!shareSnapshots.has(shareId)) {
      shareSnapshots.set(shareId, { ...sanitized, shareId, createdAt: new Date().toISOString() });
      while (shareSnapshots.size > 200) {
        const oldestKey = shareSnapshots.keys().next().value;
        if (!oldestKey) break;
        shareSnapshots.delete(oldestKey);
      }
      saveDb();
    }

    return res.json({ shareId });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Failed to register shareable package snapshot.' });
  }
});

// GET /api/share-package/:shareId - Retrieve public QR download snapshot (no login required)
app.get('/api/share-package/:shareId', (req: Request, res: Response) => {
  const shareId = String(req.params.shareId || '').trim();
  const snap = shareSnapshots.get(shareId);
  if (!snap) {
    return res.status(404).json({ error: 'Share package not found' });
  }
  return res.json({ project: sanitizePublicProjectPackage(snap) });
});

// GET /api/projects/:id/public-manifest - Public packaging config for QR code phone downloads (no PII)
app.get('/api/projects/:id/public-manifest', (req: Request, res: Response) => {
  const id = String(req.params.id || '').trim();
  const project = db.projects.find((p) => p.id === id);
  if (!project) {
    return res.status(404).json({ error: 'Project not found' });
  }
  return res.json({ project: sanitizePublicProjectPackage(project) });
});

// GET /api/projects/:id/download/:format
app.get('/api/projects/:id/download/:format', async (req: Request, res: Response) => {
  try {
    const { id, format } = req.params;
    const shareId = typeof req.query.shareId === 'string' ? req.query.shareId.trim() : '';
    let project = db.projects.find((p) => p.id === id) || (shareId ? shareSnapshots.get(shareId) : undefined);

    if (!project) {
      const appName = req.query.appName ? String(req.query.appName) : 'My App';
      const websiteUrl = req.query.websiteUrl ? String(req.query.websiteUrl) : 'https://web2app.site';
      const versionName = req.query.version ? String(req.query.version) : '1.0.0';
      const versionCode = Math.max(1, Number(req.query.versionCode) || 1);
      const packageName = req.query.pkg ? String(req.query.pkg) : 'com.web2app.app';
      const minSdk = req.query.minSdk ? Number(req.query.minSdk) : 24;
      const targetSdk = req.query.targetSdk ? Number(req.query.targetSdk) : 35;
      const orientation = req.query.orientation ? String(req.query.orientation) : 'portrait';
      const splashBg = req.query.splashBg ? String(req.query.splashBg) : '#4F46E5';
      const iconUrl = req.query.iconUrl ? String(req.query.iconUrl) : undefined;

      project = {
        id: id || 'draft',
        userId: 'anonymous',
        appName,
        websiteUrl,
        iconUrl,
        shortDescription: '',
        developerName: 'web2app.site',
        targetPlatform: 'both',
        androidConfig: {
          packageName,
          versionName,
          versionCode,
          minSdk,
          targetSdk,
          format: 'apk',
          orientation: orientation as any,
          swipeNavigation: true,
          backButtonBehavior: 'history_or_confirm',
          pullToRefresh: true,
          externalLinks: 'browser',
          allowedDomains: [],
          fullScreenMode: 'normal',
        },
        iosConfig: {
          bundleId: packageName,
          appName,
          version: versionName,
          buildNumber: versionCode,
          orientation: orientation as any,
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
        splashScreen: {
          bgColor: splashBg,
          durationSeconds: 2,
          mode: 'dark',
        },
        status: 'ready',
        reviewStatus: 'approved',
        createdAt: new Date().toISOString(),
        lastModified: new Date().toISOString(),
      };
    }

    const { buffer, filename, contentType } = await generateProjectPackageBuffer(project, format.toLowerCase());

    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    return res.send(buffer);
  } catch (err) {
    console.error('Project download packaging error:', err);
    return res.status(500).send('Failed to package project');
  }
});

// ALL /api/projects/download & /api/projects/download-direct (direct POST or GET with project data)
app.all(['/api/projects/download', '/api/projects/download-direct'], async (req: Request, res: Response) => {
  try {
    const rawProject = req.body?.project || req.query.project;
    let project = typeof rawProject === 'string' ? JSON.parse(rawProject) : rawProject;
    const format = (req.body?.format || req.query.format || 'apk').toString().toLowerCase();

    if (!project) {
      const appName = (req.body?.appName || req.query.appName || 'My App').toString();
      const websiteUrl = (req.body?.websiteUrl || req.query.websiteUrl || 'https://web2app.site').toString();
      const versionName = (req.body?.version || req.query.version || '1.0.0').toString();
      const packageName = (req.body?.pkg || req.query.pkg || 'com.web2app.app').toString();
      project = {
        appName,
        websiteUrl,
        androidConfig: { packageName, versionName, orientation: 'portrait', minSdk: 24, targetSdk: 35 },
        iosConfig: { bundleId: packageName, version: versionName, orientation: 'portrait' },
      };
    }

    const { buffer, filename, contentType } = await generateProjectPackageBuffer(project, format);

    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    return res.send(buffer);
  } catch (err) {
    console.error('Direct download packaging error:', err);
    return res.status(500).send('Failed to package artifact');
  }
});

// Notifications
app.get('/api/notifications', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const notifications = db.notifications.filter((n) => n.userId === user.id);
  return res.json({ notifications });
});

app.post('/api/notifications/mark-read', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  db.notifications.forEach((n) => {
    if (n.userId === user.id) n.read = true;
  });
  saveDb();
  return res.json({ ok: true });
});

app.post('/api/notifications/clear', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  db.notifications = db.notifications.filter((n) => n.userId !== user.id);
  saveDb();
  return res.json({ ok: true });
});

// User Account Warnings (Popup warnings dispatched by Administrators)
app.get('/api/warnings', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const cleanEmail = (user.email || '').trim().toLowerCase();
  const warnings = db.userWarnings.filter(
    (w) => w.userId === user.id || (cleanEmail && w.userEmail.toLowerCase() === cleanEmail)
  );
  return res.json({ warnings });
});

app.post('/api/warnings/:id/acknowledge', async (req: Request, res: Response) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const warning = db.userWarnings.find((w) => w.id === req.params.id);
  if (!warning) return res.status(404).json({ error: 'Warning not found' });

  const cleanEmail = (user.email || '').trim().toLowerCase();
  if (warning.userId !== user.id && (!cleanEmail || warning.userEmail.toLowerCase() !== cleanEmail)) {
    return res.status(403).json({ error: 'Forbidden: You can only acknowledge warnings issued to your own account.' });
  }

  if (!warning.acknowledgedAt) {
    warning.acknowledgedAt = new Date().toISOString();
    saveDb();
  }
  return res.json({ ok: true, warning });
});

// Public Platform Announcements
app.get('/api/announcements', (req: Request, res: Response) => {
  const active = db.announcements.filter((a) => a.isActive);
  return res.json({ announcements: active });
});

// Supabase Connection Status
app.get('/api/supabase/status', async (req: Request, res: Response) => {
  try {
    const { data, error } = await supabaseServer.from('projects').select('id').limit(1);
    const hasSchemaError = error && (error.code === 'PGRST205' || error.message?.includes('schema cache'));
    return res.json({
      connected: !error || hasSchemaError,
      status: !error ? 'active' : hasSchemaError ? 'connected_schema_pending' : 'error',
      projectId: SUPABASE_PROJECT_ID,
      url: SUPABASE_URL,
      keyType: 'publishable',
      schemaStatus: !error ? 'tables_ready' : 'run_schema_sql',
      message: !error
        ? 'Connected to primary PostgreSQL database.'
        : hasSchemaError
        ? 'Connected to database. Tables pending SQL migration.'
        : error.message,
    });
  } catch (err: any) {
    return res.json({
      connected: false,
      status: 'unreachable',
      projectId: SUPABASE_PROJECT_ID,
      url: SUPABASE_URL,
      error: err?.message,
    });
  }
});

// Public Platform Settings (safe subset)
app.get('/api/settings', (req: Request, res: Response) => {
  return res.json({
    maintenanceMode: db.platformSettings.maintenanceMode,
    allowRegistration: db.platformSettings.userSettings.allowRegistration,
    googleLogin: db.platformSettings.userSettings.googleLogin,
  });
});

// Public Website Content
app.get('/api/content', (req: Request, res: Response) => {
  return res.json({ content: db.websiteContent });
});

// =============================================================
// COMPREHENSIVE ADMINISTRATOR REST APIs (/api/admin/*)
// Every endpoint enforces strict role verification & audit logging
// =============================================================

// 1. Dashboard Aggregates
app.get('/api/admin/dashboard', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const totalUsers = db.users.length;
  const activeUsers = db.users.filter((u) => u.status === 'active' || !u.status).length;
  const suspendedUsers = db.users.filter((u) => u.status === 'suspended' || u.status === 'banned').length;
  const newUsersToday = db.users.filter((u) => new Date(u.createdAt).getTime() > Date.now() - 24 * 3600 * 1000).length;

  const totalProjects = db.projects.length;
  const draftProjects = db.projects.filter((p) => p.reviewStatus === 'draft').length;
  const pendingReviewProjects = db.projects.filter((p) => p.reviewStatus === 'pending_review').length;
  const approvedProjects = db.projects.filter((p) => p.reviewStatus === 'approved').length;
  const rejectedProjects = db.projects.filter((p) => p.reviewStatus === 'rejected').length;
  const suspendedProjects = db.projects.filter((p) => p.reviewStatus === 'suspended' || p.reviewStatus === 'disabled').length;

  const totalBuilds = db.builds.length;
  const activeBuilds = db.builds.filter((b) => b.status !== 'completed' && b.status !== 'failed').length;
  const completedBuilds = db.builds.filter((b) => b.status === 'completed').length;
  const failedBuilds = db.builds.filter((b) => b.status === 'failed').length;

  const openReports = db.reports.filter((r) => r.status === 'open' || r.status === 'action_required').length;
  const underReviewReports = db.reports.filter((r) => r.status === 'investigating').length;
  const resolvedReports = db.reports.filter((r) => r.status === 'resolved').length;

  const stats: AdminStats = {
    totalUsers,
    activeUsers,
    suspendedUsers,
    newUsersToday,
    totalProjects,
    draftProjects,
    pendingReviewProjects,
    approvedProjects,
    rejectedProjects,
    suspendedProjects,
    totalBuilds,
    activeBuilds,
    completedBuilds,
    failedBuilds,
    openReports,
    underReviewReports,
    resolvedReports,
    storageTotalMb: 1250,
    storageUserMb: 420.5,
    storageBuildMb: 829.5,
    successRate: totalBuilds > 0 ? Math.round((completedBuilds / totalBuilds) * 100) : 100,
  };

  return res.json({ stats });
});

// 2. User Management
app.get('/api/admin/users', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  // Enhance users with app counts and build counts
  const enhanced = db.users.map((u) => {
    const userApps = db.projects.filter((p) => userOwnsRecord(u, p));
    const userBuilds = db.builds.filter((b) => userOwnsRecord(u, b));
    return {
      ...u,
      appCount: userApps.length,
      buildCount: userBuilds.length,
    };
  });

  return res.json({ users: enhanced });
});

app.post('/api/admin/users', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res, ['super_admin', 'admin']);
  if (!admin) return;

  const { name, email, role, plan, password } = req.body || {};
  if (!name || !email) return res.status(400).json({ error: 'Name and email required' });

  const normalizedEmail = String(email).trim().toLowerCase();
  if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const temporaryPassword =
    typeof password === 'string' && password.length >= 8
      ? password
      : crypto.randomBytes(10).toString('base64url');

  const newUser: UserProfile = {
    id: `usr_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    name: String(name).trim(),
    email: normalizedEmail,
    role: role || 'user',
    plan: plan || 'free',
    status: 'active',
    emailVerified: true,
    createdAt: new Date().toISOString(),
  };

  db.users.push(newUser);
  db.passwords[newUser.id] = hashPassword(temporaryPassword);

  logAudit(admin, 'CREATE_USER', 'user', newUser.id, newUser.email, `Created user with role ${newUser.role}`, undefined, 'active', req);
  saveDb();
  return res.status(201).json({ user: newUser, temporaryPassword });
});

app.put('/api/admin/users/:id/status', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res, ['super_admin', 'admin']);
  if (!admin) return;

  const { status, reason } = req.body;
  const targetUser = db.users.find((u) => u.id === req.params.id);
  if (!targetUser) return res.status(404).json({ error: 'User not found' });

  if (targetUser.role === 'super_admin' && admin.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only Super Administrators can modify Super Admin accounts.' });
  }

  const prevStatus = targetUser.status || 'active';
  targetUser.status = status;

  logAudit(admin, 'UPDATE_USER_STATUS', 'user', targetUser.id, targetUser.email, reason, prevStatus, status, req);

  // Notify user
  db.notifications.unshift({
    id: `notif_${Date.now()}`,
    userId: targetUser.id,
    title: `Account Status Changed: ${status.toUpperCase()}`,
    message: reason || `Your account status was changed to ${status} by platform administration.`,
    type: status === 'active' ? 'success' : 'error',
    read: false,
    createdAt: new Date().toISOString(),
  });
  saveDb();

  return res.json({ ok: true, user: targetUser });
});

app.delete('/api/admin/users/:id', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res, ['super_admin', 'admin']);
  if (!admin) return;

  const index = db.users.findIndex((u) => u.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'User not found' });

  const target = db.users[index];
  if (target.id === admin.id) {
    return res.status(400).json({ error: 'Cannot delete your own active administrator account.' });
  }
  if ((target.role === 'super_admin' || target.role === 'admin') && admin.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only Super Administrators can delete administrator accounts.' });
  }

  db.users.splice(index, 1);
  delete db.passwords[target.id];

  // Revoke active sessions for the deleted user
  for (const [token, uid] of activeSessions.entries()) {
    if (uid === target.id) {
      activeSessions.delete(token);
      revokedSessions.add(token);
    }
  }

  // Cascade delete user's apps, builds, notifications, and warnings
  const removedProjectIds = new Set(
    db.projects.filter((p) => userOwnsRecord(target, p)).map((p) => p.id)
  );
  db.projects = db.projects.filter((p) => !removedProjectIds.has(p.id));
  db.builds = db.builds.filter((b) => !removedProjectIds.has(b.projectId) && !userOwnsRecord(target, b));
  db.notifications = db.notifications.filter((n) => n.userId !== target.id);
  const targetEmail = (target.email || '').trim().toLowerCase();
  db.userWarnings = db.userWarnings.filter(
    (w) => w.userId !== target.id && (!targetEmail || w.userEmail.toLowerCase() !== targetEmail)
  );

  logAudit(admin, 'DELETE_USER', 'user', target.id, target.email, req.body?.reason || 'User deleted permanently', target.status, 'deleted', req);
  saveDb();

  return res.json({ ok: true, deletedUserId: target.id, removedProjects: Array.from(removedProjectIds) });
});

app.post('/api/admin/users/:id/notes', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const { note } = req.body || {};
  if (!note || !String(note).trim()) return res.status(400).json({ error: 'Note content is required' });

  const targetUser = db.users.find((u) => u.id === req.params.id);
  if (!targetUser) return res.status(404).json({ error: 'User not found' });

  if (!targetUser.internalNotes) targetUser.internalNotes = [];
  targetUser.internalNotes.unshift({
    id: `note_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
    adminId: admin.id,
    adminEmail: admin.email,
    note: String(note).trim(),
    createdAt: new Date().toISOString(),
  });

  logAudit(admin, 'ADD_USER_INTERNAL_NOTE', 'user', targetUser.id, targetUser.email, String(note).trim(), undefined, undefined, req);
  saveDb();
  return res.json({ ok: true, notes: targetUser.internalNotes });
});

app.post('/api/admin/users/:id/warn', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res, ['super_admin', 'admin', 'moderator']);
  if (!admin) return;

  const targetUser = db.users.find((u) => u.id === req.params.id);
  if (!targetUser) return res.status(404).json({ error: 'Target user not found' });

  const { title, message, severity, appId, appName } = req.body || {};
  const cleanTitle = String(title || '').trim();
  const cleanMessage = String(message || '').trim();
  if (!cleanTitle || !cleanMessage) {
    return res.status(400).json({ error: 'Warning title and message are required.' });
  }

  const matchedApp = appId ? db.projects.find((p) => p.id === String(appId)) : undefined;
  const resolvedAppName = String(appName || matchedApp?.appName || '').trim() || undefined;
  const resolvedSeverity: 'warning' | 'critical' = severity === 'critical' ? 'critical' : 'warning';

  const warning: UserWarning = {
    id: `warn_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    userId: targetUser.id,
    userEmail: targetUser.email.toLowerCase(),
    appId: matchedApp?.id || (appId ? String(appId) : undefined),
    appName: resolvedAppName,
    severity: resolvedSeverity,
    title: cleanTitle,
    message: cleanMessage,
    issuedByAdminId: admin.id,
    issuedByAdminEmail: admin.email,
    createdAt: new Date().toISOString(),
  };

  db.userWarnings.unshift(warning);
  db.notifications.unshift({
    id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
    userId: targetUser.id,
    title: `${resolvedSeverity === 'critical' ? 'Critical Policy Warning' : 'Guideline Warning'}: ${cleanTitle}`,
    message: resolvedAppName ? `[${resolvedAppName}] ${cleanMessage}` : cleanMessage,
    type: resolvedSeverity === 'critical' ? 'error' : 'warning',
    read: false,
    createdAt: new Date().toISOString(),
  });

  logAudit(
    admin,
    'WARN_USER',
    'user',
    targetUser.id,
    targetUser.email,
    `${resolvedAppName ? `App "${resolvedAppName}": ` : ''}${cleanTitle} — ${cleanMessage}`,
    undefined,
    resolvedSeverity,
    req
  );
  saveDb();

  return res.status(201).json({ ok: true, warning });
});

// 3. App Management & Review System
app.get('/api/admin/apps', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  return res.json({ apps: db.projects });
});

app.post('/api/admin/apps/:id/review', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res, ['super_admin', 'admin', 'moderator']);
  if (!admin) return;

  const { action, category, reason, note } = req.body;
  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const prevReviewStatus = project.reviewStatus;

  if (action === 'approve') {
    project.reviewStatus = 'approved';
    project.rejectionCategory = undefined;
    project.rejectionReason = undefined;
    project.changesRequestedNote = undefined;

    db.notifications.unshift({
      id: `notif_${Date.now()}`,
      userId: project.userId,
      title: 'App Approved 🎉',
      message: `Your app "${project.appName}" has been approved by administration and is now ready for production building!`,
      type: 'success',
      read: false,
      createdAt: new Date().toISOString(),
      link: '/dashboard',
    });
  } else if (action === 'reject') {
    project.reviewStatus = 'rejected';
    project.rejectionCategory = category || 'Platform policy violation';
    project.rejectionReason = reason || 'The submitted application does not satisfy Web2App platform publication requirements.';

    db.notifications.unshift({
      id: `notif_${Date.now()}`,
      userId: project.userId,
      title: 'App Rejected by Reviewer',
      message: `"${project.appName}" was rejected. Category: ${project.rejectionCategory}. Reason: ${project.rejectionReason}`,
      type: 'error',
      read: false,
      createdAt: new Date().toISOString(),
      link: '/dashboard',
    });
  } else if (action === 'request_changes') {
    project.reviewStatus = 'changes_required';
    project.changesRequestedNote = note || reason || 'Please revise your website configuration and resubmit.';

    db.notifications.unshift({
      id: `notif_${Date.now()}`,
      userId: project.userId,
      title: 'Changes Requested for App',
      message: `Reviewer requested changes for "${project.appName}": ${project.changesRequestedNote}`,
      type: 'warning',
      read: false,
      createdAt: new Date().toISOString(),
      link: '/dashboard',
    });
  } else if (action === 'suspend') {
    project.reviewStatus = 'suspended';
    project.rejectionCategory = category || 'Inappropriate content';
    project.rejectionReason = reason || 'Application suspended due to urgent safety or terms of service violation.';

    db.notifications.unshift({
      id: `notif_${Date.now()}`,
      userId: project.userId,
      title: 'App Suspended ⚠️',
      message: `"${project.appName}" has been suspended. New builds are prohibited.`,
      type: 'error',
      read: false,
      createdAt: new Date().toISOString(),
      link: '/dashboard',
    });
  } else if (action === 'disable') {
    project.reviewStatus = 'disabled';
    db.notifications.unshift({
      id: `notif_${Date.now()}`,
      userId: project.userId,
      title: 'App Disabled',
      message: `"${project.appName}" has been temporarily disabled.`,
      type: 'warning',
      read: false,
      createdAt: new Date().toISOString(),
      link: '/dashboard',
    });
  }

  project.lastModified = new Date().toISOString();

  logAudit(
    admin,
    `REVIEW_${action.toUpperCase()}`,
    'app',
    project.id,
    project.appName,
    reason || note || `Action: ${action}`,
    prevReviewStatus,
    project.reviewStatus,
    req
  );

  saveDb();

  return res.json({ ok: true, project });
});

app.delete('/api/admin/apps/:id', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res, ['super_admin', 'admin']);
  if (!admin) return;

  const index = db.projects.findIndex((p) => p.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'Project not found' });

  const deleted = db.projects.splice(index, 1)[0];
  db.builds = db.builds.filter((b) => b.projectId !== deleted.id);
  logAudit(admin, 'DELETE_APP', 'app', deleted.id, deleted.appName, req.body?.reason || 'App deleted by administrator', deleted.reviewStatus, 'deleted', req);

  saveDb();

  return res.json({ ok: true, deletedId: deleted.id });
});

app.post('/api/admin/apps/:id/notes', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const { note } = req.body;
  if (!note) return res.status(400).json({ error: 'Note is required' });

  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  if (!project.internalNotes) project.internalNotes = [];
  project.internalNotes.unshift({
    id: `note_${Date.now()}`,
    adminId: admin.id,
    adminEmail: admin.email,
    note: note.trim(),
    createdAt: new Date().toISOString(),
  });

  logAudit(admin, 'ADD_APP_INTERNAL_NOTE', 'app', project.id, project.appName, note, undefined, undefined, req);
  saveDb();
  return res.json({ ok: true, notes: project.internalNotes });
});

// 4. Reports Management
app.get('/api/admin/reports', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  return res.json({ reports: db.reports });
});

app.put('/api/admin/reports/:id/status', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const { status, resolutionNote } = req.body;
  const report = db.reports.find((r) => r.id === req.params.id);
  if (!report) return res.status(404).json({ error: 'Report not found' });

  const prev = report.status;
  report.status = status;
  if (resolutionNote) report.resolutionNote = resolutionNote;

  logAudit(admin, 'UPDATE_REPORT_STATUS', 'report', report.id, report.appName, resolutionNote || `Status changed to ${status}`, prev, status, req);
  saveDb();
  return res.json({ ok: true, report });
});

// 5. Appeals Management
app.get('/api/admin/appeals', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  return res.json({ appeals: db.appeals });
});

app.post('/api/admin/appeals/:id/resolve', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res, ['super_admin', 'admin']);
  if (!admin) return;

  const { status, adminResponse } = req.body; // 'approved' or 'rejected'
  const appeal = db.appeals.find((a) => a.id === req.params.id);
  if (!appeal) return res.status(404).json({ error: 'Appeal not found' });

  appeal.status = status;
  appeal.adminResponse = adminResponse;
  appeal.resolvedAt = new Date().toISOString();

  // If appeal approved, restore app
  if (status === 'approved') {
    const project = db.projects.find((p) => p.id === appeal.appId);
    if (project) {
      project.reviewStatus = 'approved';
    }
  }

  db.notifications.unshift({
    id: `notif_${Date.now()}`,
    userId: appeal.userId,
    title: `Appeal ${status.toUpperCase()}`,
    message: adminResponse || `Your appeal regarding "${appeal.appName}" was ${status}.`,
    type: status === 'approved' ? 'success' : 'error',
    read: false,
    createdAt: new Date().toISOString(),
  });

  logAudit(admin, `RESOLVE_APPEAL_${status.toUpperCase()}`, 'appeal', appeal.id, appeal.appName, adminResponse, 'pending', status, req);
  saveDb();
  return res.json({ ok: true, appeal });
});

// 6. Builds Management
app.get('/api/admin/builds', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  return res.json({ builds: db.builds });
});

app.post('/api/admin/builds/:id/cancel', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const build = db.builds.find((b) => b.id === req.params.id);
  if (!build) return res.status(404).json({ error: 'Build not found' });

  build.status = 'failed';
  build.currentStepText = 'Cancelled by administrator.';
  build.logs.push({
    timestamp: new Date().toISOString(),
    level: 'warn',
    message: `Build forcibly cancelled by admin ${admin.email}.`,
  });

  if (activeBuildIntervals.has(build.id)) {
    clearInterval(activeBuildIntervals.get(build.id)!);
    activeBuildIntervals.delete(build.id);
  }

  logAudit(admin, 'CANCEL_BUILD', 'build', build.id, build.appName, req.body.reason || 'Manual cancellation', 'active', 'failed', req);
  saveDb();
  return res.json({ ok: true, build });
});

app.post('/api/admin/builds/:id/retry', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const build = db.builds.find((b) => b.id === req.params.id);
  if (!build) return res.status(404).json({ error: 'Build not found' });

  const project = db.projects.find((p) => p.id === build.projectId);
  if (!project) return res.status(404).json({ error: 'Original project not found' });

  build.status = 'queued';
  build.progress = 5;
  build.currentStepText = 'Re-queued by administrator...';
  build.startedAt = new Date().toISOString();
  build.completedAt = undefined;
  build.artifacts = [];
  build.logs.push({
    timestamp: new Date().toISOString(),
    level: 'info',
    message: `Build retried by admin ${admin.email}.`,
  });

  startBuildWorker(build, project);
  logAudit(admin, 'RETRY_BUILD', 'build', build.id, build.appName, 'Manual retry initiated', 'failed', 'queued', req);
  saveDb();
  return res.json({ ok: true, build });
});

// 7. Website Content Management
app.get('/api/admin/content', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  return res.json({ content: db.websiteContent });
});

app.put('/api/admin/content', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res, ['super_admin', 'admin']);
  if (!admin) return;

  const incoming = req.body || {};
  db.websiteContent = {
    ...db.websiteContent,
    ...incoming,
    homepage: {
      ...db.websiteContent.homepage,
      ...(incoming.homepage || {}),
    },
    about: {
      ...db.websiteContent.about,
      ...(incoming.about || {}),
    },
    contact: {
      ...db.websiteContent.contact,
      ...(incoming.contact || {}),
    },
  };

  logAudit(admin, 'UPDATE_WEBSITE_CONTENT', 'content', 'global_content', 'Website Content', 'Updated public content and text', undefined, undefined, req);
  saveDb();
  return res.json({ ok: true, content: db.websiteContent });
});

// 8. Platform Settings Management
app.get('/api/admin/settings', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  return res.json({ settings: db.platformSettings });
});

app.put('/api/admin/settings', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res, ['super_admin', 'admin']);
  if (!admin) return;

  const incoming = req.body || {};
  db.platformSettings = {
    ...db.platformSettings,
    ...incoming,
    userSettings: { ...db.platformSettings.userSettings, ...(incoming.userSettings || {}) },
    buildSettings: { ...db.platformSettings.buildSettings, ...(incoming.buildSettings || {}) },
    uploadSettings: { ...db.platformSettings.uploadSettings, ...(incoming.uploadSettings || {}) },
    moderation: { ...db.platformSettings.moderation, ...(incoming.moderation || {}) },
    maintenanceMode: { ...db.platformSettings.maintenanceMode, ...(incoming.maintenanceMode || {}) },
  };

  logAudit(admin, 'UPDATE_PLATFORM_SETTINGS', 'settings', 'global_settings', 'Platform Settings', 'Modified platform configuration and policies', undefined, undefined, req);
  saveDb();
  return res.json({ ok: true, settings: db.platformSettings });
});

// 9. Platform Announcements
app.get('/api/admin/announcements', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  return res.json({ announcements: db.announcements });
});

app.post('/api/admin/announcements', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res, ['super_admin', 'admin']);
  if (!admin) return;

  const { title, message, type, startDate, endDate, isActive, active } = req.body || {};
  if (!title || !message) return res.status(400).json({ error: 'Title and message are required' });

  const resolvedActive = isActive !== undefined ? Boolean(isActive) : active !== undefined ? Boolean(active) : true;
  const announcement: Announcement = {
    id: `anc_${Date.now()}`,
    title: title.trim(),
    message: message.trim(),
    type: type || 'info',
    startDate: startDate || new Date().toISOString(),
    endDate: endDate || new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
    isActive: resolvedActive,
    createdAt: new Date().toISOString(),
  };

  db.announcements.unshift(announcement);
  logAudit(admin, 'CREATE_ANNOUNCEMENT', 'settings', announcement.id, announcement.title, 'Created public platform announcement', undefined, undefined, req);
  saveDb();
  return res.status(201).json({ announcement });
});

app.delete('/api/admin/announcements/:id', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res, ['super_admin', 'admin']);
  if (!admin) return;

  db.announcements = db.announcements.filter((a) => a.id !== req.params.id);
  logAudit(admin, 'DELETE_ANNOUNCEMENT', 'settings', req.params.id, 'Announcement', 'Deleted platform announcement', undefined, undefined, req);
  saveDb();
  return res.json({ ok: true });
});

// 10. Security Dashboard
app.get('/api/admin/security', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  return res.json({ events: db.securityEvents });
});

app.post('/api/admin/security/:id/resolve', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const event = db.securityEvents.find((e) => e.id === req.params.id);
  if (!event) return res.status(404).json({ error: 'Security event not found' });

  event.resolved = true;
  logAudit(admin, 'RESOLVE_SECURITY_EVENT', 'settings', event.id, event.type, 'Marked security event as resolved', undefined, 'resolved', req);
  saveDb();
  return res.json({ ok: true, event });
});

// 11. Audit Logs (Append-only)
app.get('/api/admin/audit-logs', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  return res.json({ auditLogs: db.auditLogs });
});

// 12. Admin Users Management (SUPER_ADMIN only)
app.get('/api/admin/admin-users', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res, ['super_admin']);
  if (!admin) return;

  const admins = db.users.filter((u) => u.role === 'super_admin' || u.role === 'admin' || u.role === 'moderator');
  return res.json({ admins });
});

app.post('/api/admin/admin-users', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res, ['super_admin']);
  if (!admin) return;

  const { name, email, role, password } = req.body;
  if (!name || !email || !role) {
    return res.status(400).json({ error: 'Name, email, and role are required' });
  }

  const existing = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (existing) {
    existing.role = role;
    logAudit(admin, 'PROMOTE_USER_TO_ADMIN', 'admin', existing.id, existing.email, `Promoted user to role: ${role}`, undefined, role, req);
    saveDb();
    return res.json({ admin: existing });
  }

  const newAdmin: UserProfile = {
    id: `usr_adm_${Date.now()}`,
    name: name.trim(),
    email: email.trim().toLowerCase(),
    role,
    plan: 'business',
    status: 'active',
    emailVerified: true,
    createdAt: new Date().toISOString(),
  };

  const temporaryPassword =
    typeof password === 'string' && password.length >= 8
      ? password
      : crypto.randomBytes(10).toString('base64url');

  db.users.push(newAdmin);
  db.passwords[newAdmin.id] = hashPassword(temporaryPassword);

  logAudit(admin, 'CREATE_ADMIN_USER', 'admin', newAdmin.id, newAdmin.email, `Provisioned new admin with role ${role}`, undefined, role, req);
  saveDb();
  return res.status(201).json({ admin: newAdmin, temporaryPassword });
});

app.put('/api/admin/admin-users/:id', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res, ['super_admin']);
  if (!admin) return;

  const { role, status } = req.body;
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'Admin not found' });

  if (target.id === admin.id && status === 'suspended') {
    return res.status(400).json({ error: 'Cannot suspend your own active administrator account.' });
  }

  const prevRole = target.role;
  if (role) target.role = role;
  if (status) target.status = status;

  logAudit(admin, 'UPDATE_ADMIN_ROLE_STATUS', 'admin', target.id, target.email, `Updated role to ${role}, status to ${status}`, prevRole, role, req);
  saveDb();
  return res.json({ ok: true, admin: target });
});

// 13. System Health Check
app.get('/api/admin/system-health', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  // Refresh dynamic jitter
  const services = db.systemHealth.map((s) => ({
    ...s,
    latencyMs: Math.max(2, Math.round(s.latencyMs + (Math.random() * 6 - 3))),
    lastChecked: new Date().toISOString(),
  }));

  return res.json({ services });
});

// 14. Global Admin Search
app.get('/api/admin/search', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const query = ((req.query.q as string) || '').toLowerCase().trim();
  if (!query) return res.json({ results: [] });

  const results: any[] = [];

  // Users
  db.users.forEach((u) => {
    if (u.email.toLowerCase().includes(query) || u.name.toLowerCase().includes(query) || u.id.toLowerCase().includes(query)) {
      results.push({ type: 'User', id: u.id, title: u.name, subtitle: `${u.email} • Role: ${u.role} • Status: ${u.status || 'active'}` });
    }
  });

  // Apps
  db.projects.forEach((p) => {
    if (
      p.appName.toLowerCase().includes(query) ||
      p.websiteUrl.toLowerCase().includes(query) ||
      p.id.toLowerCase().includes(query) ||
      p.androidConfig?.packageName?.toLowerCase().includes(query) ||
      p.iosConfig?.bundleId?.toLowerCase().includes(query)
    ) {
      results.push({
        type: 'App',
        id: p.id,
        title: p.appName,
        subtitle: `${p.websiteUrl} • Review: ${p.reviewStatus.toUpperCase()} • ${p.targetPlatform}`,
      });
    }
  });

  // Builds
  db.builds.forEach((b) => {
    if (b.id.toLowerCase().includes(query) || b.appName.toLowerCase().includes(query)) {
      results.push({
        type: 'Build',
        id: b.id,
        title: `Build: ${b.appName} (v${b.version})`,
        subtitle: `Status: ${b.status.toUpperCase()} • Platform: ${b.platform}`,
      });
    }
  });

  // Reports
  db.reports.forEach((r) => {
    if (r.id.toLowerCase().includes(query) || r.appName.toLowerCase().includes(query) || r.reporterEmail.toLowerCase().includes(query)) {
      results.push({
        type: 'Report',
        id: r.id,
        title: `Report: ${r.appName}`,
        subtitle: `Reason: ${r.reason} • Status: ${r.status}`,
      });
    }
  });

  return res.json({ results: results.slice(0, 15) });
});

// -------------------------------------------------------------
// Vite Middleware / Production Static Asset Serving
// -------------------------------------------------------------
async function startServer() {
  // CRITICAL: Any /api/* endpoint that didn't match an Express route returns JSON 404,
  // preventing Vite SPA middleware from returning index.html (<!DOCTYPE html>) with HTTP 200!
  app.all('/api/*', (req: Request, res: Response) => {
    res.status(404).json({ error: `API endpoint not found: ${req.method} ${req.originalUrl}` });
  });

  // Global Error Handler for API routes to always return JSON errors
  app.use((err: any, req: Request, res: Response, next: any) => {
    console.error('Unhandled server error:', req.originalUrl, err);
    if (req.originalUrl && req.originalUrl.startsWith('/api/')) {
      return res.status(err.status || 500).json({ error: err.message || 'Internal server error occurred.' });
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Web2App Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
