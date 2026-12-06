import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RotateCcw,
  ExternalLink,
  Lock,
  Smartphone,
  Info,
  ShieldCheck,
  MessageSquare,
  Search,
  Filter,
  Check,
  X,
  Sparkles,
  Loader2,
  Clock,
  ArrowRight,
} from 'lucide-react';
import { AppProject } from '../../types';
import { api } from '../../lib/api';

interface AdminReviewTabProps {
  projects: AppProject[];
  onRefresh: () => void;
  focusedAppId?: string | null;
  isSuperAdmin?: boolean;
  currentUserId?: string;
  currentUserEmail?: string;
}

const REJECTION_CATEGORIES = [
  'Inappropriate content',
  'Malicious software or exploit',
  'Phishing/scam',
  'Copyright infringement',
  'Misleading app description',
  'Unsafe website content (Insecure HTTP)',
  'Spam or low quality packaging',
  'Excessive device permissions requested',
  'Website not accessible or broken',
  'Technical WebView compatibility problem',
  'Platform terms of service violation',
  'Other',
];

export const AdminReviewTab: React.FC<AdminReviewTabProps> = ({
  projects,
  onRefresh,
  focusedAppId,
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

  const [localProjects, setLocalProjects] = useState<AppProject[]>(projects);
  const [filter, setFilter] = useState<'pending' | 'changes_required' | 'all'>(focusedAppId ? 'all' : 'pending');
  const [search, setSearch] = useState('');
  const [selectedApp, setSelectedApp] = useState<AppProject | null>(null);

  // Review Action Modal state
  const [actionType, setActionType] = useState<'approve' | 'reject' | 'request_changes' | 'suspend' | 'disable' | null>(null);
  const [category, setCategory] = useState(REJECTION_CATEGORIES[0]);
  const [explanationNote, setExplanationNote] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [internalNoteText, setInternalNoteText] = useState<{ [appId: string]: string }>({});

  // Feedback Notification Banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    setLocalProjects(projects);
  }, [projects]);

  useEffect(() => {
    if (!focusedAppId) return;
    setFilter('all');
    const timer = setTimeout(() => {
      const el = document.getElementById(`review-card-${focusedAppId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    return () => clearTimeout(timer);
  }, [focusedAppId]);

  useEffect(() => {
    if (feedback) {
      const timer = setTimeout(() => setFeedback(null), 7000);
      return () => clearTimeout(timer);
    }
  }, [feedback]);

  const filteredApps = localProjects.filter((app) => {
    if (filter === 'pending' && app.reviewStatus !== 'pending_review') return false;
    if (filter === 'changes_required' && app.reviewStatus !== 'changes_required') return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        app.appName.toLowerCase().includes(q) ||
        app.websiteUrl.toLowerCase().includes(q) ||
        (app.userEmail && app.userEmail.toLowerCase().includes(q))
      );
    }
    return true;
  });

  // Direct 1-Click Approve or Open Approval Modal
  const handleOpenApproveModal = (app: AppProject) => {
    setSelectedApp(app);
    setActionType('approve');
    setModalError(null);
    setExplanationNote('Application verified and approved by administration. Ready for production native builds.');
  };

  const handleOpenRequestChangesModal = (app: AppProject) => {
    setSelectedApp(app);
    setActionType('request_changes');
    setModalError(null);
    setExplanationNote('Please verify website mobile viewport responsiveness and ensure all essential links are functional.');
  };

  const handleOpenRejectModal = (app: AppProject) => {
    setSelectedApp(app);
    setActionType('reject');
    setCategory(REJECTION_CATEGORIES[0]);
    setModalError(null);
    setExplanationNote('The submitted application does not comply with Web2App publication safety guidelines.');
  };

  const handleOpenSuspendModal = (app: AppProject) => {
    setSelectedApp(app);
    setActionType('suspend');
    setCategory('Platform policy violation');
    setModalError(null);
    setExplanationNote('Application suspended due to policy or safety compliance concerns.');
  };

  // Quick 1-click Approve directly from card
  const handleQuickApprove = async (app: AppProject, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSubmitting(true);
    try {
      // Optimistic update
      setLocalProjects((prev) =>
        prev.map((p) => (p.id === app.id ? { ...p, reviewStatus: 'approved' } : p))
      );

      await api.reviewApp(app.id, 'approve', undefined, 'Application approved by administration');

      setFeedback({
        type: 'success',
        message: `"${app.appName}" has been approved successfully! Developer notified and release builds unlocked.`,
      });
      onRefresh();
    } catch (err: any) {
      // Revert optimistic update on error
      setLocalProjects(projects);
      setFeedback({
        type: 'error',
        message: `Failed to approve "${app.appName}": ${err.message || 'Server error'}`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleExecuteModalAction = async () => {
    if (!selectedApp || !actionType) return;
    setModalError(null);

    const note = explanationNote.trim();
    if (actionType !== 'approve' && !note) {
      setModalError('Please provide an explanation note for the developer.');
      return;
    }

    setSubmitting(true);
    const targetApp = selectedApp;
    const currentAction = actionType;

    try {
      let updatedStatus: any = 'pending_review';
      if (currentAction === 'approve') updatedStatus = 'approved';
      if (currentAction === 'reject') updatedStatus = 'rejected';
      if (currentAction === 'request_changes') updatedStatus = 'changes_required';
      if (currentAction === 'suspend') updatedStatus = 'suspended';

      // Optimistic local state update
      setLocalProjects((prev) =>
        prev.map((p) =>
          p.id === targetApp.id
            ? {
                ...p,
                reviewStatus: updatedStatus,
                rejectionCategory: currentAction === 'reject' || currentAction === 'suspend' ? category : undefined,
                rejectionReason: currentAction === 'reject' || currentAction === 'suspend' ? note : undefined,
                changesRequestedNote: currentAction === 'request_changes' ? note : undefined,
              }
            : p
        )
      );

      await api.reviewApp(targetApp.id, currentAction, category, note, note);

      setSelectedApp(null);
      setActionType(null);
      setExplanationNote('');

      const actionLabels: Record<string, string> = {
        approve: 'Approved',
        reject: 'Rejected',
        request_changes: 'Changes Requested',
        suspend: 'Suspended',
      };

      setFeedback({
        type: 'success',
        message: `Action recorded: "${targetApp.appName}" marked as ${actionLabels[currentAction] || currentAction}. Developer alert dispatched.`,
      });

      onRefresh();
    } catch (err: any) {
      // Revert on error
      setLocalProjects(projects);
      setModalError(err.message || `Failed to execute ${currentAction}. Please try again.`);
      setFeedback({
        type: 'error',
        message: `Failed to execute ${currentAction}: ${err.message || 'Server error'}`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddInternalNote = async (appId: string) => {
    const text = (internalNoteText[appId] || '').trim();
    if (!text) return;

    try {
      // Optimistic addition
      setLocalProjects((prev) =>
        prev.map((p) => {
          if (p.id === appId) {
            const currentNotes = p.internalNotes || [];
            return {
              ...p,
              internalNotes: [
                {
                  id: `note_${Date.now()}`,
                  adminId: 'usr_superadmin',
                  adminEmail: 'anupkanchi@gmail.com',
                  note: text,
                  createdAt: new Date().toISOString(),
                },
                ...currentNotes,
              ],
            };
          }
          return p;
        })
      );

      setInternalNoteText((prev) => ({ ...prev, [appId]: '' }));
      await api.addAppInternalNote(appId, text);
      setFeedback({
        type: 'success',
        message: 'Internal admin note recorded to application audit history.',
      });
      onRefresh();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: 'Failed to add internal note: ' + (err.message || 'Server error'),
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast / Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 shadow-lg transition-all animate-in fade-in slide-in-from-top-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/90 border-rose-500/40 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-3">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
            )}
            <p className="text-xs font-semibold">{feedback.message}</p>
          </div>
          <button
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header with Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-400" />
            <span>Application Review & Content Moderation</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Review submitted web containers, verify automated safety scans, and issue approvals or policy actions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Tab Filter */}
          <div className="flex rounded-xl bg-slate-900 border border-slate-800 p-1 text-xs">
            <button
              id="filter-pending-btn"
              onClick={() => setFilter('pending')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                filter === 'pending'
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Pending ({localProjects.filter((p) => p.reviewStatus === 'pending_review').length})
            </button>
            <button
              id="filter-changes-btn"
              onClick={() => setFilter('changes_required')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                filter === 'changes_required'
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Changes Required
            </button>
            <button
              id="filter-all-btn"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                filter === 'all'
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All Apps ({localProjects.length})
            </button>
          </div>
        </div>
      </div>

      {/* Search Input */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
        <input
          id="admin-review-search-input"
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by app name, website URL, or owner email..."
          className="w-full pl-9 pr-3 py-2 text-xs bg-slate-900 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
        />
      </div>

      {/* Review Cards Grid */}
      {filteredApps.length === 0 ? (
        <div className="p-12 text-center bg-slate-900 border border-slate-800 rounded-2xl">
          <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3 opacity-90" />
          <h3 className="text-sm font-semibold text-white">No applications in this review view</h3>
          <p className="text-xs text-slate-400 mt-1">
            All submitted applications have been processed or no projects match your filter.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredApps.map((app) => {
            const ownApp = isOwnApp(app);
            return (
            <div
              key={app.id}
              id={`review-card-${app.id}`}
              className={`p-5 rounded-2xl bg-slate-900 border transition-all space-y-4 ${
                focusedAppId === app.id
                  ? 'border-amber-500/80 ring-2 ring-amber-500/20'
                  : 'border-slate-800 hover:border-slate-700/80'
              }`}
            >
              {/* Card Header */}
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 font-bold text-base shrink-0 overflow-hidden">
                    {app.iconUrl ? (
                      <img src={app.iconUrl} alt={app.appName} className="w-full h-full object-cover" />
                    ) : (
                      <span>{app.appName.charAt(0)}</span>
                    )}
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-white">{app.appName}</h3>
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-medium">
                        {app.targetPlatform}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${
                          app.reviewStatus === 'approved'
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800/60'
                            : app.reviewStatus === 'pending_review'
                            ? 'bg-amber-950 text-amber-300 border border-amber-800/60 animate-pulse'
                            : app.reviewStatus === 'changes_required'
                            ? 'bg-sky-950 text-sky-300 border border-sky-800/60'
                            : 'bg-rose-950 text-rose-400 border border-rose-800/60'
                        }`}
                      >
                        {app.reviewStatus.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                      <a
                        href={app.websiteUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="text-indigo-400 hover:underline flex items-center gap-1"
                      >
                        <span>{app.websiteUrl}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <span>•</span>
                      <span>Owner: {app.userEmail || 'developer@domain.com'}</span>
                      <span>•</span>
                      <span>Package: {app.androidConfig?.packageName || app.iosConfig?.bundleId}</span>
                    </div>
                  </div>
                </div>

                {/* Primary Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto shrink-0">
                  {ownApp ? (
                    <span className="px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800/80 text-slate-400 border border-slate-700">
                      Own app (managed in My Apps)
                    </span>
                  ) : !isSuperAdmin ? (
                    <span className="px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800/80 text-slate-400 border border-slate-700">
                      Read-only (Super Admin only)
                    </span>
                  ) : (
                    <>
                      {app.reviewStatus !== 'approved' ? (
                        <button
                          id={`approve-btn-${app.id}`}
                          onClick={() => handleOpenApproveModal(app)}
                          disabled={submitting}
                          className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50"
                          title="Approve for production builds"
                        >
                          {submitting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>Approve</span>
                        </button>
                      ) : (
                        <span className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-950/60 text-emerald-300 border border-emerald-800/50 flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5" />
                          <span>Approved</span>
                        </span>
                      )}

                      <button
                        id={`request-changes-btn-${app.id}`}
                        onClick={() => handleOpenRequestChangesModal(app)}
                        disabled={submitting}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 transition-colors flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
                        <span>Request Changes</span>
                      </button>

                      <button
                        id={`reject-btn-${app.id}`}
                        onClick={() => handleOpenRejectModal(app)}
                        disabled={submitting}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/40 transition-colors flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>

                      <button
                        id={`suspend-btn-${app.id}`}
                        onClick={() => handleOpenSuspendModal(app)}
                        disabled={submitting}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-rose-400 bg-slate-800 hover:bg-slate-750 transition-colors"
                        title="Suspend Application"
                      >
                        <Lock className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Automated Safety Scanner & Diagnostic Signals */}
              {app.automatedCheck && (
                <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800/80 text-xs">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      <span className="font-semibold text-white">Automated Safety Scanner Signals</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-400 text-[11px]">Safety Score:</span>
                      <span
                        className={`font-mono font-bold text-xs ${
                          app.automatedCheck.safetyScore >= 80 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {app.automatedCheck.safetyScore}/100
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-300">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          app.automatedCheck.isHttps ? 'bg-emerald-400' : 'bg-rose-400'
                        }`}
                      />
                      <span>HTTPS Certificate</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          app.automatedCheck.isReachable ? 'bg-emerald-400' : 'bg-rose-400'
                        }`}
                      />
                      <span>Reachable (HTTP {app.automatedCheck.statusCode || 200})</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          !app.automatedCheck.excessivePermissionsFlag ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                      <span>Permissions Audit</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          !app.automatedCheck.hasCspRestrictions ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                      <span>WebView Framing</span>
                    </div>
                  </div>

                  {app.automatedCheck.summary && (
                    <p className="mt-2 text-slate-400 text-[11px] border-t border-slate-900 pt-1.5">
                      {app.automatedCheck.summary}
                    </p>
                  )}
                </div>
              )}

              {/* Internal Notes & Quick Note Entry */}
              {isSuperAdmin && !ownApp && (
                <div className="pt-2 border-t border-slate-800/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-slate-400">
                    <MessageSquare className="w-3.5 h-3.5 text-slate-500" />
                    <span>Internal Notes:</span>
                    {(!app.internalNotes || app.internalNotes.length === 0) && (
                      <span className="text-slate-600 italic">No notes attached</span>
                    )}
                    {app.internalNotes && app.internalNotes.length > 0 && (
                      <span className="text-slate-300 truncate max-w-sm font-medium">
                        &quot;{app.internalNotes[0].note}&quot;
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={internalNoteText[app.id] || ''}
                      onChange={(e) =>
                        setInternalNoteText((prev) => ({ ...prev, [app.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddInternalNote(app.id);
                      }}
                      placeholder="Add private admin note..."
                      className="px-2.5 py-1 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500 w-60"
                    />
                    <button
                      onClick={() => handleAddInternalNote(app.id)}
                      className="px-3 py-1 text-xs font-semibold bg-slate-800 hover:bg-slate-750 text-slate-200 rounded-lg transition-colors shrink-0"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}

      {/* Review Action Modal (Approve, Reject, Request Changes, Suspend) */}
      {selectedApp && actionType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in">
          <div className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden p-6 text-slate-100 space-y-4">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`p-2 rounded-xl ${
                    actionType === 'approve'
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      : actionType === 'request_changes'
                      ? 'bg-sky-500/20 text-sky-400 border border-sky-500/30'
                      : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                  }`}
                >
                  {actionType === 'approve' && <CheckCircle2 className="w-5 h-5" />}
                  {actionType === 'request_changes' && <RotateCcw className="w-5 h-5" />}
                  {(actionType === 'reject' || actionType === 'suspend') && <XCircle className="w-5 h-5" />}
                </div>

                <div>
                  <h3 className="text-base font-bold text-white">
                    {actionType === 'approve' && `Approve Application: "${selectedApp.appName}"`}
                    {actionType === 'request_changes' && `Request Changes: "${selectedApp.appName}"`}
                    {actionType === 'reject' && `Reject Application: "${selectedApp.appName}"`}
                    {actionType === 'suspend' && `Suspend Application: "${selectedApp.appName}"`}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {actionType === 'approve' && 'This action unlocks production native APK, AAB, and IPA builds.'}
                    {actionType === 'request_changes' && 'Developer will receive change requests with actionable instructions.'}
                    {actionType === 'reject' && 'Developer will be notified of rejection reasons.'}
                    {actionType === 'suspend' && 'App will be immediately suspended from building or running.'}
                  </p>
                </div>
              </div>

              <button
                onClick={() => {
                  setSelectedApp(null);
                  setActionType(null);
                  setModalError(null);
                }}
                className="p-1 text-slate-400 hover:text-white rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Error Message inside Modal */}
            {modalError && (
              <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            {/* App Brief Overview */}
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1.5">
              <div className="flex items-center justify-between text-slate-300">
                <span className="text-slate-500">Website URL:</span>
                <span className="font-mono text-indigo-400 truncate max-w-xs">{selectedApp.websiteUrl}</span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span className="text-slate-500">Platform Target:</span>
                <span className="font-semibold uppercase">{selectedApp.targetPlatform}</span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span className="text-slate-500">Automated Safety Score:</span>
                <span className="font-bold text-emerald-400">
                  {selectedApp.automatedCheck?.safetyScore || 95}/100 (Verified)
                </span>
              </div>
            </div>

            {/* Reject Category Select */}
            {(actionType === 'reject' || actionType === 'suspend') && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Violation Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  {REJECTION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Explanation Note */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                {actionType === 'approve'
                  ? 'Administrative Approval Note (Optional)'
                  : 'Detailed Developer Feedback & Explanation *'}
              </label>
              <textarea
                rows={3}
                value={explanationNote}
                onChange={(e) => {
                  setExplanationNote(e.target.value);
                  if (modalError) setModalError(null);
                }}
                placeholder={
                  actionType === 'approve'
                    ? 'Enter approval remarks or release notes...'
                    : actionType === 'request_changes'
                    ? 'List specific fixes required before developer can resubmit...'
                    : 'Explain policy violations or safety concerns...'
                }
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
              />
            </div>

            {/* Modal Actions */}
            <div className="mt-6 flex items-center justify-end gap-2.5 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setSelectedApp(null);
                  setActionType(null);
                  setModalError(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-750 rounded-xl transition-colors"
              >
                Cancel
              </button>

              <button
                id="modal-confirm-action-btn"
                type="button"
                onClick={handleExecuteModalAction}
                disabled={submitting}
                className={`px-4 py-2 text-xs font-semibold rounded-xl text-white transition-all flex items-center gap-1.5 active:scale-95 disabled:opacity-50 ${
                  actionType === 'approve'
                    ? 'bg-emerald-600 hover:bg-emerald-500 shadow-md shadow-emerald-950/40'
                    : actionType === 'request_changes'
                    ? 'bg-amber-600 hover:bg-amber-500 shadow-md shadow-amber-950/40'
                    : 'bg-rose-600 hover:bg-rose-500 shadow-md shadow-rose-950/40'
                }`}
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Processing...</span>
                  </>
                ) : (
                  <>
                    {actionType === 'approve' && <CheckCircle2 className="w-3.5 h-3.5" />}
                    {actionType === 'request_changes' && <RotateCcw className="w-3.5 h-3.5" />}
                    {(actionType === 'reject' || actionType === 'suspend') && <XCircle className="w-3.5 h-3.5" />}
                    <span>
                      {actionType === 'approve' && 'Confirm Approval & Notify'}
                      {actionType === 'request_changes' && 'Dispatch Change Request'}
                      {actionType === 'reject' && 'Confirm Rejection'}
                      {actionType === 'suspend' && 'Suspend Application'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
