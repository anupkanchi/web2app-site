import React, { useState, useEffect } from 'react';
import {
  Flag,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Eye,
  MessageSquare,
  ShieldAlert,
  Search,
  ExternalLink,
  X,
} from 'lucide-react';
import { ReportItem, AppAppeal } from '../../types';
import { api } from '../../lib/api';

interface AdminReportsTabProps {
  reports: ReportItem[];
  appeals: AppAppeal[];
  isSuperAdmin?: boolean;
  initialSubTab?: 'reports' | 'appeals';
  onRefresh: () => void;
}

export const AdminReportsTab: React.FC<AdminReportsTabProps> = ({
  reports,
  appeals,
  isSuperAdmin = true,
  initialSubTab = 'reports',
  onRefresh,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'reports' | 'appeals'>(initialSubTab);
  const [search, setSearch] = useState('');
  const [selectedReport, setSelectedReport] = useState<ReportItem | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [resolving, setResolving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [appealError, setAppealError] = useState<string | null>(null);

  // Appeal resolution state
  const [selectedAppeal, setSelectedAppeal] = useState<AppAppeal | null>(null);
  const [appealResponse, setAppealResponse] = useState('');

  useEffect(() => {
    setActiveSubTab(initialSubTab);
  }, [initialSubTab]);

  const q = search.trim().toLowerCase();
  const filteredReports = q
    ? reports.filter(
        (r) =>
          r.appName.toLowerCase().includes(q) ||
          r.reason.toLowerCase().includes(q) ||
          (r.reporterEmail && r.reporterEmail.toLowerCase().includes(q)) ||
          (r.reportedUserEmail && r.reportedUserEmail.toLowerCase().includes(q))
      )
    : reports;

  const filteredAppeals = q
    ? appeals.filter(
        (a) =>
          a.appName.toLowerCase().includes(q) ||
          a.reason.toLowerCase().includes(q) ||
          a.userEmail.toLowerCase().includes(q)
      )
    : appeals;

  const handleUpdateReportStatus = async (reportId: string, status: ReportItem['status']) => {
    setResolving(true);
    try {
      await api.updateReportStatus(reportId, status, resolutionNote || undefined);
      setSelectedReport(null);
      setResolutionNote('');
      setFeedback({ type: 'success', message: `Report status updated to "${status}".` });
      onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'error', message: 'Failed to update report: ' + (err?.message || 'Error') });
    } finally {
      setResolving(false);
    }
  };

  const handleResolveAppeal = async (appealId: string, status: 'approved' | 'rejected') => {
    if (!appealResponse.trim()) {
      setAppealError('Please provide an administrative response note for the user appeal.');
      return;
    }
    setAppealError(null);
    setResolving(true);
    try {
      await api.resolveAppeal(appealId, status, appealResponse.trim());
      setSelectedAppeal(null);
      setAppealResponse('');
      setFeedback({ type: 'success', message: `Appeal ${status}. Developer notified.` });
      onRefresh();
    } catch (err: any) {
      setAppealError('Failed to resolve appeal: ' + (err?.message || 'Error'));
    } finally {
      setResolving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
            <Flag className="w-5 h-5 text-rose-400" />
            <span>Moderation Intake & Community Appeals</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Process abuse flags submitted by end-users or automated bots, and adjudicate developer appeals.
          </p>
        </div>

        <div className="flex rounded-xl bg-slate-900 border border-slate-800 p-1 text-xs self-start sm:self-auto">
          <button
            onClick={() => setActiveSubTab('reports')}
            className={`px-3.5 py-1.5 rounded-lg font-medium transition-colors ${
              activeSubTab === 'reports'
                ? 'bg-rose-600 text-white font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Abuse Reports ({reports.length})
          </button>
          <button
            onClick={() => setActiveSubTab('appeals')}
            className={`px-3.5 py-1.5 rounded-lg font-medium transition-colors ${
              activeSubTab === 'appeals'
                ? 'bg-sky-600 text-white font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Developer Appeals ({appeals.length})
          </button>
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

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search ${activeSubTab === 'reports' ? 'reports' : 'appeals'} by app, reason, or email...`}
          className="w-full pl-9 pr-3 py-2 text-xs bg-slate-900 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500/50"
        />
      </div>

      {activeSubTab === 'reports' ? (
        /* Abuse Reports Queue */
        <div className="space-y-4">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/80 text-[11px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-3">Reported App</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">Reporter</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Reported Date</th>
                    <th className="px-4 py-3 text-right">Triage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredReports.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500 text-xs">
                        No abuse reports match the current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredReports.map((rep) => (
                      <tr key={rep.id} className="hover:bg-slate-850/60 transition-colors">
                        <td className="px-4 py-3 font-semibold text-white">
                          <div>{rep.appName}</div>
                          <div className="text-[10px] text-slate-500 font-mono">{rep.appId}</div>
                        </td>

                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded bg-rose-950/80 text-rose-300 border border-rose-900/60 font-medium text-[11px]">
                            {rep.reason}
                          </span>
                          {rep.description && (
                            <p className="text-[11px] text-slate-400 mt-1 max-w-xs truncate">
                              {rep.description}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3 text-slate-400 text-[11px]">
                          {rep.reporterEmail || 'Anonymous User'}
                        </td>

                        <td className="px-4 py-3">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${
                              rep.status === 'open'
                                ? 'bg-rose-950 text-rose-300 border border-rose-800/60'
                                : rep.status === 'investigating'
                                ? 'bg-amber-950 text-amber-300 border border-amber-800/60'
                                : rep.status === 'action_required'
                                ? 'bg-purple-950 text-purple-300 border border-purple-800/60'
                                : rep.status === 'resolved'
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/60'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {rep.status.replace('_', ' ')}
                          </span>
                        </td>

                        <td className="px-4 py-3 text-[11px] text-slate-400">
                          {new Date(rep.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                        </td>

                        <td className="px-4 py-3 text-right">
                          {isSuperAdmin ? (
                            <button
                              onClick={() => {
                                setSelectedReport(rep);
                                setResolutionNote(rep.resolutionNote || '');
                              }}
                              className="px-3 py-1 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 transition-colors"
                            >
                              Manage
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500 italic">View only</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* Developer Appeals Queue */
        <div className="space-y-4">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/80 text-[11px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-3">Application</th>
                    <th className="px-4 py-3">Appeal Reason</th>
                    <th className="px-4 py-3">Developer</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Submitted</th>
                    <th className="px-4 py-3 text-right">Adjudicate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredAppeals.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500 text-xs">
                        No developer appeals match the current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredAppeals.map((appeal) => (
                      <tr key={appeal.id} className="hover:bg-slate-850/60 transition-colors">
                        <td className="px-4 py-3 font-semibold text-white">
                          <div>{appeal.appName}</div>
                          <div className="text-[10px] text-slate-500 font-mono">{appeal.appId}</div>
                        </td>

                        <td className="px-4 py-3">
                          <p className="text-slate-200 font-medium text-xs line-clamp-2">
                            {appeal.reason}
                          </p>
                          {appeal.additionalInfo && (
                            <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                              {appeal.additionalInfo}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3 text-slate-400 text-[11px]">
                          {appeal.userEmail}
                        </td>

                        <td className="px-4 py-3">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${
                              appeal.status === 'pending'
                                ? 'bg-amber-950 text-amber-300 border border-amber-800/60'
                                : appeal.status === 'approved'
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/60'
                                : 'bg-rose-950 text-rose-300 border border-rose-800/60'
                            }`}
                          >
                            {appeal.status}
                          </span>
                        </td>

                        <td className="px-4 py-3 text-[11px] text-slate-400">
                          {new Date(appeal.submittedAt || (appeal as any).createdAt || Date.now()).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                        </td>

                        <td className="px-4 py-3 text-right">
                          {isSuperAdmin ? (
                            <button
                              onClick={() => {
                                setSelectedAppeal(appeal);
                                setAppealResponse(appeal.adminResponse || '');
                                setAppealError(null);
                              }}
                              className="px-3 py-1 rounded-lg text-xs font-semibold bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 border border-sky-500/40 transition-colors"
                            >
                              Review Appeal
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500 italic">View only</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Report Triage Modal */}
      {selectedReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in">
          <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden p-6 text-slate-100">
            <h3 className="text-base font-bold text-white">Triage Report for: {selectedReport.appName}</h3>
            <p className="text-xs text-slate-400 mt-1">
              Reason flagged: <span className="text-rose-400 font-semibold">{selectedReport.reason}</span>
            </p>

            {selectedReport.description && (
              <div className="mt-3 p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300">
                &quot;{selectedReport.description}&quot;
              </div>
            )}

            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Resolution & Audit Note
              </label>
              <textarea
                rows={3}
                value={resolutionNote}
                onChange={(e) => setResolutionNote(e.target.value)}
                placeholder="Document action taken or dismissal reason..."
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
              <button
                onClick={() => setSelectedReport(null)}
                className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
              >
                Cancel
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleUpdateReportStatus(selectedReport.id, 'dismissed')}
                  disabled={resolving}
                  className="px-3 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-750 text-slate-300 rounded-xl"
                >
                  Dismiss Report
                </button>
                <button
                  onClick={() => handleUpdateReportStatus(selectedReport.id, 'investigating')}
                  disabled={resolving}
                  className="px-3 py-1.5 text-xs font-semibold bg-amber-600/20 text-amber-300 border border-amber-500/40 rounded-xl"
                >
                  Investigate
                </button>
                <button
                  onClick={() => handleUpdateReportStatus(selectedReport.id, 'resolved')}
                  disabled={resolving}
                  className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-xl"
                >
                  Mark Resolved
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Appeal Adjudication Modal */}
      {selectedAppeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in">
          <div className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden p-6 text-slate-100">
            <h3 className="text-base font-bold text-white">Adjudicate Appeal: {selectedAppeal.appName}</h3>
            <p className="text-xs text-slate-400 mt-1">
              Appellant: <span className="text-sky-400">{selectedAppeal.userEmail}</span>
            </p>

            <div className="mt-3 p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 space-y-1">
              <span className="text-[10px] text-slate-500 uppercase font-bold block">Developer Argument</span>
              <p>{selectedAppeal.reason}</p>
              {selectedAppeal.additionalInfo && (
                <p className="text-slate-400 text-[11px] pt-1 border-t border-slate-850">
                  {selectedAppeal.additionalInfo}
                </p>
              )}
            </div>

            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Official Administrative Response <span className="text-rose-400">*</span>
              </label>
              <textarea
                rows={4}
                value={appealResponse}
                onChange={(e) => {
                  setAppealResponse(e.target.value);
                  if (appealError) setAppealError(null);
                }}
                placeholder="Explain the review decision to the developer..."
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              {appealError && (
                <p className="text-xs text-rose-400 mt-1.5">{appealError}</p>
              )}
            </div>

            <div className="mt-5 flex items-center justify-between">
              <button
                onClick={() => setSelectedAppeal(null)}
                className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
              >
                Close
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleResolveAppeal(selectedAppeal.id, 'rejected')}
                  disabled={resolving}
                  className="px-4 py-2 text-xs font-semibold bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/40 rounded-xl transition-colors"
                >
                  Reject Appeal
                </button>
                <button
                  onClick={() => handleResolveAppeal(selectedAppeal.id, 'approved')}
                  disabled={resolving}
                  className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl shadow-sm transition-colors"
                >
                  Approve Appeal & Restore App
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
