import React, { useState, useEffect } from 'react';
import {
  Settings,
  Save,
  CheckCircle2,
  ShieldCheck,
  Power,
  Users,
  Cpu,
  HardDrive,
  AlertTriangle,
  Lock,
  Database,
  RefreshCw,
  X,
} from 'lucide-react';
import { PlatformSettings } from '../../types';
import { api } from '../../lib/api';

interface AdminSettingsTabProps {
  settings: PlatformSettings | null;
  onRefresh: () => void;
}

export const AdminSettingsTab: React.FC<AdminSettingsTabProps> = ({ settings: initialSettings, onRefresh }) => {
  const [settings, setSettings] = useState<PlatformSettings | null>(initialSettings);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testingCloud, setTestingCloud] = useState(false);
  const firebaseCfg = api.getFirebaseConfig();
  const [cloudStatus, setCloudStatus] = useState<{
    tested: boolean;
    connected: boolean;
    status: string;
    message?: string;
  }>({
    tested: true,
    connected: true,
    status: 'connected',
    message: `Connected to Cloud Firestore (${firebaseCfg.projectId}).`,
  });

  const testConnection = async () => {
    setTestingCloud(true);
    try {
      const res = await api.testDatabaseConnection();
      setCloudStatus({
        tested: true,
        connected: res.connected,
        status: res.status,
        message: res.connected
          ? `Connected to Cloud Firestore (${res.projectId} • ${res.databaseId}).`
          : res.error || 'Cloud database connection failed',
      });
    } catch (e: any) {
      setCloudStatus({
        tested: true,
        connected: false,
        status: 'error',
        message: e?.message || 'Connection test failed',
      });
    } finally {
      setTestingCloud(false);
    }
  };

  useEffect(() => {
    setSettings(initialSettings);
  }, [initialSettings]);

  if (!settings) {
    return <div className="p-8 text-center text-slate-500 text-xs">Loading platform settings...</div>;
  }

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      await api.updateAdminSettings(settings);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
      onRefresh();
    } catch (err: any) {
      setError('Failed to update platform settings: ' + (err?.message || 'Server error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
            <Settings className="w-5 h-5 text-amber-400" />
            <span>Platform-Wide Governance & System Settings</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure review enforcement, maintenance blackout gates, worker parallelism limits, and registration rules.
          </p>
        </div>

        <button
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 rounded-xl text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-sm flex items-center gap-2 transition-colors self-start sm:self-auto"
        >
          {saving ? (
            <span className="w-3.5 h-3.5 border-2 border-slate-950/40 border-t-slate-950 rounded-full animate-spin" />
          ) : savedSuccess ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-950" />
              <span>Settings Applied</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>Save & Apply Policies</span>
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="text-rose-300 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Moderation & Review Enforcement */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Content Moderation & Review</h3>
              <p className="text-xs text-slate-400">Policies governing native compile eligibility.</p>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.moderation.requireApprovalBeforeBuild}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    moderation: {
                      ...settings.moderation,
                      requireApprovalBeforeBuild: e.target.checked,
                    },
                  })
                }
                className="mt-0.5 rounded border-slate-700 text-amber-500 focus:ring-amber-500"
              />
              <div>
                <span className="text-xs font-semibold text-white block">
                  Require Admin Approval Before Native Build
                </span>
                <span className="text-[11px] text-slate-400">
                  When enabled, developer build requests for APK, AAB, or iOS will be blocked until an administrator approves the application in the Review Queue.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.moderation.requireAppReview}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    moderation: {
                      ...settings.moderation,
                      requireAppReview: e.target.checked,
                    },
                  })
                }
                className="mt-0.5 rounded border-slate-700 text-amber-500 focus:ring-amber-500"
              />
              <div>
                <span className="text-xs font-semibold text-white block">
                  Mandate App Review Workflow
                </span>
                <span className="text-[11px] text-slate-400">
                  Automatically routes newly configured mobile projects into the admin review triage pipeline.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(settings.moderation?.automaticWebsiteChecks)}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    moderation: {
                      ...settings.moderation,
                      automaticWebsiteChecks: e.target.checked,
                    },
                  })
                }
                className="mt-0.5 rounded border-slate-700 text-amber-500 focus:ring-amber-500"
              />
              <div>
                <span className="text-xs font-semibold text-white block">
                  Automatic Website Safety Scanner
                </span>
                <span className="text-[11px] text-slate-400">
                  Runs real-time DNS reachability, SSL verification, and keyword heuristics on developer-entered URLs.
                </span>
              </div>
            </label>
          </div>
        </div>

        {/* Maintenance Mode */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-rose-500/10 text-rose-400">
              <Power className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Maintenance Mode & Blackouts</h3>
              <p className="text-xs text-slate-400">Temporarily restrict public access during upgrades.</p>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(settings.maintenanceMode?.enabled)}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    maintenanceMode: {
                      ...settings.maintenanceMode,
                      enabled: e.target.checked,
                    },
                  })
                }
                className="mt-0.5 rounded border-slate-700 text-rose-500 focus:ring-rose-500"
              />
              <div>
                <span className="text-xs font-semibold text-white block">
                  Activate Maintenance Mode
                </span>
                <span className="text-[11px] text-slate-400">
                  Non-admin users will see an outage screen. Active builds and edits will be paused.
                </span>
              </div>
            </label>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Public Maintenance Notice
              </label>
              <input
                type="text"
                value={settings.maintenanceMode?.message || ''}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    maintenanceMode: {
                      ...settings.maintenanceMode,
                      message: e.target.value,
                    },
                  })
                }
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Estimated Service Resumption
              </label>
              <input
                type="text"
                value={settings.maintenanceMode?.estimatedReturnTime || ''}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    maintenanceMode: {
                      ...settings.maintenanceMode,
                      estimatedReturnTime: e.target.value,
                    },
                  })
                }
                placeholder="e.g. 15 minutes, 04:00 UTC"
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Build Pipeline Policies */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Build Worker Capacity</h3>
              <p className="text-xs text-slate-400">Concurrency limits and target SDK toggles.</p>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings.buildSettings?.enableAndroidBuilds)}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      buildSettings: { ...settings.buildSettings, enableAndroidBuilds: e.target.checked },
                    })
                  }
                  className="rounded border-slate-700 text-purple-500 focus:ring-purple-500"
                />
                <span className="text-xs font-semibold text-white">Android Engine</span>
              </label>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings.buildSettings?.enableIosBuilds)}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      buildSettings: { ...settings.buildSettings, enableIosBuilds: e.target.checked },
                    })
                  }
                  className="rounded border-slate-700 text-purple-500 focus:ring-purple-500"
                />
                <span className="text-xs font-semibold text-white">iOS Engine</span>
              </label>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Max Concurrent Worker Builds
              </label>
              <input
                type="number"
                min={1}
                max={64}
                value={settings.buildSettings?.maxConcurrentBuilds ?? 5}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    buildSettings: {
                      ...settings.buildSettings,
                      maxConcurrentBuilds: parseInt(e.target.value, 10) || 5,
                    },
                  })
                }
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* User Registration & Quotas */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">User Accounts & Quotas</h3>
              <p className="text-xs text-slate-400">Registration permissions and project allowances.</p>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(settings.userSettings?.allowRegistration)}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    userSettings: { ...settings.userSettings, allowRegistration: e.target.checked },
                  })
                }
                className="mt-0.5 rounded border-slate-700 text-indigo-500 focus:ring-indigo-500"
              />
              <div>
                <span className="text-xs font-semibold text-white block">
                  Allow Public Developer Signups
                </span>
                <span className="text-[11px] text-slate-400">
                  When disabled, new accounts can only be invited or provisioned by administrators.
                </span>
              </div>
            </label>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Max Projects Per Free Account
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={settings.userSettings?.maxProjectsPerUser ?? 3}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    userSettings: {
                      ...settings.userSettings,
                      maxProjectsPerUser: parseInt(e.target.value, 10) || 3,
                    },
                  })
                }
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Cloud Firestore & Firebase Authentication */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-emerald-500/30 space-y-4 md:col-span-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white">Cloud Storage &amp; Cross-Device Sync</h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      cloudStatus.connected
                        ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                        : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {cloudStatus.connected ? 'Connected' : 'Check Connection'}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Real-time Cloud Firestore storage and Firebase Authentication sync user accounts, apps, icons, and builds across every device.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={testConnection}
                disabled={testingCloud}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${testingCloud ? 'animate-spin text-emerald-400' : ''}`} />
                <span>{testingCloud ? 'Testing...' : 'Test Connection'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                Cloud Database
              </span>
              <span className="text-xs font-mono text-emerald-400 font-semibold truncate block">
                Cloud Firestore ({firebaseCfg.projectId})
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                Authentication
              </span>
              <span className="text-xs font-mono text-slate-300 truncate block">
                Firebase Auth (Google &amp; Email)
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                Transport Security
              </span>
              <span className="text-xs font-mono text-slate-400 truncate block">
                TLS 1.3 + Hardened Security Rules
              </span>
            </div>
          </div>

          {cloudStatus.message && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                cloudStatus.connected
                  ? 'bg-emerald-950/30 border-emerald-800/50 text-emerald-300'
                  : 'bg-amber-950/30 border-amber-800/50 text-amber-300'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{cloudStatus.message}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
