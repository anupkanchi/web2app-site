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
} from 'lucide-react';
import { AppProject, Platform } from '../types';
import { api } from '../lib/api';
import { downloadProjectPackage } from '../lib/packageDownloader';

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
      description: string;
      defaultNotes: string;
    }
  > = {
    patch: {
      label: 'Patch',
      version: patchVersion,
      shortHint: 'Fixes, URL & cache tweaks',
      description:
        'Use a Patch update for small maintenance fixes, broken link repairs, minor website URL adjustments, cache rules, and under-the-hood performance improvements that keep existing functionality intact. Because the Package ID stays locked alongside your existing signing key, this release installs cleanly over the current version without disrupting user sessions or data.',
      defaultNotes: `Patch v${patchVersion} release with maintenance fixes, URL/cache tuning, and performance improvements.`,
    },
    minor: {
      label: 'Minor',
      version: minorVersion,
      shortHint: 'Features, icon & name tweaks',
      description:
        'Use a Minor update when adding backward-compatible features or visual refreshes such as an updated App Icon, minor App Name tweaks, splash screen changes, push notifications, or native navigation bars. Even with refreshed branding and new capabilities, the Package ID stays locked so existing users receive a seamless in-place upgrade rather than installing a separate app.',
      defaultNotes: `Minor v${minorVersion} update introducing refreshed branding and backward-compatible enhancements.`,
    },
    major: {
      label: 'Major',
      version: majorVersion,
      shortHint: 'Rebrands, new domain & SDK',
      description:
        "Use a Major update for significant architectural shifts, full rebrands involving both a new App Name and App Icon, pointing the app to a completely new domain, or upgrading core SDK requirements. Despite these sweeping changes to the app's identity and foundation, the Package ID stays locked to preserve your app store listing, reviews, and existing user base during the transition.",
      defaultNotes: `Major v${majorVersion} release featuring refreshed identity, updated domain configuration, and core upgrades.`,
    },
  };

  const [activeTab, setActiveTab] = useState<ModalTab>('upgrade');
  const [selectedTier, setSelectedTier] = useState<UpgradeTier>('patch');
  const [showAllTierDetails, setShowAllTierDetails] = useState<boolean>(false);

  const [versionName, setVersionName] = useState<string>(patchVersion);
  const [versionCode, setVersionCode] = useState<number>(currentVersionCode + 1);
  const [appName, setAppName] = useState<string>(project.appName);
  const [websiteUrl, setWebsiteUrl] = useState<string>(project.websiteUrl);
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
    const cleanAppName = appName.trim() || project.appName;
    return {
      ...project,
      appName: cleanAppName,
      websiteUrl: normalizeWebsiteUrl(websiteUrl),
      androidConfig: {
        ...project.androidConfig,
        packageName: project.androidConfig?.packageName || 'com.web2app.app',
        versionName: versionName.trim(),
        versionCode: nextCode,
      },
      iosConfig: {
        ...project.iosConfig,
        bundleId: project.iosConfig?.bundleId || project.androidConfig?.packageName || 'com.web2app.app',
        appName: cleanAppName,
        version: versionName.trim(),
        buildNumber: nextCode,
      },
      status: 'ready',
      reviewStatus: 'approved',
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

                {/* Selected Upgrade Tier Guidance (or full 3-tier comparison) */}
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

              {/* Version Inputs */}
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

              {/* App Name, Website URL & Release Notes */}
              <div className="space-y-3 pt-1 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    App Name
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

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Website URL (Endpoint for new version)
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
    </div>
  );
};
