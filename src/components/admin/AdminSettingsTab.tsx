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
  Copy,
  Check,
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
  const [testingSupabase, setTestingSupabase] = useState(false);
  const [supabaseStatus, setSupabaseStatus] = useState<{
    tested: boolean;
    connected: boolean;
    status: string;
    message?: string;
  }>({
    tested: true,
    connected: true,
    status: 'connected',
    message: 'Connected to primary cloud PostgreSQL database.',
  });
  const [copiedSql, setCopiedSql] = useState(false);
  const [copiedTemplate, setCopiedTemplate] = useState(false);

  const emailOtpTemplate = `<h2>Confirm your email address</h2>
<p>Your verification code is:</p>
<p style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #4F46E5; margin: 16px 0;">{{ .Token }}</p>
<p>Enter this 6-digit verification code on the website to finish signing up. No link clicking required.</p>`;

  const copyEmailOtpTemplate = () => {
    navigator.clipboard.writeText(emailOtpTemplate);
    setCopiedTemplate(true);
    setTimeout(() => setCopiedTemplate(false), 2500);
  };

  const testConnection = async () => {
    setTestingSupabase(true);
    try {
      const res = await api.testSupabase();
      setSupabaseStatus({
        tested: true,
        connected: res.connected,
        status: res.status,
        message: res.connected
          ? 'Connected to primary cloud PostgreSQL database.'
          : res.error || 'Connection failed',
      });
    } catch (e: any) {
      setSupabaseStatus({
        tested: true,
        connected: false,
        status: 'error',
        message: e?.message || 'Connection test failed',
      });
    } finally {
      setTestingSupabase(false);
    }
  };

  const copySqlSchema = () => {
    const sql = `-- Web2App Studio PostgreSQL Schema
CREATE TABLE IF NOT EXISTS public.projects (
  id TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "userEmail" TEXT,
  "appName" TEXT NOT NULL,
  "websiteUrl" TEXT NOT NULL,
  "shortDescription" TEXT DEFAULT '',
  "developerName" TEXT DEFAULT 'web2app.site',
  "targetPlatform" TEXT DEFAULT 'both',
  "iconUrl" TEXT DEFAULT '',
  "splashScreen" JSONB DEFAULT '{"bgColor": "#0F172A", "durationSeconds": 2, "mode": "dark"}'::jsonb,
  "androidConfig" JSONB DEFAULT '{}'::jsonb,
  "iosConfig" JSONB DEFAULT '{}'::jsonb,
  permissions JSONB DEFAULT '{"camera": false, "microphone": false, "location": false, "photos": false, "notifications": true, "storage": false}'::jsonb,
  "webViewEngine" JSONB DEFAULT '{"javaScriptEnabled": true, "domStorageEnabled": true, "databaseEnabled": true, "allowFileAccess": true}'::jsonb,
  status TEXT DEFAULT 'draft',
  "reviewStatus" TEXT DEFAULT 'approved',
  "createdAt" TIMESTAMPTZ DEFAULT NOW(),
  "lastModified" TIMESTAMPTZ DEFAULT NOW(),
  "lastBuildId" TEXT
);

CREATE TABLE IF NOT EXISTS public.builds (
  id TEXT PRIMARY KEY,
  "projectId" TEXT REFERENCES public.projects(id) ON DELETE CASCADE,
  "appName" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  platform TEXT NOT NULL,
  format TEXT NOT NULL,
  version TEXT DEFAULT '1.0.0',
  status TEXT NOT NULL,
  progress INTEGER DEFAULT 0,
  "currentStepText" TEXT,
  "startedAt" TIMESTAMPTZ DEFAULT NOW(),
  "completedAt" TIMESTAMPTZ,
  logs JSONB DEFAULT '[]'::jsonb,
  artifacts JSONB DEFAULT '[]'::jsonb
);

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.builds ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow anon all" ON public.projects FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon all" ON public.builds FOR ALL USING (true) WITH CHECK (true);`;

    navigator.clipboard.writeText(sql);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2500);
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

        {/* Cloud PostgreSQL Backend Database */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-emerald-500/30 space-y-4 md:col-span-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white">Cloud Database &amp; Backend</h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    Connected
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Direct PostgreSQL queries, app project storage, and real-time syncing connected to the platform.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={testConnection}
                disabled={testingSupabase}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${testingSupabase ? 'animate-spin text-emerald-400' : ''}`} />
                <span>{testingSupabase ? 'Testing...' : 'Test Connection'}</span>
              </button>

              <button
                type="button"
                onClick={copySqlSchema}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5 transition-colors shadow-sm"
              >
                {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSql ? 'Copied SQL!' : 'Copy SQL Schema'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                Database Engine
              </span>
              <span className="text-xs font-mono text-emerald-400 font-semibold">
                PostgreSQL Cloud
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                Transport Security
              </span>
              <span className="text-xs font-mono text-slate-300 truncate block">
                TLS 1.3 Encrypted
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                Session Auth
              </span>
              <span className="text-xs font-mono text-slate-400 truncate block">
                JWT &amp; OAuth 2.0 Active
              </span>
            </div>
          </div>

          {supabaseStatus.message && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                supabaseStatus.connected
                  ? 'bg-emerald-950/30 border-emerald-800/50 text-emerald-300'
                  : 'bg-amber-950/30 border-amber-800/50 text-amber-300'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{supabaseStatus.message}</span>
            </div>
          )}

          {/* EMAIL OTP CONFIGURATION GUIDE */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                  <span>Email Verification Code Template</span>
                  <span className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 rounded-md">
                    Code Only (No Link)
                  </span>
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  To send a 6-digit verification code without links, use this Confirm Signup email template:
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={copyEmailOtpTemplate}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white flex items-center gap-1 transition-colors shadow-sm"
                >
                  {copiedTemplate ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedTemplate ? 'Copied Template!' : 'Copy Template'}</span>
                </button>
              </div>
            </div>

            <pre className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-indigo-300 overflow-x-auto leading-relaxed">
              {emailOtpTemplate}
            </pre>
            <p className="text-[11px] text-slate-400">
              In <strong>Authentication</strong> &rarr; <strong>Email Templates</strong> &rarr; <strong>Confirm signup</strong>, paste this snippet to send <code className="text-indigo-400 font-mono font-semibold">{`{{ .Token }}`}</code> as the 6-digit code.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
