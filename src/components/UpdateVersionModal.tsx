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
} from 'lucide-react';
import { AppProject, Platform } from '../types';
import { api } from '../lib/api';
import { downloadProjectPackage } from '../lib/packageDownloader';

interface UpdateVersionModalProps {
  isOpen: boolean;
  project: AppProject;
  onClose: () => void;
  onUpdated: (updatedProject: AppProject) => void;
  onBuildAndSave?: (projectId: string, platform: Platform) => void;
}

export const UpdateVersionModal: React.FC<UpdateVersionModalProps> = ({
  isOpen,
  project,
  onClose,
  onUpdated,
  onBuildAndSave,
}) => {
  const currentVersionName = project.androidConfig?.versionName || project.iosConfig?.version || '1.0.0';
  const currentVersionCode = project.androidConfig?.versionCode || project.iosConfig?.buildNumber || 1;

  // Compute bumped version suggestion (1.0.0 -> 1.0.1)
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

  const [versionName, setVersionName] = useState<string>(computeNextPatch(currentVersionName));
  const [versionCode, setVersionCode] = useState<number>(currentVersionCode + 1);
  const [appName, setAppName] = useState<string>(project.appName);
  const [websiteUrl, setWebsiteUrl] = useState<string>(project.websiteUrl);
  const [releaseNotes, setReleaseNotes] = useState<string>(
    `Version ${computeNextPatch(currentVersionName)} update with latest web features, performance improvements, and fixes.`
  );
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleApplyPreset = (type: 'patch' | 'minor' | 'major') => {
    let nextV = currentVersionName;
    if (type === 'patch') nextV = computeNextPatch(currentVersionName);
    if (type === 'minor') nextV = computeNextMinor(currentVersionName);
    if (type === 'major') nextV = computeNextMajor(currentVersionName);
    setVersionName(nextV);
    setReleaseNotes(`Version ${nextV} release with updated features and optimizations.`);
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
    return {
      ...project,
      appName: appName.trim() || project.appName,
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

  return (
    <div
      id="update-version-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto">
        {/* Header */}
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-850/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <RefreshCw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Update for New Version
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {project.appName} (Current: v{currentVersionName} · Build #{currentVersionCode})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Version Increment Presets */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Bump Version Option
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleApplyPreset('patch')}
                className={`px-3 py-2 rounded-xl text-xs font-medium border transition-all flex items-center justify-center gap-1.5 ${
                  versionName === computeNextPatch(currentVersionName)
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-bold'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                <span>Patch ({computeNextPatch(currentVersionName)})</span>
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset('minor')}
                className={`px-3 py-2 rounded-xl text-xs font-medium border transition-all flex items-center justify-center gap-1.5 ${
                  versionName === computeNextMinor(currentVersionName)
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-bold'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Minor ({computeNextMinor(currentVersionName)})</span>
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset('major')}
                className={`px-3 py-2 rounded-xl text-xs font-medium border transition-all flex items-center justify-center gap-1.5 ${
                  versionName === computeNextMajor(currentVersionName)
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-bold'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                <span>Major ({computeNextMajor(currentVersionName)})</span>
              </button>
            </div>
          </div>

          {/* Android In-Place Update Compatibility Notice */}
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              Installs directly as an app update over v{currentVersionName} using identical Package ID{' '}
              <span className="font-mono font-semibold">{project.androidConfig?.packageName}</span> and consistent signing key.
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

          {/* Website URL & App Name */}
          <div className="space-y-3 pt-1 border-t border-slate-100 dark:border-slate-800">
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
        </div>

        {/* Modal Actions */}
        <div className="p-4 bg-slate-50 dark:bg-slate-850 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
          >
            Cancel
          </button>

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
        </div>
      </div>
    </div>
  );
};
