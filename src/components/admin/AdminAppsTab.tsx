import React, { useState } from 'react';
import {
  Layers,
  Search,
  ExternalLink,
  Shield,
  Smartphone,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RotateCcw,
  Trash2,
  Eye,
  Lock,
  Globe,
  Radio,
  FileCode,
  Download,
  X,
} from 'lucide-react';
import { AppProject } from '../../types';
import { api } from '../../lib/api';
import { AdminConfirmModal } from './AdminConfirmModal';
import { DownloadModal } from '../DownloadModal';
import { SendWarningModal } from '../SendWarningModal';

interface AdminAppsTabProps {
  apps: AppProject[];
  onRefresh: () => void;
  onOpenReview: (app: AppProject) => void;
  onPreviewApp?: (app: AppProject) => void;
  isSuperAdmin?: boolean;
  currentUserId?: string;
  currentUserEmail?: string;
}

export const AdminAppsTab: React.FC<AdminAppsTabProps> = ({
  apps,
  onRefresh,
  onOpenReview,
  onPreviewApp,
  isSuperAdmin = true,
  currentUserId,
  currentUserEmail,
}) => {
  const currentEmail = (currentUserEmail || '').trim().toLowerCase();
  const isOwnApp = (app: AppProject): boolean => {
    if (currentUserId && app.userId === currentUserId) return true;
    if (currentEmail && app.userEmail && app.userEmail.trim().toLowerCase() === currentEmail) return true;
    return false;
  };
  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedAppForDrawer, setSelectedAppForDrawer] = useState<AppProject | null>(null);
  const [downloadApp, setDownloadApp] = useState<AppProject | null>(null);
  const [warnApp, setWarnApp] = useState<AppProject | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Delete Modal
  const [deleteModal, setDeleteModal] = useState<{
    isOpen: boolean;
    app: AppProject | null;
  }>({
    isOpen: false,
    app: null,
  });

  const filteredApps = apps.filter((app) => {
    if (platformFilter !== 'all' && app.targetPlatform !== platformFilter) return false;
    if (statusFilter !== 'all' && app.reviewStatus !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        app.appName.toLowerCase().includes(q) ||
        app.websiteUrl.toLowerCase().includes(q) ||
        (app.userEmail && app.userEmail.toLowerCase().includes(q)) ||
        (app.androidConfig?.packageName && app.androidConfig.packageName.toLowerCase().includes(q)) ||
        (app.iosConfig?.bundleId && app.iosConfig.bundleId.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const handleDeleteApp = async (reason?: string) => {
    if (!deleteModal.app) return;
    try {
      const target = deleteModal.app;
      await api.adminDeleteApp(target.id, reason);
      setDeleteModal({ isOpen: false, app: null });
      if (selectedAppForDrawer?.id === target.id) {
        setSelectedAppForDrawer(null);
      }
      setFeedback({ type: 'success', message: `Deleted application "${target.appName}".` });
      onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'error', message: 'Failed to delete app: ' + (err?.message || 'Error') });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
            <Layers className="w-5 h-5 text-sky-400" />
            <span>Platform Application Repository</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Audit configurations, package identifiers, device capabilities, and moderation states across all projects.
          </p>
        </div>

        <div className="text-xs font-mono text-slate-400">
          Showing {filteredApps.length} of {apps.length} apps
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/70 border-rose-500/40 text-rose-200'
          }`}
        >
          <span>{feedback.message}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-slate-300 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter and Search */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by app name, URL, package ID, or developer email..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-900 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div className="flex gap-2">
          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-900 border border-slate-800 rounded-xl text-white focus:outline-none"
          >
            <option value="all">All Platforms</option>
            <option value="both">Android &amp; iOS</option>
            <option value="android">Android</option>
            <option value="ios">iOS</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-900 border border-slate-800 rounded-xl text-white focus:outline-none"
          >
            <option value="all">All Moderation States</option>
            <option value="approved">Approved</option>
            <option value="pending_review">Pending Review</option>
            <option value="changes_required">Changes Required</option>
            <option value="rejected">Rejected</option>
            <option value="suspended">Suspended</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/80 text-[11px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">Application</th>
                <th className="px-4 py-3">Platform</th>
                <th className="px-4 py-3">Website Target</th>
                <th className="px-4 py-3">Developer</th>
                <th className="px-4 py-3">Review Status</th>
                <th className="px-4 py-3">Safety Score</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredApps.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500 text-xs">
                    No applications found matching query.
                  </td>
                </tr>
              ) : (
                filteredApps.map((app) => {
                  const ownApp = isOwnApp(app);
                  return (
                  <tr key={app.id} className="hover:bg-slate-850/60 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-xs text-slate-300 shrink-0 overflow-hidden">
                          {app.iconUrl ? (
                            <img src={app.iconUrl} alt={app.appName} className="w-full h-full object-cover" />
                          ) : (
                            <span>{app.appName.charAt(0)}</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate max-w-[180px] flex items-center gap-1.5">
                            <span className="truncate">{app.appName}</span>
                            {ownApp && (
                              <span className="text-[10px] font-medium text-indigo-400 shrink-0">(You)</span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono truncate max-w-[160px]">
                            {app.androidConfig?.packageName || app.iosConfig?.bundleId}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                        {app.targetPlatform}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      <a
                        href={app.websiteUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="text-indigo-400 hover:underline flex items-center gap-1 max-w-[200px] truncate"
                      >
                        <span className="truncate">{app.websiteUrl}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </td>

                    <td className="px-4 py-3 text-slate-400 text-[11px] truncate max-w-[140px]">
                      {app.userEmail || 'developer@domain.com'}
                    </td>

                    <td className="px-4 py-3">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${
                          app.reviewStatus === 'approved'
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800/60'
                            : app.reviewStatus === 'pending_review'
                            ? 'bg-amber-950 text-amber-300 border border-amber-800/60'
                            : app.reviewStatus === 'changes_required'
                            ? 'bg-sky-950 text-sky-300 border border-sky-800/60'
                            : 'bg-rose-950 text-rose-400 border border-rose-800/60'
                        }`}
                      >
                        {app.reviewStatus.replace('_', ' ')}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      {app.automatedCheck ? (
                        <span
                          className={`font-mono text-xs font-semibold ${
                            app.automatedCheck.safetyScore >= 80 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {app.automatedCheck.safetyScore}/100
                        </span>
                      ) : (
                        <span className="text-slate-500 font-mono text-[11px]">N/A</span>
                      )}
                    </td>

                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        {onPreviewApp && (
                          <button
                            onClick={() => onPreviewApp(app)}
                            className="p-1.5 rounded-lg text-indigo-400 hover:bg-indigo-950/40 transition-colors"
                            title="Check App in Simulator"
                          >
                            <Smartphone className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          onClick={() => setDownloadApp(app)}
                          className="p-1.5 rounded-lg text-emerald-400 hover:bg-emerald-950/40 transition-colors"
                          title="Download App Package"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>

                        {isSuperAdmin && !ownApp && (
                          <button
                            onClick={() => setWarnApp(app)}
                            className="p-1.5 rounded-lg text-amber-400 hover:bg-amber-950/40 transition-colors"
                            title="Warn App Owner"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          onClick={() => setSelectedAppForDrawer(app)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                          title="Inspect App Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        {isSuperAdmin && !ownApp && (
                          <>
                            <button
                              onClick={() => onOpenReview(app)}
                              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 transition-colors"
                            >
                              Moderate
                            </button>

                            <button
                              onClick={() => setDeleteModal({ isOpen: true, app })}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                              title="Delete App"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* App Details Inspector Drawer */}
      {selectedAppForDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-slate-950/70 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-xl h-full bg-slate-900 border-l border-slate-800 p-6 overflow-y-auto space-y-5 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-white shrink-0 overflow-hidden">
                  {selectedAppForDrawer.iconUrl ? (
                    <img src={selectedAppForDrawer.iconUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span>{selectedAppForDrawer.appName.charAt(0)}</span>
                  )}
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">{selectedAppForDrawer.appName}</h3>
                  <p className="text-xs text-slate-400">{selectedAppForDrawer.websiteUrl}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedAppForDrawer(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-slate-500 block text-[10px] uppercase">Target Platform</span>
                <span className="font-semibold text-white capitalize">{selectedAppForDrawer.targetPlatform}</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-slate-500 block text-[10px] uppercase">Review Status</span>
                <span className="font-semibold text-amber-400 uppercase tracking-wider text-[11px]">
                  {selectedAppForDrawer.reviewStatus}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-slate-500 block text-[10px] uppercase">Package Identifier</span>
                <span className="font-mono text-slate-300 text-[11px] truncate block">
                  {selectedAppForDrawer.androidConfig?.packageName || selectedAppForDrawer.iosConfig?.bundleId}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-slate-500 block text-[10px] uppercase">App Version</span>
                <span className="font-mono text-slate-300 text-[11px]">
                  v{selectedAppForDrawer.androidConfig?.versionName || selectedAppForDrawer.iosConfig?.version || '1.0.0'} (
                  {selectedAppForDrawer.androidConfig?.versionCode || selectedAppForDrawer.iosConfig?.buildNumber || 1})
                </span>
              </div>
            </div>

            {/* Permissions Breakdown */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider text-slate-400">
                Requested Device Capabilities
              </h4>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 grid grid-cols-2 gap-2 text-xs">
                {Object.entries(selectedAppForDrawer.permissions || {}).map(([key, val]) => (
                  <div key={key} className="flex items-center justify-between py-1 border-b border-slate-900">
                    <span className="capitalize text-slate-300">{key.replace(/([A-Z])/g, ' $1')}</span>
                    <span className={val ? 'text-emerald-400 font-semibold' : 'text-slate-600'}>
                      {val ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Allowed Domains */}
            {(() => {
              const domains = selectedAppForDrawer.androidConfig?.allowedDomains?.length
                ? selectedAppForDrawer.androidConfig.allowedDomains
                : selectedAppForDrawer.iosConfig?.allowedDomains || [];
              return (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider text-slate-400">
                    Internal WebView Domain Allowlist
                  </h4>
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300">
                    {domains.length > 0 ? (
                      domains.map((d, i) => (
                        <div key={i} className="py-0.5">• {d}</div>
                      ))
                    ) : (
                      <span className="text-slate-500">Root website host only</span>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Actions */}
            <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {onPreviewApp && (
                  <button
                    onClick={() => onPreviewApp(selectedAppForDrawer)}
                    className="px-3 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl transition-colors"
                  >
                    Check App
                  </button>
                )}
                <button
                  onClick={() => setDownloadApp(selectedAppForDrawer)}
                  className="px-3 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors"
                >
                  Download
                </button>
                {isSuperAdmin && !isOwnApp(selectedAppForDrawer) && (
                  <button
                    onClick={() => {
                      const targetApp = selectedAppForDrawer;
                      setSelectedAppForDrawer(null);
                      onOpenReview(targetApp);
                    }}
                    className="px-3 py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl transition-colors"
                  >
                    Review Queue
                  </button>
                )}
              </div>

              {isSuperAdmin && !isOwnApp(selectedAppForDrawer) && (
                <button
                  onClick={() => setDeleteModal({ isOpen: true, app: selectedAppForDrawer })}
                  className="px-4 py-2 text-xs font-semibold text-rose-400 hover:text-rose-300 bg-rose-950/40 hover:bg-rose-950/60 border border-rose-900/60 rounded-xl transition-colors"
                >
                  Delete App
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Download App Modal */}
      {downloadApp && (
        <DownloadModal
          isOpen={Boolean(downloadApp)}
          project={downloadApp}
          onClose={() => setDownloadApp(null)}
        />
      )}

      {/* Warn App Owner Modal */}
      <SendWarningModal
        isOpen={Boolean(warnApp)}
        userName={warnApp?.developerName || warnApp?.userEmail || 'Developer'}
        userEmail={warnApp?.userEmail || ''}
        appName={warnApp?.appName}
        onSend={async ({ title, message, severity }) => {
          if (!warnApp) return;
          await api.warnUser(warnApp.userId, {
            title,
            message,
            severity,
            appId: warnApp.id,
            appName: warnApp.appName,
          });
          setFeedback({ type: 'success', message: `Warning sent to owner of "${warnApp.appName}".` });
        }}
        onClose={() => setWarnApp(null)}
      />

      {/* Confirm Delete App Modal */}
      <AdminConfirmModal
        isOpen={deleteModal.isOpen}
        title={`Delete Application: "${deleteModal.app?.appName}"`}
        message="Are you sure you want to permanently remove this app from the system? The owner will no longer be able to build or configure it."
        confirmText="Permanently Delete"
        isDestructive={true}
        requiresReason={true}
        onConfirm={handleDeleteApp}
        onCancel={() => setDeleteModal({ isOpen: false, app: null })}
      />
    </div>
  );
};
