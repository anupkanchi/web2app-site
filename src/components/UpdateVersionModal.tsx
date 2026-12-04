import React, { useState } from 'react';
import {
  X,
  RefreshCw,
  ArrowUpCircle,
  Tag,
  Globe,
  Play,
  Save,
  Sparkles,
  Download,
  ShieldCheck,
  Search,
  UserPlus,
  CheckCircle2,
  AlertTriangle,
  ArrowRightLeft,
  ChevronDown,
  ChevronUp,
  Smartphone,
  Upload,
  RotateCcw,
  Bell,
  Layers,
  Cpu,
  Palette,
  Crop,
} from 'lucide-react';
import {
  AndroidConfig,
  AppProject,
  Platform,
  SplashScreenConfig,
  WebViewEngineConfig,
} from '../types';
import { api } from '../lib/api';
import { downloadProjectPackage } from '../lib/packageDownloader';
import { IconCropModal } from './IconCropModal';

interface UpdateVersionModalProps {
  isOpen: boolean;
  project: AppProject;
  currentUserEmail?: string;
  onClose: () => void;
  onUpdated: (updatedProject: AppProject) => void;
  onTransferred?: (projectId: string, newOwner: { id: string; name: string; email: string }) => void;
  onBuildAndSave?: (projectId: string, platform: Platform) => void;
}

type UpgradeTier = 'patch' | 'minor' | 'major';
type ModalTab = 'upgrade' | 'transfer';

interface FoundRecipient {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  isSelf?: boolean;
}

export const UpdateVersionModal: React.FC<UpdateVersionModalProps> = ({
  isOpen,
  project,
  currentUserEmail,
  onClose,
  onUpdated,
  onTransferred,
  onBuildAndSave,
}) => {
  const currentVersionName = project.androidConfig?.versionName || project.iosConfig?.version || '1.0.0';
  const currentVersionCode = project.androidConfig?.versionCode || project.iosConfig?.buildNumber || 1;
  const lockedPackageId = project.androidConfig?.packageName || project.iosConfig?.bundleId || 'com.web2app.app';

  const computeNextPatch = (v: string) => {
    const parts = v.split('.').map((p) => parseInt(p, 10) || 0);
    if (parts.length >= 3) {
      parts[2] += 1;
      return parts.join('.');
    }
    return `${v}.1`;
  };

  const computeNextMinor = (v: string) => {
    const parts = v.split('.').map((p) => parseInt(p, 10) || 0);
    if (parts.length >= 2) {
      parts[1] += 1;
      parts[2] = 0;
      return parts.join('.');
    }
    return '1.1.0';
  };

  const computeNextMajor = (v: string) => {
    const parts = v.split('.').map((p) => parseInt(p, 10) || 0);
    parts[0] += 1;
    if (parts.length > 1) parts[1] = 0;
    if (parts.length > 2) parts[2] = 0;
    return parts.join('.');
  };

  const patchVersion = computeNextPatch(currentVersionName);
  const minorVersion = computeNextMinor(currentVersionName);
  const majorVersion = computeNextMajor(currentVersionName);

  const tierInfo: Record<
    UpgradeTier,
    {
      label: string;
      version: string;
      shortHint: string;
      formTitle: string;
      description: string;
      defaultNotes: string;
    }
  > = {
    patch: {
      label: 'Patch',
      version: patchVersion,
      shortHint: 'Fixes, URL & cache tweaks',
      formTitle: 'Patch Maintenance Fields',
      description:
        'Use a Patch update for small maintenance fixes, broken link repairs, minor website URL adjustments, cache rules, and under-the-hood performance improvements that keep existing functionality intact. Because the Package ID stays locked alongside your existing signing key, this release installs cleanly over the current version without disrupting user sessions or data.',
      defaultNotes: `Patch v${patchVersion} release with maintenance fixes, URL/cache tuning, and performance improvements.`,
    },
    minor: {
      label: 'Minor',
      version: minorVersion,
      shortHint: 'Features, icon & name tweaks',
      formTitle: 'Minor Visual Refresh & Feature Fields',
      description:
        'Use a Minor update when adding backward-compatible features or visual refreshes such as an updated App Icon, minor App Name tweaks, splash screen changes, push notifications, or native navigation bars. Even with refreshed branding and new capabilities, the Package ID stays locked so existing users receive a seamless in-place upgrade rather than installing a separate app.',
      defaultNotes: `Minor v${minorVersion} update introducing refreshed branding and backward-compatible enhancements.`,
    },
    major: {
      label: 'Major',
      version: majorVersion,
      shortHint: 'Rebrands, new domain & SDK',
      formTitle: 'Major Rebrand & Core Architecture Fields',
      description:
        "Use a Major update for significant architectural shifts, full rebrands involving both a new App Name and App Icon, pointing the app to a completely new domain, or upgrading core SDK requirements. Despite these sweeping changes to the app's identity and foundation, the Package ID stays locked to preserve your app store listing, reviews, and existing user base during the transition.",
      defaultNotes: `Major v${majorVersion} release featuring refreshed identity, updated domain configuration, and core SDK upgrades.`,
    },
  };

  const [activeTab, setActiveTab] = useState<ModalTab>('upgrade');
  const [selectedTier, setSelectedTier] = useState<UpgradeTier>('patch');
  const [showAllTierDetails, setShowAllTierDetails] = useState<boolean>(false);

  // Version & Identity state
  const [versionName, setVersionName] = useState<string>(patchVersion);
  const [versionCode, setVersionCode] = useState<number>(currentVersionCode + 1);
  const [appName, setAppName] = useState<string>(project.appName);
  const [websiteUrl, setWebsiteUrl] = useState<string>(project.websiteUrl);
  const [iconUrl, setIconUrl] = useState<string>(project.iconUrl || '');
  const [rawUploadedIconSrc, setRawUploadedIconSrc] = useState<string>(project.iconUrl || '');
  const [cropModalSrc, setCropModalSrc] = useState<string | null>(null);
  const [iconError, setIconError] = useState<string | null>(null);

  // Splash Screen state (Minor & Major)
  const [splashBgColor, setSplashBgColor] = useState<string>(project.splashScreen?.bgColor || '#0F172A');
  const [splashMode, setSplashMode] = useState<SplashScreenConfig['mode']>(project.splashScreen?.mode || 'dark');
  const [splashTitleText, setSplashTitleText] = useState<string>(
    project.splashScreen?.titleText || project.appName
  );

  // Cache & Routing state (Patch & Major)
  const [cacheMode, setCacheMode] = useState<WebViewEngineConfig['cacheMode']>(
    project.webViewEngine?.cacheMode || 'default'
  );
  const [externalLinks, setExternalLinks] = useState<AndroidConfig['externalLinks']>(
    project.androidConfig?.externalLinks || 'browser'
  );

  // Feature & Navigation state (Minor & Major)
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(
    project.permissions?.notifications ?? true
  );
  const [swipeNavigation, setSwipeNavigation] = useState<boolean>(
    project.androidConfig?.swipeNavigation ?? true
  );
  const [pullToRefresh, setPullToRefresh] = useState<boolean>(
    project.androidConfig?.pullToRefresh ?? true
  );
  const [fullScreenMode, setFullScreenMode] = useState<AndroidConfig['fullScreenMode']>(
    project.androidConfig?.fullScreenMode || 'normal'
  );

  // Core SDK & Format state (Major)
  const [minSdk, setMinSdk] = useState<number>(project.androidConfig?.minSdk || 24);
  const [targetSdk, setTargetSdk] = useState<number>(project.androidConfig?.targetSdk || 35);
  const [packageFormat, setPackageFormat] = useState<AndroidConfig['format']>(
    project.androidConfig?.format || 'apk'
  );

  const [releaseNotes, setReleaseNotes] = useState<string>(tierInfo.patch.defaultNotes);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Ownership transfer state
  const [transferEmail, setTransferEmail] = useState<string>('');
  const [searchingUser, setSearchingUser] = useState<boolean>(false);
  const [lookupAttempted, setLookupAttempted] = useState<boolean>(false);
  const [foundRecipient, setFoundRecipient] = useState<FoundRecipient | null>(null);
  const [confirmTransferChecked, setConfirmTransferChecked] = useState<boolean>(false);
  const [transferring, setTransferring] = useState<boolean>(false);

  if (!isOpen) return null;

  const handleApplyPreset = (type: UpgradeTier) => {
    setSelectedTier(type);
    setVersionName(tierInfo[type].version);
    setReleaseNotes(tierInfo[type].defaultNotes);
    setError(null);
    setIconError(null);
  };

  const handleIconFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIconError(null);

    if (!file.type.startsWith('image/')) {
      setIconError('Please upload an image file (PNG, JPG, WebP, GIF, or SVG).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setIconError('Icon file size must be under 10MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const rawDataUrl = ev.target?.result as string;
      const img = new Image();
      img.onload = () => {
        setRawUploadedIconSrc(rawDataUrl);
        setCropModalSrc(rawDataUrl);
      };
      img.onerror = () => {
        setIconError('Could not decode image file. Please try another PNG, JPG, or WebP.');
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const normalizeWebsiteUrl = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return project.websiteUrl;
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  };

  const buildUpdatedPayload = (): Partial<AppProject> | null => {
    if (!versionName.trim()) {
      setError('Please specify a valid version name (e.g. 1.0.1)');
      return null;
    }
    const nextCode = Math.floor(Number(versionCode) || 0);
    if (nextCode <= currentVersionCode) {
      setError(
        `Version Code must be greater than current Build #${currentVersionCode} (e.g. ${currentVersionCode + 1}) so Android installs this over your existing app as an update.`
      );
      return null;
    }

    if (selectedTier === 'major' && targetSdk < minSdk) {
      setError('Target SDK must be greater than or equal to Min SDK.');
      return null;
    }

    const basePayload: Partial<AppProject> = {
      ...project,
      status: 'ready',
      reviewStatus: 'approved',
    };

    if (selectedTier === 'patch') {
      // Patch: maintenance fixes, website URL adjustments & cache rules only; keeps identity/branding untouched
      return {
        ...basePayload,
        websiteUrl: normalizeWebsiteUrl(websiteUrl),
        webViewEngine: {
          ...project.webViewEngine,
          cacheMode,
        },
        androidConfig: {
          ...project.androidConfig,
          packageName: project.androidConfig?.packageName || 'com.web2app.app',
          versionName: versionName.trim(),
          versionCode: nextCode,
        },
        iosConfig: {
          ...project.iosConfig,
          bundleId: project.iosConfig?.bundleId || project.androidConfig?.packageName || 'com.web2app.app',
          version: versionName.trim(),
          buildNumber: nextCode,
        },
      };
    }

    if (selectedTier === 'minor') {
      // Minor: visual refreshes (App Icon, minor App Name tweaks, splash screen, push notifications, native navigation)
      const cleanAppName = appName.trim() || project.appName;
      return {
        ...basePayload,
        appName: cleanAppName,
        iconUrl: iconUrl || '',
        splashScreen: {
          ...project.splashScreen,
          bgColor: splashBgColor,
          mode: splashMode,
          titleText: splashTitleText.trim() || cleanAppName,
        },
        permissions: {
          ...project.permissions,
          notifications: notificationsEnabled,
        },
        androidConfig: {
          ...project.androidConfig,
          packageName: project.androidConfig?.packageName || 'com.web2app.app',
          versionName: versionName.trim(),
          versionCode: nextCode,
          swipeNavigation,
          pullToRefresh,
          fullScreenMode,
        },
        iosConfig: {
          ...project.iosConfig,
          bundleId: project.iosConfig?.bundleId || project.androidConfig?.packageName || 'com.web2app.app',
          appName: cleanAppName,
          version: versionName.trim(),
          buildNumber: nextCode,
        },
      };
    }

    // Major: full rebrand (new App Name & Icon), new domain, core SDK requirements
    const cleanAppName = appName.trim() || project.appName;
    return {
      ...basePayload,
      appName: cleanAppName,
      websiteUrl: normalizeWebsiteUrl(websiteUrl),
      iconUrl: iconUrl || '',
      splashScreen: {
        ...project.splashScreen,
        bgColor: splashBgColor,
        mode: splashMode,
        titleText: splashTitleText.trim() || cleanAppName,
      },
      permissions: {
        ...project.permissions,
        notifications: notificationsEnabled,
      },
      webViewEngine: {
        ...project.webViewEngine,
        cacheMode,
      },
      androidConfig: {
        ...project.androidConfig,
        packageName: project.androidConfig?.packageName || 'com.web2app.app',
        versionName: versionName.trim(),
        versionCode: nextCode,
        minSdk,
        targetSdk,
        format: packageFormat,
        externalLinks,
        swipeNavigation,
        pullToRefresh,
        fullScreenMode,
      },
      iosConfig: {
        ...project.iosConfig,
        bundleId: project.iosConfig?.bundleId || project.androidConfig?.packageName || 'com.web2app.app',
        appName: cleanAppName,
        version: versionName.trim(),
        buildNumber: nextCode,
        externalLinks,
      },
    };
  };

  const handleSaveOnly = async () => {
    const updatedData = buildUpdatedPayload();
    if (!updatedData) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.updateProject(project.id, updatedData);
      onUpdated(res);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to update version');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndDownloadApk = async () => {
    const updatedData = buildUpdatedPayload();
    if (!updatedData) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.updateProject(project.id, updatedData);
      onUpdated(res);
      await downloadProjectPackage(res, 'apk');
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to save and download updated APK');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndBuild = async () => {
    const updatedData = buildUpdatedPayload();
    if (!updatedData) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.updateProject(project.id, updatedData);
      onUpdated(res);
      onClose();
      if (onBuildAndSave) {
        onBuildAndSave(res.id, res.targetPlatform);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to update version and initiate build');
    } finally {
      setSaving(false);
    }
  };

  const handleFindRecipient = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanEmail = transferEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid user email address to search.');
      setFoundRecipient(null);
      return;
    }

    setSearchingUser(true);
    setLookupAttempted(true);
    setError(null);
    setFoundRecipient(null);
    setConfirmTransferChecked(false);

    try {
      const matched = await api.findUserByEmail(cleanEmail);
      if (!matched) {
        setError('No active registered account found with that email address.');
        return;
      }
      const isSelfMatch =
        Boolean(matched.isSelf) ||
        (Boolean(currentUserEmail) && matched.email.toLowerCase() === currentUserEmail!.trim().toLowerCase());
      if (isSelfMatch) {
        setError('This app already belongs to your account. Enter a different user email to transfer ownership.');
        return;
      }
      setFoundRecipient(matched);
    } catch (err: any) {
      setError(err.message || 'Unable to look up user by email.');
    } finally {
      setSearchingUser(false);
    }
  };

  const handleConfirmTransfer = async () => {
    if (!foundRecipient || !confirmTransferChecked) return;
    setTransferring(true);
    setError(null);
    try {
      const res = await api.transferProjectOwnership(project.id, foundRecipient.email);
      if (onTransferred) {
        onTransferred(res.project.id, res.newOwner);
      }
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to transfer app ownership.');
    } finally {
      setTransferring(false);
    }
  };

  const activeTierData = tierInfo[selectedTier];

  return (
    <div
      id="update-version-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving && !transferring) onClose();
      }}
    >
      <div className="relative w-full max-w-xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto">
        {/* Header */}
        <div className="p-5 pb-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-850/60 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                {activeTab === 'upgrade' ? (
                  <RefreshCw className="w-5 h-5" />
                ) : (
                  <ArrowRightLeft className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {activeTab === 'upgrade' ? 'Update for New Version' : 'Transfer App Ownership'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {project.appName} (Current: v{currentVersionName} · Build #{currentVersionCode})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving || transferring}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mode Tabs: Version Upgrade vs Transfer Ownership */}
          <div className="mt-3.5 grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => {
                setActiveTab('upgrade');
                setError(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'upgrade'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Version Upgrade</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('transfer');
                setError(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'transfer'
                  ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Transfer Ownership</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {activeTab === 'upgrade' ? (
            <>
              {/* Version Increment Presets */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Bump Version Option
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowAllTierDetails((v) => !v)}
                    className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>{showAllTierDetails ? 'Hide comparison' : 'Compare all 3 options'}</span>
                    {showAllTierDetails ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    id="tier-preset-patch"
                    onClick={() => handleApplyPreset('patch')}
                    className={`px-3 py-2.5 rounded-xl text-left border transition-all cursor-pointer ${
                      selectedTier === 'patch'
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-500/30'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Tag className="w-3.5 h-3.5 shrink-0" />
                      <span>Patch ({patchVersion})</span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {tierInfo.patch.shortHint}
                    </p>
                  </button>

                  <button
                    type="button"
                    id="tier-preset-minor"
                    onClick={() => handleApplyPreset('minor')}
                    className={`px-3 py-2.5 rounded-xl text-left border transition-all cursor-pointer ${
                      selectedTier === 'minor'
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-500/30'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>Minor ({minorVersion})</span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {tierInfo.minor.shortHint}
                    </p>
                  </button>

                  <button
                    type="button"
                    id="tier-preset-major"
                    onClick={() => handleApplyPreset('major')}
                    className={`px-3 py-2.5 rounded-xl text-left border transition-all cursor-pointer ${
                      selectedTier === 'major'
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-500/30'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Major ({majorVersion})</span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {tierInfo.major.shortHint}
                    </p>
                  </button>
                </div>

                {/* Selected Upgrade Tier Guidance */}
                {showAllTierDetails ? (
                  <div className="mt-2.5 space-y-2">
                    {(['patch', 'minor', 'major'] as UpgradeTier[]).map((tier) => {
                      const info = tierInfo[tier];
                      const isSelected = selectedTier === tier;
                      return (
                        <div
                          key={tier}
                          onClick={() => handleApplyPreset(tier)}
                          className={`p-3 rounded-xl border text-[11px] leading-relaxed cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-300 dark:border-indigo-700 text-slate-700 dark:text-slate-200'
                              : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {info.label} ({info.version})
                            </span>
                            {isSelected && (
                              <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                                Selected
                              </span>
                            )}
                          </div>
                          <p>{info.description}</p>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-2.5 p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/50 text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
                    <div className="font-bold text-indigo-950 dark:text-indigo-200 mb-1">
                      {activeTierData.label} ({activeTierData.version})
                    </div>
                    <p>{activeTierData.description}</p>
                  </div>
                )}
              </div>

              {/* Android In-Place Update Compatibility Notice */}
              <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  Package ID <span className="font-mono font-semibold">{lockedPackageId}</span> and your signing key stay
                  locked so v{versionName || activeTierData.version} installs directly over v{currentVersionName} as a
                  seamless in-place update.
                </div>
              </div>

              {/* Version Inputs (Common to all tiers) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    New Version Name
                  </label>
                  <input
                    type="text"
                    value={versionName}
                    onChange={(e) => setVersionName(e.target.value)}
                    placeholder="1.0.1"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Shown to users in app stores</p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Version Code / Build #
                  </label>
                  <input
                    type="number"
                    min={currentVersionCode + 1}
                    value={versionCode}
                    onChange={(e) => setVersionCode(parseInt(e.target.value, 10) || currentVersionCode + 1)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Must exceed #{currentVersionCode} to update</p>
                </div>
              </div>

              {/* Dynamic Tier-Specific Upgrade Fields */}
              <div className="space-y-3.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    {activeTierData.formTitle}
                  </span>
                </div>

                {/* PATCH FORM: Website URL adjustment + Cache Rules */}
                {selectedTier === 'patch' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Website URL (Minor Link / Endpoint Adjustment)
                      </label>
                      <div className="relative">
                        <Globe className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                        <input
                          type="text"
                          inputMode="url"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          value={websiteUrl}
                          onChange={(e) => setWebsiteUrl(e.target.value)}
                          placeholder="www.example.com or https://example.com"
                          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        WebView Cache Rules
                      </label>
                      <select
                        value={cacheMode}
                        onChange={(e) => setCacheMode(e.target.value as WebViewEngineConfig['cacheMode'])}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="default">Default (Smart HTTP Cache &amp; Fresh Content)</option>
                        <option value="cache_first">Cache-First (Faster Loads &amp; Offline Resilience)</option>
                        <option value="no_cache">No Cache (Always Fetch Latest Live Assets)</option>
                      </select>
                      <p className="text-[10px] text-slate-400 mt-1">
                        App Name, Icon, Splash Screen, and SDK settings remain unchanged in Patch updates.
                      </p>
                    </div>
                  </>
                )}

                {/* MINOR FORM: App Icon, Minor App Name Tweak, Splash Screen, Push Notifications, Native Navigation */}
                {selectedTier === 'minor' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        App Name (Minor Branding Tweak)
                      </label>
                      <div className="relative">
                        <Smartphone className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={appName}
                          onChange={(e) => setAppName(e.target.value)}
                          placeholder="Your App Name"
                          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    {/* Updated App Icon Uploader */}
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          Updated App Icon (Embedded in APK &amp; QR Download)
                        </label>
                        {iconUrl !== (project.iconUrl || '') && (
                          <button
                            type="button"
                            onClick={() => {
                              setIconUrl(project.iconUrl || '');
                              setIconError(null);
                            }}
                            className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Revert</span>
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        {iconUrl ? (
                          <img
                            src={iconUrl}
                            alt={appName}
                            className="w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-700 object-cover bg-white shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                            {(appName || 'A').charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-slate-800 cursor-pointer">
                              <Upload className="w-3.5 h-3.5" />
                              <span>{iconUrl ? 'Change App Icon' : 'Upload App Icon'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleIconFileChange}
                                className="hidden"
                              />
                            </label>
                            {iconUrl && (
                              <button
                                type="button"
                                onClick={() => setCropModalSrc(rawUploadedIconSrc || iconUrl)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 cursor-pointer"
                              >
                                <Crop className="w-3.5 h-3.5" />
                                <span>Edit / Crop</span>
                              </button>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400">
                            Any image size up to 10MB — crop, zoom &amp; rotate into 512px PNG for .APK, .AAB &amp; iOS QR downloads
                          </p>
                        </div>
                      </div>
                      {iconError && <p className="text-[11px] text-rose-500">{iconError}</p>}
                    </div>

                    {/* Splash Screen Changes */}
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        <Palette className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Splash Screen Refresh</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Background Color
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={splashBgColor}
                              onChange={(e) => setSplashBgColor(e.target.value)}
                              className="w-8 h-8 rounded-lg border border-slate-300 dark:border-slate-600 cursor-pointer p-0.5 bg-white"
                            />
                            <input
                              type="text"
                              value={splashBgColor}
                              onChange={(e) => setSplashBgColor(e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Theme Mode
                          </label>
                          <select
                            value={splashMode}
                            onChange={(e) => setSplashMode(e.target.value as SplashScreenConfig['mode'])}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          >
                            <option value="dark">Dark</option>
                            <option value="light">Light</option>
                            <option value="system">System</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Splash Title
                          </label>
                          <input
                            type="text"
                            value={splashTitleText}
                            onChange={(e) => setSplashTitleText(e.target.value)}
                            placeholder={appName}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Push Notifications & Native Navigation Bars */}
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        <Bell className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Features &amp; Native Navigation</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={notificationsEnabled}
                            onChange={(e) => setNotificationsEnabled(e.target.checked)}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>Push Notifications</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={swipeNavigation}
                            onChange={(e) => setSwipeNavigation(e.target.checked)}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>Swipe Back / Forward</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pullToRefresh}
                            onChange={(e) => setPullToRefresh(e.target.checked)}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>Pull-to-Refresh</span>
                        </label>
                        <div>
                          <select
                            value={fullScreenMode}
                            onChange={(e) => setFullScreenMode(e.target.value as AndroidConfig['fullScreenMode'])}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          >
                            <option value="normal">Standard Native Bars</option>
                            <option value="edge_to_edge">Edge-to-Edge Navigation Bar</option>
                            <option value="immersive">Immersive Fullscreen</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {/* MAJOR FORM: Full Rebrand (App Name + Icon + Splash), New Domain, Core SDK & Architecture */}
                {selectedTier === 'major' && (
                  <>
                    {/* Full Rebrand Identity */}
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        <Layers className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Full Rebrand (New App Name, Icon &amp; Splash)</span>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          New App Name
                        </label>
                        <div className="relative">
                          <Smartphone className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                          <input
                            type="text"
                            value={appName}
                            onChange={(e) => setAppName(e.target.value)}
                            placeholder="New Brand App Name"
                            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        {iconUrl ? (
                          <img
                            src={iconUrl}
                            alt={appName}
                            className="w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-700 object-cover bg-white shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                            {(appName || 'A').charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-slate-800 cursor-pointer">
                              <Upload className="w-3.5 h-3.5" />
                              <span>{iconUrl ? 'Upload New Brand Icon' : 'Upload App Icon'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleIconFileChange}
                                className="hidden"
                              />
                            </label>
                            {iconUrl && (
                              <button
                                type="button"
                                onClick={() => setCropModalSrc(rawUploadedIconSrc || iconUrl)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 cursor-pointer"
                              >
                                <Crop className="w-3.5 h-3.5" />
                                <span>Edit / Crop</span>
                              </button>
                            )}
                            {iconUrl !== (project.iconUrl || '') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setIconUrl(project.iconUrl || '');
                                  setRawUploadedIconSrc(project.iconUrl || '');
                                  setIconError(null);
                                }}
                                className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Revert</span>
                              </button>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400">
                            Any image size up to 10MB — embeds directly in .APK, .AAB, iOS &amp; QR scan downloads
                          </p>
                        </div>
                      </div>
                      {iconError && <p className="text-[11px] text-rose-500">{iconError}</p>}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Splash Color
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={splashBgColor}
                              onChange={(e) => setSplashBgColor(e.target.value)}
                              className="w-8 h-8 rounded-lg border border-slate-300 dark:border-slate-600 cursor-pointer p-0.5 bg-white"
                            />
                            <input
                              type="text"
                              value={splashBgColor}
                              onChange={(e) => setSplashBgColor(e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Splash Theme
                          </label>
                          <select
                            value={splashMode}
                            onChange={(e) => setSplashMode(e.target.value as SplashScreenConfig['mode'])}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          >
                            <option value="dark">Dark</option>
                            <option value="light">Light</option>
                            <option value="system">System</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Splash Title
                          </label>
                          <input
                            type="text"
                            value={splashTitleText}
                            onChange={(e) => setSplashTitleText(e.target.value)}
                            placeholder={appName}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                    </div>

                    {/* New Domain & Routing */}
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        <Globe className="w-3.5 h-3.5 text-indigo-500" />
                        <span>New Primary Domain &amp; Routing</span>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Target Domain / Website URL
                        </label>
                        <div className="relative">
                          <Globe className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                          <input
                            type="text"
                            inputMode="url"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            value={websiteUrl}
                            onChange={(e) => setWebsiteUrl(e.target.value)}
                            placeholder="www.newdomain.com"
                            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            External Link Handling
                          </label>
                          <select
                            value={externalLinks}
                            onChange={(e) => setExternalLinks(e.target.value as AndroidConfig['externalLinks'])}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          >
                            <option value="browser">System Browser</option>
                            <option value="in_app">Keep In-App WebView</option>
                            <option value="ask">Ask User</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Cache Policy
                          </label>
                          <select
                            value={cacheMode}
                            onChange={(e) => setCacheMode(e.target.value as WebViewEngineConfig['cacheMode'])}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          >
                            <option value="default">Default Smart Cache</option>
                            <option value="cache_first">Cache-First (Offline)</option>
                            <option value="no_cache">No Cache (Always Fresh)</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Core SDK & Packaging Requirements */}
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        <Cpu className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Core SDK &amp; Architecture Requirements</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Min SDK
                          </label>
                          <select
                            value={minSdk}
                            onChange={(e) => setMinSdk(Number(e.target.value))}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          >
                            <option value={24}>API 24 (Android 7)</option>
                            <option value={26}>API 26 (Android 8)</option>
                            <option value={28}>API 28 (Android 9)</option>
                            <option value={29}>API 29 (Android 10)</option>
                            <option value={30}>API 30 (Android 11)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Target SDK
                          </label>
                          <select
                            value={targetSdk}
                            onChange={(e) => setTargetSdk(Number(e.target.value))}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          >
                            <option value={34}>API 34 (Android 14)</option>
                            <option value={35}>API 35 (Android 15)</option>
                            <option value={36}>API 36 (Android 16)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Output Format
                          </label>
                          <select
                            value={packageFormat}
                            onChange={(e) => setPackageFormat(e.target.value as AndroidConfig['format'])}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          >
                            <option value="apk">APK (Direct)</option>
                            <option value="aab">AAB (Play Store)</option>
                            <option value="both">Both APK &amp; AAB</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {/* Release Notes (Common to all tiers) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Release Notes / What's New
                  </label>
                  <textarea
                    rows={2}
                    value={releaseNotes}
                    onChange={(e) => setReleaseNotes(e.target.value)}
                    placeholder="What changed in this update?"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                  />
                </div>
              </div>
            </>
          ) : (
            /* Transfer Ownership Tab */
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                <ArrowRightLeft className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold">Move this app to another registered user</p>
                  <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-300">
                    The Package ID (<span className="font-mono font-semibold">{lockedPackageId}</span>) and existing
                    build history remain intact so the new owner can publish seamless future upgrades without
                    disrupting installed users.
                  </p>
                </div>
              </div>

              <form onSubmit={handleFindRecipient} className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Find New Owner by Email Address
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="email"
                      value={transferEmail}
                      onChange={(e) => {
                        setTransferEmail(e.target.value);
                        if (foundRecipient && e.target.value.trim().toLowerCase() !== foundRecipient.email.toLowerCase()) {
                          setFoundRecipient(null);
                          setConfirmTransferChecked(false);
                        }
                        if (lookupAttempted) setLookupAttempted(false);
                      }}
                      placeholder="recipient@example.com"
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searchingUser || !transferEmail.trim()}
                    className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    {searchingUser ? (
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    <span>Find User</span>
                  </button>
                </div>
                <p className="text-[10px] text-slate-400">
                  Enter the email address of an existing Web2App Studio user account.
                </p>
              </form>

              {foundRecipient && (
                <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {foundRecipient.avatarUrl ? (
                        <img
                          src={foundRecipient.avatarUrl}
                          alt={foundRecipient.name}
                          className="w-10 h-10 rounded-full border border-emerald-200 dark:border-emerald-800 object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-emerald-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                          {(foundRecipient.name || foundRecipient.email).charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {foundRecipient.name}
                          </span>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                          {foundRecipient.email}
                        </p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold shrink-0">
                      Verified Account
                    </span>
                  </div>

                  <label className="flex items-start gap-2 pt-2 border-t border-emerald-200/70 dark:border-emerald-800/40 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={confirmTransferChecked}
                      onChange={(e) => setConfirmTransferChecked(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>
                      I confirm transferring <strong className="font-semibold">{project.appName}</strong> to{' '}
                      <strong className="font-semibold">{foundRecipient.email}</strong>. This app will move to their
                      dashboard immediately.
                    </span>
                  </label>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Actions */}
        <div className="p-4 bg-slate-50 dark:bg-slate-850 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={saving || transferring}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
          >
            Cancel
          </button>

          {activeTab === 'upgrade' ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveOnly}
                disabled={saving}
                className="px-3 py-2 rounded-xl border border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Only</span>
              </button>

              <button
                type="button"
                onClick={handleSaveAndDownloadApk}
                disabled={saving}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save &amp; Download .APK</span>
              </button>

              <button
                type="button"
                onClick={handleSaveAndBuild}
                disabled={saving}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-indigo-600/20 transition-all cursor-pointer"
              >
                {saving ? (
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                <span>Save &amp; Build</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleConfirmTransfer}
              disabled={!foundRecipient || !confirmTransferChecked || transferring}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-amber-600/20 transition-all cursor-pointer"
            >
              {transferring ? (
                <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <ArrowRightLeft className="w-3.5 h-3.5" />
              )}
              <span>Transfer Ownership</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Icon Crop / Zoom / Rotate Modal */}
      <IconCropModal
        isOpen={Boolean(cropModalSrc)}
        imageSrc={cropModalSrc || ''}
        splashBgColor={splashBgColor}
        onCancel={() => setCropModalSrc(null)}
        onApply={(croppedPngDataUrl) => {
          setIconUrl(croppedPngDataUrl);
          setCropModalSrc(null);
        }}
      />
    </div>
  );
};
