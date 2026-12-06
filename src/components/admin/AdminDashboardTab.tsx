import React from 'react';
import {
  Users,
  Layers,
  Cpu,
  ShieldAlert,
  HardDrive,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ArrowUpRight,
  TrendingUp,
  FileText,
  Activity,
} from 'lucide-react';
import { AdminStats, AppProject, AuditLog, ReportItem } from '../../types';

interface AdminDashboardTabProps {
  stats: AdminStats | null;
  projects: AppProject[];
  reports: ReportItem[];
  auditLogs: AuditLog[];
  isSuperAdmin?: boolean;
  onNavigateTab: (tab: any) => void;
}

export const AdminDashboardTab: React.FC<AdminDashboardTabProps> = ({
  stats,
  projects,
  reports,
  auditLogs,
  isSuperAdmin = true,
  onNavigateTab,
}) => {
  const pendingApps = projects.filter((p) => p.reviewStatus === 'pending_review' || p.reviewStatus === 'changes_required');
  const openReports = reports.filter((r) => r.status === 'open' || r.status === 'action_required');

  return (
    <div className="space-y-6">
      {/* Top Banner / Welcome */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 border border-slate-800">
        <div>
          <h2 className="text-lg font-bold text-white tracking-tight">Platform Operations Console</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time monitoring of users, review queue, build clusters, and moderation enforcement.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onNavigateTab('review')}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-sm transition-colors flex items-center gap-1.5"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Review Queue ({pendingApps.length})</span>
          </button>
          {isSuperAdmin && (
            <button
              onClick={() => onNavigateTab('settings')}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 transition-colors"
            >
              Settings
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Metric Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Users Card */}
        <div
          onClick={() => onNavigateTab('users')}
          className="p-4 rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">Total Users</span>
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400 group-hover:scale-110 transition-transform">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white">{stats?.totalUsers ?? 0}</span>
            <span className="text-[11px] font-medium text-emerald-400 flex items-center gap-0.5">
              <TrendingUp className="w-3 h-3" /> +{stats?.newUsersToday ?? 0} today
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
            <span>{stats?.activeUsers ?? 0} Active</span>
            <span className="text-rose-400">{stats?.suspendedUsers ?? 0} Suspended</span>
          </div>
        </div>

        {/* Applications Card */}
        <div
          onClick={() => onNavigateTab('apps')}
          className="p-4 rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">Applications</span>
            <div className="p-2 rounded-xl bg-sky-500/10 text-sky-400 group-hover:scale-110 transition-transform">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white">{stats?.totalProjects ?? 0}</span>
            <span className="text-[11px] font-medium text-amber-400">
              {stats?.pendingReviewProjects ?? 0} in review
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
            <span className="text-emerald-400">{stats?.approvedProjects ?? 0} Approved</span>
            <span className="text-rose-400">{stats?.rejectedProjects ?? 0} Rejected</span>
          </div>
        </div>

        {/* Native Builds Card */}
        <div
          onClick={() => onNavigateTab('builds')}
          className="p-4 rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">Build Jobs</span>
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400 group-hover:scale-110 transition-transform">
              <Cpu className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white">{stats?.totalBuilds ?? 0}</span>
            <span className="text-[11px] font-medium text-purple-300">
              {stats?.successRate ?? 100}% success rate
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
            <span>{stats?.activeBuilds ?? 0} Building</span>
            <span className="text-emerald-400">{stats?.completedBuilds ?? 0} Completed</span>
          </div>
        </div>

        {/* Reports & Safety Card */}
        <div
          onClick={() => onNavigateTab('reports')}
          className="p-4 rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">Reports & Flags</span>
            <div className="p-2 rounded-xl bg-rose-500/10 text-rose-400 group-hover:scale-110 transition-transform">
              <ShieldAlert className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white">{stats?.openReports ?? 0}</span>
            <span className="text-[11px] font-medium text-rose-400">Require triage</span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
            <span>{stats?.underReviewReports ?? 0} Investigating</span>
            <span className="text-slate-400">{stats?.resolvedReports ?? 0} Resolved</span>
          </div>
        </div>
      </div>

      {/* Secondary Dashboard Grid */}
      <div className={`grid grid-cols-1 ${isSuperAdmin ? 'lg:grid-cols-3' : ''} gap-6`}>
        {/* Left 2 Cols: Pending Review Queue */}
        <div className={`${isSuperAdmin ? 'lg:col-span-2' : ''} space-y-4`}>
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white">App Review Queue</h3>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono">
                  {pendingApps.length}
                </span>
              </div>
              <button
                onClick={() => onNavigateTab('review')}
                className="text-xs text-amber-400 hover:underline flex items-center gap-1"
              >
                <span>Open Full Queue</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {pendingApps.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                <CheckCircle2 className="w-6 h-6 text-emerald-400 mx-auto mb-2 opacity-80" />
                All user applications have been reviewed. Queue is clear.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {pendingApps.slice(0, 4).map((app) => (
                  <div key={app.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-white truncate">{app.appName}</span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 font-mono uppercase">
                          {app.targetPlatform}
                        </span>
                        {app.automatedCheck && (
                          <span
                            className={`text-[10px] px-1.5 py-0.2 rounded font-medium ${
                              app.automatedCheck.safetyScore >= 80
                                ? 'bg-emerald-950 text-emerald-400'
                                : 'bg-rose-950 text-rose-400'
                            }`}
                          >
                            Score {app.automatedCheck.safetyScore}/100
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">{app.websiteUrl}</p>
                    </div>

                    <button
                      onClick={() => onNavigateTab('review')}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 transition-colors shrink-0"
                    >
                      Review
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Storage Telemetry */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-indigo-400" />
                <h3 className="text-sm font-bold text-white">Cloud Storage Allocation</h3>
              </div>
              <span className="text-xs font-mono text-slate-400">
                {stats?.storageTotalMb ?? 1250} MB Used
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden flex">
              <div className="bg-indigo-500 h-full" style={{ width: '35%' }} title="User Icons & Manifests (35%)" />
              <div className="bg-purple-500 h-full" style={{ width: '65%' }} title="Compiled APK/AAB Binaries (65%)" />
            </div>

            <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                <span>User Assets ({stats?.storageUserMb ?? 420} MB)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
                <span>Build Artifacts ({stats?.storageBuildMb ?? 830} MB)</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right 1 Col: Recent Audit Trail (Super Admin Only) */}
        {isSuperAdmin && (
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-400" />
                  <h3 className="text-sm font-bold text-white">Recent Audit Actions</h3>
                </div>
                <button
                  onClick={() => onNavigateTab('audit')}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  View all
                </button>
              </div>

              <div className="space-y-3">
                {auditLogs.slice(0, 6).map((log) => (
                  <div key={log.id} className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-amber-400 text-[11px] font-mono">
                        {log.action}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-slate-300 font-medium text-[11px] mt-1 truncate">
                      {log.targetName}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                      <span className="truncate max-w-[140px]">{log.adminEmail}</span>
                      <span className="font-mono">{log.ipAddress}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-800 text-center">
              <span className="text-[10px] text-slate-500 font-mono">
                Immutable Append-Only Audit Engine v2.4
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
