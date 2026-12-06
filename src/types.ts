export type Platform = 'android' | 'ios' | 'both';

export type BuildFormat = 'apk' | 'aab' | 'both' | 'ios_project' | 'ipa';

export type BuildStatus =
  | 'queued'
  | 'preparing'
  | 'downloading_config'
  | 'preparing_assets'
  | 'generating_native'
  | 'installing_deps'
  | 'compiling'
  | 'signing'
  | 'finalizing'
  | 'completed'
  | 'failed';

export type UserRole = 'user' | 'moderator' | 'admin' | 'super_admin';

export type UserAccountStatus = 'active' | 'suspended' | 'banned' | 'pending';

export type AppReviewStatus =
  | 'draft'
  | 'pending_review'
  | 'changes_required'
  | 'approved'
  | 'rejected'
  | 'suspended'
  | 'disabled'
  | 'deleted';

export type AppProjectStatus = 'draft' | 'ready' | 'building' | 'build_successful' | 'build_failed';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl?: string;
  plan: 'free' | 'pro' | 'business';
  status?: UserAccountStatus;
  createdAt: string;
  lastLogin?: string;
  twoFactorEnabled?: boolean;
  emailVerified?: boolean;
  internalNotes?: InternalAdminNote[];
}

export interface InternalAdminNote {
  id: string;
  adminId: string;
  adminEmail: string;
  note: string;
  createdAt: string;
}

export interface AndroidConfig {
  packageName: string;
  versionName: string;
  versionCode: number;
  minSdk: number;
  targetSdk: number;
  format: 'apk' | 'aab' | 'both';
  orientation: 'portrait' | 'landscape' | 'both';
  swipeNavigation: boolean;
  backButtonBehavior: 'history_or_confirm' | 'history_or_exit' | 'always_exit';
  pullToRefresh: boolean;
  externalLinks: 'in_app' | 'browser' | 'ask';
  allowedDomains: string[];
  fullScreenMode: 'normal' | 'edge_to_edge' | 'immersive';
}

export interface IosConfig {
  bundleId: string;
  appName: string;
  version: string;
  buildNumber: number;
  orientation: 'portrait' | 'landscape' | 'both';
  statusBarStyle: 'default' | 'light' | 'dark' | 'hidden';
  safeAreaHandling: boolean;
  externalLinks: 'in_app' | 'browser' | 'ask';
  allowedDomains: string[];
}

export interface AppPermissions {
  camera: boolean;
  microphone: boolean;
  location: boolean;
  photos: boolean;
  notifications: boolean;
  storage: boolean;
}

export interface SplashScreenConfig {
  bgColor: string;
  logoUrl?: string;
  durationSeconds: number;
  mode: 'light' | 'dark' | 'system';
  titleText?: string;
}

export interface WebViewEngineConfig {
  javaScriptEnabled: boolean;
  domStorageEnabled: boolean;
  databaseEnabled: boolean;
  geolocationEnabled: boolean;
  userAgent: string;
  allowFileAccess: boolean;
  cacheMode: 'default' | 'cache_first' | 'no_cache';
}

export interface AutomatedSafetyCheck {
  urlValid: boolean;
  isHttps: boolean;
  isReachable: boolean;
  statusCode?: number;
  suspiciousKeywordsFound: string[];
  excessivePermissionsFlag: boolean;
  hasCspRestrictions: boolean;
  safetyScore: number; // 0 - 100
  summary: string;
  checkedAt: string;
}

export interface AppProject {
  id: string;
  userId: string;
  userEmail?: string;
  appName: string;
  websiteUrl: string;
  shortDescription: string;
  developerName: string;
  targetPlatform: Platform;
  iconUrl?: string;
  splashScreen: SplashScreenConfig;
  androidConfig: AndroidConfig;
  iosConfig: IosConfig;
  permissions: AppPermissions;
  webViewEngine: WebViewEngineConfig;
  status: AppProjectStatus;
  reviewStatus: AppReviewStatus;
  rejectionReason?: string;
  rejectionCategory?: string;
  changesRequestedNote?: string;
  automatedCheck?: AutomatedSafetyCheck;
  internalNotes?: InternalAdminNote[];
  createdAt: string;
  lastModified: string;
  lastBuildId?: string;
}

export interface BuildLogItem {
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'success';
  message: string;
}

export interface BuildArtifact {
  id: string;
  name: string;
  type: 'apk' | 'aab' | 'ios_project' | 'ipa' | 'source_zip';
  sizeBytes: number;
  downloadUrl: string;
  checksumSha256?: string;
}

export interface BuildJob {
  id: string;
  projectId: string;
  appName: string;
  userId: string;
  userEmail?: string;
  platform: Platform;
  format: BuildFormat;
  version: string;
  status: BuildStatus;
  progress: number;
  currentStepText: string;
  startedAt: string;
  completedAt?: string;
  durationSeconds?: number;
  errorReason?: string;
  logs: BuildLogItem[];
  artifacts: BuildArtifact[];
  cpuUsage?: string;
  memoryUsage?: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  createdAt: string;
  link?: string;
}

export interface UrlValidationResult {
  ok: boolean;
  statusCode?: number;
  canEmbed: boolean;
  warning?: string;
  responseTimeMs?: number;
  isHttps: boolean;
  hasXFrameOptions?: boolean;
  hasCspFrameAncestors?: boolean;
  title?: string;
  siteName?: string;
  description?: string;
  iconUrl?: string;
  normalizedUrl?: string;
}

// -------------------------------------------------------------
// Admin & Moderation Domain Models
// -------------------------------------------------------------

export interface ReportItem {
  id: string;
  appId: string;
  appName: string;
  reportedUserId: string;
  reportedUserEmail: string;
  reporterEmail: string;
  reason: string;
  description: string;
  status: 'open' | 'investigating' | 'action_required' | 'resolved' | 'dismissed';
  createdAt: string;
  resolutionNote?: string;
}

export interface AppAppeal {
  id: string;
  appId: string;
  appName: string;
  userId: string;
  userEmail: string;
  reason: string;
  additionalInfo: string;
  status: 'pending' | 'approved' | 'rejected';
  submittedAt: string;
  adminResponse?: string;
  resolvedAt?: string;
}

export interface AuditLog {
  id: string;
  adminId: string;
  adminEmail: string;
  action: string;
  targetType: 'user' | 'app' | 'report' | 'build' | 'content' | 'settings' | 'admin' | 'appeal';
  targetId: string;
  targetName: string;
  reason?: string;
  previousStatus?: string;
  newStatus?: string;
  timestamp: string;
  ipAddress: string;
  userAgent: string;
}

export interface SecurityEvent {
  id: string;
  type:
    | 'failed_login'
    | 'suspicious_activity'
    | 'blocked_url'
    | 'build_security_failure'
    | 'account_lockout'
    | 'rate_limit_exceeded'
    | 'password_reset_request'
    | 'password_reset_success'
    | 'email_verification';
  severity: 'low' | 'medium' | 'high' | 'critical';
  target?: string;
  details: string;
  ipAddress: string;
  timestamp: string;
  resolved: boolean;
}

export interface UserWarning {
  id: string;
  userId: string;
  userEmail: string;
  appId?: string;
  appName?: string;
  severity: 'warning' | 'critical';
  title: string;
  message: string;
  issuedByAdminId: string;
  issuedByAdminEmail: string;
  createdAt: string;
  acknowledgedAt?: string;
}

export interface PlatformSettings {
  userSettings: {
    allowRegistration: boolean;
    googleLogin: boolean;
    emailLogin: boolean;
    emailVerification: boolean;
    maxProjectsPerUser: number;
  };
  buildSettings: {
    enableAndroidBuilds: boolean;
    enableIosBuilds: boolean;
    maxConcurrentBuilds: number;
    buildTimeoutMinutes: number;
    maxProjectSizeMb: number;
    sandboxedWorkers: boolean;
  };
  uploadSettings: {
    maxIconSizeMb: number;
    maxUploadSizeMb: number;
    allowedFileTypes: string[];
  };
  moderation: {
    requireAppReview: boolean;
    requireApprovalBeforeBuild: boolean;
    automaticWebsiteChecks: boolean;
    allowReportedAppsToBuild: boolean;
  };
  maintenanceMode: {
    enabled: boolean;
    message: string;
    estimatedReturnTime: string;
    supportContact: string;
  };
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'maintenance' | 'warning' | 'update';
  startDate?: string;
  endDate?: string;
  isActive?: boolean;
  active?: boolean;
  createdAt: string;
}

export interface HelpArticle {
  id: string;
  title: string;
  category: string;
  content: string;
  lastUpdated: string;
}

export interface WebsiteContent {
  homepage: {
    heroTitle: string;
    heroSubtitle: string;
    ctaPrimaryText: string;
    ctaSecondaryText: string;
    features: { title: string; desc: string }[];
    faq: { q: string; a: string }[];
    pricing: { name: string; price: string; period: string; features: string[] }[];
    footerNote: string;
  };
  about: {
    title: string;
    mission: string;
    teamInfo: string;
  };
  helpArticles: HelpArticle[];
  termsOfService: string;
  privacyPolicy: string;
  contact: {
    supportEmail: string;
    phone: string;
    office: string;
    responseTime: string;
  };
}

export interface SystemServiceHealth {
  id: string;
  name: string;
  status: 'operational' | 'warning' | 'unavailable';
  latencyMs: number;
  lastChecked: string;
  recentErrors?: string;
}

export interface AdminStats {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  newUsersToday: number;
  totalProjects: number;
  draftProjects: number;
  pendingReviewProjects: number;
  approvedProjects: number;
  rejectedProjects: number;
  suspendedProjects: number;
  totalBuilds: number;
  activeBuilds: number;
  completedBuilds: number;
  failedBuilds: number;
  openReports: number;
  underReviewReports: number;
  resolvedReports: number;
  storageTotalMb: number;
  storageUserMb: number;
  storageBuildMb: number;
  successRate: number;
}
