import React, { useState } from 'react';
import {
  Cpu,
  RefreshCw,
  XCircle,
  RotateCcw,
  Download,
  Terminal,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Play,
  Copy,
  Check,
  Search,
} from 'lucide-react';
import { BuildJob } from '../../types';
import { api } from '../../lib/api';
import { downloadBuildArtifact } from '../../lib/packageDownloader';

interface AdminBuildsTabProps {
  builds: BuildJob[];
  isSuperAdmin?: boolean;
  onRefresh: () => void;
}

export const AdminBuildsTab: React.FC<AdminBuildsTabProps> = ({ builds, isSuperAdmin = true, onRefresh }) => {
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedBuildForLogs, setSelectedBuildForLogs] = useState<BuildJob | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [downloadingBuildId, setDownloadingBuildId] = useState<string | null>(null);

  const filteredBuilds = builds.filter((b) => {
    if (statusFilter !== 'all' && b.status !== statusFilter) return false;
    return true;
  });

  const handleCancel = async (buildId: string) => {
    setCancelling(true);
    try {
      await api.cancelAdminBuild(buildId, 'Forcibly cancelled by administrator');
      setFeedback({ type: 'success', message: 'Build process terminated by administrator.' });
      onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'error', message: 'Failed to cancel build: ' + err.message });
    } finally {
      setCancelling(false);
    }
  };

  const handleRetry = async (buildId: string) => {
    try {
      await api.retryAdminBuild(buildId);
      setFeedback({ type: 'success', message: 'Build restart scheduled on worker cluster.' });
      onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'error', message: 'Failed to restart build: ' + err.message });
    }
  };

  const handleDownloadBuild = async (build: BuildJob) => {
    if (!build.artifacts || build.artifacts.length === 0) return;
    setDownloadingBuildId(build.id);
    try {
      await downloadBuildArtifact(build, build.artifacts[0]);
      setFeedback({ type: 'success', message: `Downloaded ${build.artifacts[0].name}` });
    } catch (err: any) {
      setFeedback({ type: 'error', message: 'Download failed: ' + (err.message || 'Error') });
    } finally {
      setDownloadingBuildId(null);
    }
  };

  const handleCopyAllLogs = () => {
    if (!selectedBuildForLogs?.logs) return;
    const text = selectedBuildForLogs.logs
      .map((l: any) => {
        if (typeof l === 'string') return l;
        return `[${l.timestamp || ''}] [${(l.level || 'info').toUpperCase()}] ${l.message || ''}`;
      })
      .join('\n');
    navigator.clipboard.writeText(text);
    setCopiedLogs(true);
    setTimeout(() => setCopiedLogs(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
            <Cpu className="w-5 h-5 text-purple-400" />
            <span>Build Pipeline & Worker Orchestration</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Supervise asynchronous Gradle and Xcode compilation pipelines, inspect worker output logs, and manage queues.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-xl text-white focus:outline-none"
          >
            <option value="all">All States</option>
            <option value="building">Active / In-Progress</option>
            <option value="queued">Queued</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/80 border-rose-500/40 text-rose-200'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-white text-xs px-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Builds Table */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/80 text-[11px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">Build ID / App</th>
                <th className="px-4 py-3">Target Platform</th>
                <th className="px-4 py-3">Artifact Format</th>
                <th className="px-4 py-3">Progress / State</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Submitted</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredBuilds.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500 text-xs">
                    No build jobs match the active filter.
                  </td>
                </tr>
              ) : (
                filteredBuilds.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-850/60 transition-colors">
                    <td className="px-4 py-3 font-semibold text-white">
                      <div>{b.appName}</div>
                      <div className="text-[10px] text-slate-500 font-mono">{b.id}</div>
                    </td>

                    <td className="px-4 py-3">
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                        {b.platform}
                      </span>
                    </td>

                    <td className="px-4 py-3 font-mono text-purple-300">
                      {b.format.toUpperCase()}
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {b.status !== 'completed' && b.status !== 'failed' && b.status !== 'queued' && (
                          <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin shrink-0" />
                        )}
                        {b.status === 'completed' && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        )}
                        {b.status === 'failed' && (
                          <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        )}
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider ${
                            b.status === 'completed'
                              ? 'text-emerald-400'
                              : b.status === 'failed'
                              ? 'text-rose-400'
                              : b.status === 'queued'
                              ? 'text-sky-400'
                              : 'text-amber-400'
                          }`}
                        >
                          {b.status} ({b.progress}%)
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3 font-mono text-slate-400">
                      {b.durationSeconds ? `${b.durationSeconds}s` : '—'}
                    </td>

                    <td className="px-4 py-3 text-[11px] text-slate-400 whitespace-nowrap">
                      {new Date(b.startedAt || (b as any).createdAt || Date.now()).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>

                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          id={`view-logs-btn-${b.id}`}
                          onClick={() => setSelectedBuildForLogs(b)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                          title="View Live Worker Logs"
                        >
                          <Terminal className="w-3.5 h-3.5" />
                        </button>

                        {isSuperAdmin && b.status !== 'completed' && b.status !== 'failed' ? (
                          <button
                            onClick={() => handleCancel(b.id)}
                            disabled={cancelling}
                            className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-950/40 transition-colors"
                            title="Forcibly Cancel Build"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        ) : null}

                        {isSuperAdmin && b.status === 'failed' && (
                          <button
                            onClick={() => handleRetry(b.id)}
                            className="p-1.5 rounded-lg text-amber-400 hover:bg-amber-950/40 transition-colors"
                            title="Re-enqueue Build"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {b.status === 'completed' && b.artifacts && b.artifacts.length > 0 && (
                          <button
                            onClick={() => handleDownloadBuild(b)}
                            disabled={downloadingBuildId === b.id}
                            className="p-1.5 rounded-lg text-emerald-400 hover:bg-emerald-950/40 transition-colors disabled:opacity-50"
                            title={`Download ${b.artifacts[0].name} (${((b.artifacts[0].sizeBytes || 0) / (1024 * 1024)).toFixed(1)} MB)`}
                          >
                            {downloadingBuildId === b.id ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Build Logs Drawer */}
      {selectedBuildForLogs && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-slate-950/80 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-2xl h-full bg-slate-950 border-l border-slate-800 p-6 overflow-y-auto space-y-4 text-slate-100 font-mono shadow-2xl flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800 font-sans">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-purple-400" />
                  <h3 className="text-sm font-bold text-white">Worker Logs: {selectedBuildForLogs.appName}</h3>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                    {selectedBuildForLogs.id}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCopyAllLogs}
                    className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-300 text-xs flex items-center gap-1 transition-colors"
                    title="Copy all logs"
                  >
                    {copiedLogs ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLogs ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    onClick={() => {
                      setSelectedBuildForLogs(null);
                      setLogSearch('');
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Log Search Filter */}
              <div className="relative font-sans">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Filter log lines (e.g. error, gradle, apk, success)..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-purple-500 font-mono"
                />
              </div>

              {/* Logs Terminal Box */}
              <div className="p-4 rounded-xl bg-black border border-slate-850 text-xs text-slate-300 font-mono space-y-1.5 max-h-[65vh] overflow-y-auto">
                {selectedBuildForLogs.logs && selectedBuildForLogs.logs.length > 0 ? (
                  selectedBuildForLogs.logs
                    .filter((l: any) => {
                      if (!logSearch.trim()) return true;
                      const msg = typeof l === 'string' ? l : l?.message || '';
                      return msg.toLowerCase().includes(logSearch.toLowerCase());
                    })
                    .map((rawLine: any, idx: number) => {
                      let msg = '';
                      let level = 'info';
                      let time = '';

                      if (typeof rawLine === 'string') {
                        msg = rawLine;
                        if (rawLine.includes('ERROR')) level = 'error';
                        else if (rawLine.includes('SUCCESS')) level = 'success';
                        else if (rawLine.includes('WARN')) level = 'warn';
                      } else if (rawLine && typeof rawLine === 'object') {
                        msg = rawLine.message || JSON.stringify(rawLine);
                        level = rawLine.level || 'info';
                        if (rawLine.timestamp) {
                          try {
                            time = new Date(rawLine.timestamp).toLocaleTimeString();
                          } catch {
                            time = '';
                          }
                        }
                      }

                      const colorClass =
                        level === 'error' || msg.includes('ERROR')
                          ? 'text-rose-400'
                          : level === 'success' || msg.includes('SUCCESS')
                          ? 'text-emerald-400'
                          : level === 'warn' || msg.includes('WARN')
                          ? 'text-amber-400'
                          : msg.includes('[BUILD]')
                          ? 'text-purple-400'
                          : 'text-slate-300';

                      return (
                        <div
                          key={idx}
                          className={`flex items-start gap-2 text-[11px] leading-relaxed ${colorClass}`}
                        >
                          {time && (
                            <span className="text-slate-600 text-[10px] shrink-0 font-sans select-none">
                              [{time}]
                            </span>
                          )}
                          <span className="text-slate-600 select-none">›</span>
                          <span className="break-all">{msg}</span>
                        </div>
                      );
                    })
                ) : (
                  <div className="text-slate-500">No output lines emitted yet.</div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-850 flex items-center justify-between font-sans text-xs">
              <span className="text-slate-400">
                Worker Status:{' '}
                <span className="font-bold text-white uppercase">{selectedBuildForLogs.status}</span>
              </span>
              <button
                onClick={() => {
                  setSelectedBuildForLogs(null);
                  setLogSearch('');
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-850 hover:bg-slate-800 text-slate-300"
              >
                Close Logs
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

