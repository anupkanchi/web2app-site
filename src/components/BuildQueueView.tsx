import React, { useState, useEffect, useRef } from 'react';
import {
  Cpu,
  CheckCircle2,
  AlertCircle,
  Clock,
  Download,
  Terminal,
  Copy,
  Check,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  ShieldAlert,
  Smartphone,
  Apple,
  Layers,
  ArrowLeft,
  FileCode,
} from 'lucide-react';
import { BuildJob, BuildLogItem, AppProject } from '../types';
import { api } from '../lib/api';
import { downloadBuildArtifact } from '../lib/packageDownloader';

interface BuildQueueViewProps {
  buildId: string;
  onBackToDashboard: () => void;
  onEditProject?: (projectId: string) => void;
}

export const BuildQueueView: React.FC<BuildQueueViewProps> = ({
  buildId,
  onBackToDashboard,
  onEditProject,
}) => {
  const [build, setBuild] = useState<BuildJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [logFilter, setLogFilter] = useState<'all' | 'error' | 'success'>('all');
  const [downloadingArtId, setDownloadingArtId] = useState<string | null>(null);
  const [downloadSuccessId, setDownloadSuccessId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [projectData, setProjectData] = useState<AppProject | null>(null);
  const logContainerRef = useRef<HTMLDivElement>(null);

  const fetchBuild = async () => {
    try {
      const data = await api.getBuild(buildId);
      setBuild(data);
      if (data?.projectId && !projectData) {
        api.getProject(data.projectId).then((p) => setProjectData(p)).catch(() => {});
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadArtifact = async (art: any) => {
    if (!build) return;
    setDownloadingArtId(art.id);
    setDownloadError(null);
    try {
      await downloadBuildArtifact(build, art, projectData || undefined);
      setDownloadSuccessId(art.id);
      setTimeout(() => setDownloadSuccessId(null), 3000);
    } catch (err: any) {
      console.error('Download error:', err);
      setDownloadError(err?.message || 'Failed to download build artifact. Please try again.');
    } finally {
      setDownloadingArtId(null);
    }
  };

  // Scroll page to top on mount so user sees build overview and download buttons
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [buildId]);

  useEffect(() => {
    fetchBuild();
    const interval = setInterval(() => {
      fetchBuild();
    }, 2000);
    return () => clearInterval(interval);
  }, [buildId]);

  // Auto-scroll logs ONLY within the terminal container, never moving the window viewport
  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [build?.logs]);

  const handleCopyLogs = () => {
    if (!build) return;
    const text = (build.logs || [])
      .map((l: any) => {
        if (typeof l === 'string') return l;
        return `[${l.timestamp || ''}] [${(l.level || 'info').toUpperCase()}] ${l.message || ''}`;
      })
      .join('\n');
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const steps = [
    { key: 'queued', label: 'Queued' },
    { key: 'preparing', label: 'Preparing Sandbox' },
    { key: 'downloading_config', label: 'Manifest & Config' },
    { key: 'preparing_assets', label: 'Generating Assets' },
    { key: 'generating_native', label: 'Kotlin / Swift' },
    { key: 'installing_deps', label: 'Gradle Sync' },
    { key: 'compiling', label: 'Compiling Code' },
    { key: 'signing', label: 'Signing Package' },
    { key: 'completed', label: 'Complete' },
  ];

  const getStepIndex = (status: string) => {
    if (status === 'completed') return 8;
    if (status === 'finalizing') return 7;
    if (status === 'signing') return 6;
    if (status === 'compiling') return 5;
    if (status === 'installing_deps') return 4;
    if (status === 'generating_native') return 3;
    if (status === 'preparing_assets') return 2;
    if (status === 'downloading_config') return 1;
    if (status === 'preparing') return 1;
    return 0;
  };

  if (loading && !build) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 text-center">
        <RefreshCw className="w-8 h-8 text-indigo-600 animate-spin mx-auto mb-3" />
        <p className="text-sm text-slate-500">Connecting to build worker cluster...</p>
      </div>
    );
  }

  if (!build) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Build Not Found</h2>
        <p className="text-xs text-slate-500 mt-1">The requested build ID could not be retrieved from the worker queue.</p>
        <button
          onClick={onBackToDashboard}
          className="mt-4 px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white"
        >
          Return to Dashboard
        </button>
      </div>
    );
  }

  const currentStepIdx = getStepIndex(build.status);
  const isFinished = build.status === 'completed';
  const isFailed = build.status === 'failed';

  const logsList = build.logs || [];
  const filteredLogs = logsList.filter((l: any) => {
    if (!l) return false;
    const level = typeof l === 'string' ? 'info' : l.level || 'info';
    if (logFilter === 'error') return level === 'error';
    if (logFilter === 'success') return level === 'success';
    return true;
  });

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <button
            onClick={onBackToDashboard}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white flex items-center gap-1 mb-2 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
          </button>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{build.appName}</h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold uppercase bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              v{build.version}
            </span>
            <span
              className={`text-xs px-2.5 py-0.5 rounded-full font-semibold uppercase ${
                isFinished
                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800'
                  : isFailed
                  ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400'
                  : 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 animate-pulse'
              }`}
            >
              {build.status.replace('_', ' ')}
            </span>
          </div>
          <div className="text-xs text-slate-400 mt-1 flex items-center gap-3">
            <span>Job ID: {build.id}</span>
            <span>•</span>
            <span className="capitalize">Target: {build.platform}</span>
            <span>•</span>
            <span>Started: {new Date(build.startedAt).toLocaleTimeString()}</span>
            {build.durationSeconds && (
              <>
                <span>•</span>
                <span>Duration: {build.durationSeconds}s</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onEditProject && (
            <button
              onClick={() => onEditProject(build.projectId)}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Edit App Config
            </button>
          )}
        </div>
      </div>

      {/* Progress & Stepper Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <span className="font-bold text-sm text-slate-900 dark:text-white">Build Pipeline Execution</span>
          </div>
          <span className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400">
            {build.progress}%
          </span>
        </div>

        {/* Progress Bar */}
        <div className="w-full bg-slate-100 dark:bg-slate-800 h-2.5 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-500 ${
              isFailed
                ? 'bg-rose-500'
                : isFinished
                ? 'bg-emerald-500'
                : 'bg-indigo-600 bg-gradient-to-r from-indigo-500 to-sky-500'
            }`}
            style={{ width: `${build.progress}%` }}
          />
        </div>

        {/* Current status banner */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            {!isFinished && !isFailed ? (
              <RefreshCw className="w-4 h-4 text-indigo-600 animate-spin" />
            ) : isFinished ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600" />
            )}
            <span className="font-medium">{build.currentStepText}</span>
          </div>
          <span className="text-slate-400 text-[11px] font-mono">
            {isFinished ? 'Completed successfully' : isFailed ? 'Failed' : 'Running...'}
          </span>
        </div>

        {/* Mini Stepper Flow */}
        <div className="overflow-x-auto pt-2">
          <div className="flex items-center justify-between min-w-[650px] gap-2">
            {steps.map((step, idx) => {
              const isPast = currentStepIdx > idx;
              const isCurrent = currentStepIdx === idx && !isFinished;
              const isDone = isFinished || isPast;

              return (
                <div key={step.key} className="flex flex-col items-center flex-1 text-center">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      isDone
                        ? 'bg-emerald-500 text-white'
                        : isCurrent
                        ? 'bg-indigo-600 text-white ring-4 ring-indigo-100 dark:ring-indigo-950 animate-pulse'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400'
                    }`}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                  </div>
                  <span className="text-[10px] font-medium text-slate-600 dark:text-slate-400 mt-1.5 whitespace-nowrap">
                    {step.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Artifacts Download Cards (when completed) */}
      {isFinished && build.artifacts && build.artifacts.length > 0 && (
        <div className="bg-gradient-to-br from-emerald-50/70 to-teal-50/70 dark:from-emerald-950/20 dark:to-teal-950/20 rounded-2xl p-6 border border-emerald-200 dark:border-emerald-900/60 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-base text-emerald-900 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span>Build Artifacts Ready for Download</span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Install directly on mobile devices or submit packages to application marketplaces.
              </p>
            </div>
          </div>

          {downloadError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{downloadError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {build.artifacts.map((art) => (
              <div
                key={art.id}
                className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-slate-800 shadow-xs flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center gap-2 mb-1.5">
                    {art.type === 'apk' || art.type === 'aab' ? (
                      <Smartphone className="w-4 h-4 text-emerald-600" />
                    ) : art.type === 'ios_project' || art.type === 'ipa' ? (
                      <Apple className="w-4 h-4 text-slate-700 dark:text-white" />
                    ) : (
                      <FileCode className="w-4 h-4 text-indigo-600" />
                    )}
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{art.name}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono">
                    Size: {(art.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                  </div>
                  {art.checksumSha256 && (
                    <div className="text-[10px] text-slate-400 truncate mt-1 font-mono">
                      SHA256: {art.checksumSha256.substring(0, 16)}...
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleDownloadArtifact(art)}
                  disabled={downloadingArtId === art.id}
                  className="mt-3 w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-semibold text-center transition-all flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-75 cursor-pointer"
                >
                  {downloadingArtId === art.id ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Generating {art.type.toUpperCase()}...</span>
                    </>
                  ) : downloadSuccessId === art.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-white" />
                      <span>Downloaded!</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      <span>Download {art.type.toUpperCase()}</span>
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Terminal Build Logs Section */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
        {/* Terminal Title Bar */}
        <div className="px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-mono text-slate-300">
            <Terminal className="w-4 h-4 text-indigo-400" />
            <span>worker-cluster-04 : pipeline.log</span>
          </div>

          <div className="flex items-center gap-3">
            {/* Filter buttons */}
            <div className="flex items-center gap-1 text-[11px]">
              <button
                onClick={() => setLogFilter('all')}
                className={`px-2 py-0.5 rounded ${logFilter === 'all' ? 'bg-slate-800 text-white' : 'text-slate-400'}`}
              >
                All
              </button>
              <button
                onClick={() => setLogFilter('success')}
                className={`px-2 py-0.5 rounded ${logFilter === 'success' ? 'bg-slate-800 text-emerald-400' : 'text-slate-400'}`}
              >
                Success
              </button>
              <button
                onClick={() => setLogFilter('error')}
                className={`px-2 py-0.5 rounded ${logFilter === 'error' ? 'bg-slate-800 text-rose-400' : 'text-slate-400'}`}
              >
                Errors
              </button>
            </div>

            <button
              onClick={handleCopyLogs}
              className="p-1.5 rounded bg-slate-800 text-slate-300 hover:text-white transition-colors flex items-center gap-1 text-[11px]"
              title="Copy all logs"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {/* Log Lines Display */}
        <div ref={logContainerRef} className="p-4 font-mono text-xs max-h-96 overflow-y-auto space-y-1.5 text-slate-300">
          {filteredLogs.map((rawLog: any, index: number) => {
            const message = typeof rawLog === 'string' ? rawLog : rawLog?.message || '';
            const level = typeof rawLog === 'string' ? 'info' : rawLog?.level || 'info';
            let time = '';
            if (rawLog?.timestamp) {
              try {
                time = new Date(rawLog.timestamp).toLocaleTimeString();
              } catch {
                time = '';
              }
            }

            let color = 'text-slate-300';
            if (level === 'success') color = 'text-emerald-400';
            if (level === 'warn') color = 'text-amber-400';
            if (level === 'error') color = 'text-rose-400';

            return (
              <div key={index} className="flex items-start gap-2.5 leading-relaxed">
                {time && (
                  <span className="text-slate-600 select-none text-[10px] shrink-0 pt-0.5">
                    {time}
                  </span>
                )}
                <span className={`uppercase text-[10px] px-1 py-0.2 rounded font-bold shrink-0 ${
                  level === 'success' ? 'bg-emerald-950 text-emerald-400' :
                  level === 'error' ? 'bg-rose-950 text-rose-400' :
                  level === 'warn' ? 'bg-amber-950 text-amber-400' : 'bg-slate-900 text-slate-400'
                }`}>
                  {level}
                </span>
                <span className={`break-all ${color}`}>{message}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
