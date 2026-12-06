import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  RefreshCw,
  Eye,
  Download,
  AlertTriangle,
  Trash2,
  UserX,
  ExternalLink,
  Smartphone,
  CheckCircle2,
  X,
  User as UserIcon,
} from 'lucide-react';
import { AppProject, UserProfile } from '../types';
import { api } from '../lib/api';
import { DownloadModal } from './DownloadModal';
import { SendWarningModal } from './SendWarningModal';

interface AdminOverviewDashboardProps {
  currentUser: UserProfile;
  onPreviewApp: (project: AppProject) => void;
  onRefreshUserProjects?: () => void;
}

type AdminUserRow = UserProfile & { appCount: number; buildCount: number };

interface DirectoryEntry {
  key: string;
  user: AdminUserRow | null;
  userName: string;
  userEmail: string;
  userId: string;
  app: AppProject | null;
}

export const AdminOverviewDashboard: React.FC<AdminOverviewDashboardProps> = ({
  currentUser,
  onPreviewApp,
  onRefreshUserProjects,
}) => {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [apps, setApps] = useState<AppProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Download Modal
  const [downloadApp, setDownloadApp] = useState<AppProject | null>(null);

  // Warning Modal
  const [warnTarget, setWarnTarget] = useState<{
    userId: string;
    userName: string;
    userEmail: string;
    appId?: string;
    appName?: string;
  } | null>(null);

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'app' | 'user';
    id: string;
    label: string;
    sublabel?: string;
  } | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);

  const loadDirectory = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const [userList, appList] = await Promise.all([
        api.getAdminUsers(),
        api.getAdminApps(),
      ]);
      setUsers(userList);
      setApps(appList);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to load platform directory.' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadDirectory();
  }, [currentUser?.id]);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 6000);
    return () => clearTimeout(t);
  }, [feedback]);

  const isSuperAdmin =
    currentUser.role === 'super_admin' &&
    (currentUser.email || '').trim().toLowerCase() === 'anupkanchi@gmail.com';
  const currentEmail = (currentUser.email || '').trim().toLowerCase();

  const isSuperAdminRecord = (email?: string | null, role?: string | null): boolean => {
    return role === 'super_admin' || (typeof email === 'string' && email.trim().toLowerCase() === 'anupkanchi@gmail.com');
  };

  const isOwnUser = (target: { id?: string; email?: string } | null | undefined): boolean => {
    if (!target) return false;
    if (currentUser.id && target.id === currentUser.id) return true;
    if (currentEmail && target.email && target.email.trim().toLowerCase() === currentEmail) return true;
    return false;
  };

  const isOwnApp = (app: AppProject | null | undefined): boolean => {
    if (!app) return false;
    if (currentUser.id && app.userId === currentUser.id) return true;
    if (currentEmail && app.userEmail && app.userEmail.trim().toLowerCase() === currentEmail) return true;
    return false;
  };

  const isOwnEntry = (entry: DirectoryEntry): boolean => {
    if (isOwnUser(entry.user) || isOwnApp(entry.app)) return true;
    if (currentUser.id && entry.userId === currentUser.id) return true;
    if (currentEmail && entry.userEmail && entry.userEmail.trim().toLowerCase() === currentEmail) return true;
    return false;
  };

  const entries = useMemo<DirectoryEntry[]>(() => {
    const visibleUsers = isSuperAdmin
      ? users
      : users.filter((u) => !isSuperAdminRecord(u.email, u.role));
    const visibleApps = isSuperAdmin
      ? apps
      : apps.filter((a) => !isSuperAdminRecord(a.userEmail, null));

    const userById = new Map<string, AdminUserRow>();
    const userByEmail = new Map<string, AdminUserRow>();
    for (const u of visibleUsers) {
      userById.set(u.id, u);
      if (u.email) userByEmail.set(u.email.toLowerCase(), u);
    }

    const resolveOwner = (app: AppProject): AdminUserRow | null => {
      if (app.userId && userById.has(app.userId)) return userById.get(app.userId)!;
      if (app.userEmail && userByEmail.has(app.userEmail.toLowerCase())) {
        return userByEmail.get(app.userEmail.toLowerCase())!;
      }
      return null;
    };

    const rows: DirectoryEntry[] = [];
    const usersWithApps = new Set<string>();

    for (const app of visibleApps) {
      const owner = resolveOwner(app);
      if (owner) usersWithApps.add(owner.id);
      rows.push({
        key: `app_${app.id}`,
        user: owner,
        userName: owner?.name || app.developerName || app.userEmail || 'Unknown User',
        userEmail: owner?.email || app.userEmail || '',
        userId: owner?.id || app.userId || '',
        app,
      });
    }

    // Also include registered users who currently have 0 apps
    for (const u of visibleUsers) {
      if (!usersWithApps.has(u.id)) {
        rows.push({
          key: `user_${u.id}`,
          user: u,
          userName: u.name,
          userEmail: u.email,
          userId: u.id,
          app: null,
        });
      }
    }

    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.userName.toLowerCase().includes(q) ||
        (r.app && r.app.appName.toLowerCase().includes(q))
    );
  }, [users, apps, search, isSuperAdmin]);

  const canWarnUser = isSuperAdmin;
  const canDeleteUser = (target: AdminUserRow | null): boolean => {
    if (!isSuperAdmin || !target) return false;
    if (isOwnUser(target)) return false;
    if (target.role === 'super_admin') return false;
    return true;
  };

  const canDeleteApp = isSuperAdmin;

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const reason = deleteReason.trim() || 'Removed by administrator for guideline non-compliance';
      if (deleteTarget.kind === 'app') {
        await api.adminDeleteApp(deleteTarget.id, reason);
        setApps((prev) => prev.filter((p) => p.id !== deleteTarget.id));
        setFeedback({ type: 'success', message: `App "${deleteTarget.label}" deleted.` });
        onRefreshUserProjects?.();
      } else {
        await api.deleteAdminUser(deleteTarget.id, reason);
        setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
        setApps((prev) => prev.filter((p) => p.userId !== deleteTarget.id));
        setFeedback({ type: 'success', message: `User "${deleteTarget.label}" and their apps were deleted.` });
      }
      setDeleteTarget(null);
      setDeleteReason('');
      loadDirectory();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Delete operation failed.' });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div id="admin-overview-dashboard" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Admin Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Review every user and app, check or download builds, send popup warnings, or remove guideline violations.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              id="admin-dashboard-search-input"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user name or app..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <button
            type="button"
            onClick={() => loadDirectory(true)}
            disabled={refreshing}
            className="px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer shrink-0"
            title="Refresh directory"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-indigo-500' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* User Name & App Directory Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center text-slate-400 space-y-2">
            <span className="w-6 h-6 border-2 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
            <span className="text-xs">Loading users and applications...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/70 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-5 py-3.5">User Name</th>
                  <th className="px-5 py-3.5">App</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {entries.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-5 py-12 text-center text-slate-400 text-xs">
                      No matching users or applications found.
                    </td>
                  </tr>
                ) : (
                  entries.map((entry) => {
                    const ownEntry = isOwnEntry(entry);
                    return (
                    <tr
                      key={entry.key}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      {/* Column 1: User Name */}
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-bold text-xs uppercase shrink-0">
                            {entry.userName.charAt(0) || <UserIcon className="w-3.5 h-3.5" />}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {entry.userName}
                            </span>
                            {ownEntry && (
                              <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                                (You)
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Column 2: App */}
                      <td className="px-5 py-3.5">
                        {entry.app ? (
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                              {entry.app.iconUrl ? (
                                <img
                                  src={entry.app.iconUrl}
                                  alt={entry.app.appName}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Smartphone className="w-4 h-4 text-slate-400" />
                              )}
                            </div>
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {entry.app.appName}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">No apps created</span>
                        )}
                      </td>

                      {/* Column 3: Moderation, Preview, Download, Warn, Delete */}
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          {entry.app && (
                            <>
                              <button
                                type="button"
                                onClick={() => onPreviewApp(entry.app!)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800/60 inline-flex items-center gap-1 cursor-pointer"
                                title="Check app in interactive simulator"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Check App</span>
                              </button>

                              {entry.app.websiteUrl && (
                                <a
                                  href={entry.app.websiteUrl}
                                  target="_blank"
                                  rel="noreferrer noopener"
                                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-colors"
                                  title="Open app website URL in new tab"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}

                              <button
                                type="button"
                                onClick={() => setDownloadApp(entry.app!)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800/60 inline-flex items-center gap-1 cursor-pointer"
                                title="Download APK, AAB, iOS, or Source"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Download</span>
                              </button>
                            </>
                          )}

                          {entry.user && canWarnUser && !ownEntry && (
                            <button
                              type="button"
                              onClick={() =>
                                setWarnTarget({
                                  userId: entry.user!.id,
                                  userName: entry.user!.name,
                                  userEmail: entry.user!.email,
                                  appId: entry.app?.id,
                                  appName: entry.app?.appName,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800/60 inline-flex items-center gap-1 cursor-pointer"
                              title="Send popup warning to user account"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Warn</span>
                            </button>
                          )}

                          {entry.app && canDeleteApp && !ownEntry && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteTarget({
                                  kind: 'app',
                                  id: entry.app!.id,
                                  label: entry.app!.appName,
                                  sublabel: `Owner: ${entry.userName}`,
                                });
                                setDeleteReason('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/60 inline-flex items-center gap-1 cursor-pointer"
                              title="Delete app"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete App</span>
                            </button>
                          )}

                          {canDeleteUser(entry.user) && !ownEntry && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteTarget({
                                  kind: 'user',
                                  id: entry.user!.id,
                                  label: entry.user!.name,
                                  sublabel: entry.user!.email,
                                });
                                setDeleteReason('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white inline-flex items-center gap-1 cursor-pointer"
                              title="Delete user account"
                            >
                              <UserX className="w-3.5 h-3.5" />
                              <span>Delete User</span>
                            </button>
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
        )}
      </div>

      {/* Download Any App Package Modal */}
      {downloadApp && (
        <DownloadModal
          isOpen={Boolean(downloadApp)}
          project={downloadApp}
          onClose={() => setDownloadApp(null)}
        />
      )}

      {/* Send Popup Warning Modal */}
      <SendWarningModal
        isOpen={Boolean(warnTarget)}
        userName={warnTarget?.userName || ''}
        userEmail={warnTarget?.userEmail || ''}
        appName={warnTarget?.appName}
        onSend={async ({ title, message, severity }) => {
          if (!warnTarget) return;
          await api.warnUser(warnTarget.userId, {
            title,
            message,
            severity,
            appId: warnTarget.appId,
            appName: warnTarget.appName,
          });
          setFeedback({
            type: 'success',
            message: `Popup warning sent to ${warnTarget.userName}. It will appear on their account immediately.`,
          });
        }}
        onClose={() => setWarnTarget(null)}
      />

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) setDeleteTarget(null);
          }}
        >
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 text-slate-900 dark:text-slate-100 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/10 text-rose-500 border border-rose-500/20 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {deleteTarget.kind === 'app'
                    ? `Delete App: ${deleteTarget.label}`
                    : `Delete User: ${deleteTarget.label}`}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {deleteTarget.kind === 'app'
                    ? 'This permanently removes the application and its build artifacts.'
                    : `This permanently deletes the user account (${deleteTarget.sublabel || ''}) and all of their apps.`}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Reason (Audit Log)
              </label>
              <textarea
                rows={3}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="e.g. Violates Web2App store or content guidelines..."
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500 resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-xl cursor-pointer disabled:opacity-50"
              >
                {deleting
                  ? 'Deleting...'
                  : deleteTarget.kind === 'app'
                  ? 'Permanently Delete App'
                  : 'Permanently Delete User'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
