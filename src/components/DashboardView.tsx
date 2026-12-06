import React, { useState } from 'react';
import {
  Plus,
  Search,
  Filter,
  ArrowUpDown,
  Smartphone,
  Apple,
  Layers,
  ExternalLink,
  Edit,
  Play,
  Download,
  Trash2,
  Eye,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Clock,
  Sparkles,
  FileCode,
  RefreshCw,
} from 'lucide-react';
import { AppProject, Platform } from '../types';
import { createProjectZip } from '../lib/projectGenerator';
import { DownloadModal } from './DownloadModal';
import { UpdateVersionModal } from './UpdateVersionModal';

interface DashboardViewProps {
  projects: AppProject[];
  currentUserEmail?: string;
  onNewApp: () => void;
  onEditApp: (project: AppProject) => void;
  onPreviewApp: (project: AppProject) => void;
  onBuildApp: (projectId: string, platform: Platform) => void;
  onDeleteApp: (projectId: string) => void;
  onProjectUpdated?: (project: AppProject) => void;
  onProjectTransferred?: (projectId: string, newOwner: { id: string; name: string; email: string }) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  projects,
  currentUserEmail,
  onNewApp,
  onEditApp,
  onPreviewApp,
  onBuildApp,
  onDeleteApp,
  onProjectUpdated,
  onProjectTransferred,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<'all' | 'android' | 'ios' | 'both'>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'name'>('updated');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedDownloadProject, setSelectedDownloadProject] = useState<AppProject | null>(null);
  const [selectedUpdateProject, setSelectedUpdateProject] = useState<AppProject | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [dashboardNotice, setDashboardNotice] = useState<string | null>(null);

  const filteredProjects = projects
    .filter((p) => {
      const matchesSearch =
        p.appName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.websiteUrl.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.shortDescription && p.shortDescription.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchesPlatform = platformFilter === 'all' || p.targetPlatform === platformFilter || p.targetPlatform === 'both';
      return matchesSearch && matchesPlatform;
    })
    .sort((a, b) => {
      if (sortBy === 'name') {
        return a.appName.localeCompare(b.appName);
      }
      const dateA = new Date(a.lastModified || (a as any).updatedAt || a.createdAt || 0).getTime();
      const dateB = new Date(b.lastModified || (b as any).updatedAt || b.createdAt || 0).getTime();
      return dateB - dateA;
    });

  const handleDownloadZip = async (project: AppProject) => {
    setDashboardError(null);
    try {
      const blob = await createProjectZip(project, project.targetPlatform);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.appName.replace(/[^a-zA-Z0-9]/g, '_')}_native_project.zip`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => window.URL.revokeObjectURL(url), 10000);
      document.body.removeChild(a);
    } catch (err: any) {
      setDashboardError('Failed to generate archive: ' + (err?.message || 'Unknown error'));
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {dashboardError && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{dashboardError}</span>
          </div>
          <button
            type="button"
            onClick={() => setDashboardError(null)}
            className="text-rose-600 hover:underline font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      {dashboardNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{dashboardNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setDashboardNotice(null)}
            className="text-emerald-700 dark:text-emerald-300 hover:underline font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">My Mobile Applications</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Manage your converted websites, inspect build versions, and deploy native packages.
          </p>
        </div>

        <button
          id="dashboard-new-app-btn"
          type="button"
          onClick={onNewApp}
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-md shadow-indigo-600/20 transition-all flex items-center gap-2 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New Mobile App</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Search */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            id="dashboard-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by app name or URL..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
          />
        </div>

        {/* Filter & Sort Controls */}
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto justify-between md:justify-end text-xs">
          {/* Platform Filters */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
            {(['all', 'android', 'ios', 'both'] as const).map((pf) => (
              <button
                key={pf}
                onClick={() => setPlatformFilter(pf)}
                className={`px-3 py-1 rounded-lg font-medium capitalize transition-all ${
                  platformFilter === pf
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                {pf === 'all' ? 'All Platforms' : pf}
              </button>
            ))}
          </div>

          {/* Sort Dropdown */}
          <div className="flex items-center gap-1.5 text-slate-500">
            <ArrowUpDown className="w-3.5 h-3.5" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-transparent text-xs font-medium text-slate-700 dark:text-slate-300 outline-none cursor-pointer"
            >
              <option value="updated">Recently Updated</option>
              <option value="name">Alphabetical</option>
            </select>
          </div>
        </div>
      </div>

      {/* Projects Grid */}
      {filteredProjects.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-12 border border-slate-200 dark:border-slate-800 text-center max-w-lg mx-auto shadow-sm">
          <div className="w-16 h-16 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto mb-4">
            <Smartphone className="w-8 h-8" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">No mobile applications found</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-6">
            {searchQuery || platformFilter !== 'all'
              ? 'No projects match your current filters. Try resetting the search terms.'
              : 'You haven’t created any mobile apps yet. Start by packaging your first website!'}
          </p>
          <button
            onClick={onNewApp}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-md shadow-indigo-600/20 transition-all inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Create Your First App</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProjects.map((proj) => {
            const isReady = proj.status === 'ready' || proj.status === 'build_successful';
            const isBuilding = proj.status === 'building';
            const isFailed = proj.status === 'build_failed';

            return (
              <div
                key={proj.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition-all p-5 flex flex-col justify-between"
              >
                <div>
                  {/* Top Bar: Icon + Status */}
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden flex items-center justify-center shrink-0 shadow-xs">
                        {proj.iconUrl ? (
                          <img src={proj.iconUrl} alt={proj.appName} className="w-full h-full object-cover" />
                        ) : (
                          <Smartphone className="w-6 h-6 text-slate-400" />
                        )}
                      </div>
                      <div>
                        <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate max-w-[180px]">
                          {proj.appName}
                        </h3>
                        <a
                          href={proj.websiteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 truncate max-w-[180px]"
                        >
                          <span className="truncate">{proj.websiteUrl.replace(/^https?:\/\//i, '')}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </div>
                    </div>

                    {/* Status Badges: Review Status & Build Status */}
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {proj.reviewStatus && (
                        <span
                          className={`text-[9px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${
                            proj.reviewStatus === 'approved'
                              ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800'
                              : proj.reviewStatus === 'pending_review'
                              ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-400 border border-amber-300 dark:border-amber-800'
                              : proj.reviewStatus === 'suspended'
                              ? 'bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-400 border border-rose-300 dark:border-rose-800'
                              : 'bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {proj.reviewStatus.replace('_', ' ')}
                        </span>
                      )}

                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase shrink-0 ${
                          isReady
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                            : isBuilding
                            ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 animate-pulse'
                            : isFailed
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {proj.status}
                      </span>
                    </div>
                  </div>

                  {/* Description */}
                  {proj.shortDescription && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mb-3">
                      {proj.shortDescription}
                    </p>
                  )}

                  {/* Badges / Details */}
                  <div className="space-y-1.5 text-[11px] text-slate-500 dark:text-slate-400 border-t border-b border-slate-100 dark:border-slate-800/80 py-2.5 my-3">
                    <div className="flex items-center justify-between">
                      <span>Target Platform</span>
                      <div className="flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300">
                        {proj.targetPlatform === 'both' ? (
                          <>
                            <Smartphone className="w-3 h-3 text-emerald-600" />
                            <Apple className="w-3 h-3 text-slate-800 dark:text-white" />
                            <span>Android &amp; iOS</span>
                          </>
                        ) : proj.targetPlatform === 'android' ? (
                          <>
                            <Smartphone className="w-3 h-3 text-emerald-600" />
                            <span>Android Only</span>
                          </>
                        ) : (
                          <>
                            <Apple className="w-3 h-3 text-slate-800 dark:text-white" />
                            <span>iOS Only</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span>Android Package</span>
                      <span className="font-mono text-[10px] text-slate-600 dark:text-slate-400 truncate max-w-[140px]">
                        {proj.androidConfig.packageName}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span>Updated</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(proj.lastModified || (proj as any).updatedAt || proj.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Bottom Actions */}
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  {/* Primary 3 User Requested Actions: Preview, Download, Update {for new version} */}
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      id={`project-preview-btn-${proj.id}`}
                      onClick={() => onPreviewApp(proj)}
                      className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200/80 dark:border-indigo-800/80 text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs active:scale-95"
                      title="Open Interactive Mobile Simulator (with Exit option)"
                    >
                      <Eye className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>Preview</span>
                    </button>

                    <button
                      type="button"
                      id={`project-download-btn-${proj.id}`}
                      onClick={() => setSelectedDownloadProject(proj)}
                      className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200/80 dark:border-emerald-800/80 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs active:scale-95"
                      title="Download APK, AAB, iOS Xcode, or Source Code"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Download</span>
                    </button>

                    <button
                      type="button"
                      id={`project-update-version-btn-${proj.id}`}
                      onClick={() => setSelectedUpdateProject(proj)}
                      className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200/80 dark:border-amber-800/80 text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs active:scale-95"
                      title="Update for New Version (Bump 1.0.0 → 1.0.1, Release Notes & Rebuild)"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>Update</span>
                    </button>
                  </div>

                  {/* Secondary Actions: Build, Edit, Delete */}
                  <div className="flex items-center justify-between pt-1 text-xs">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onBuildApp(proj.id, proj.targetPlatform)}
                        disabled={proj.reviewStatus === 'suspended' || proj.reviewStatus === 'rejected'}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-medium text-[11px] flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                        title="Trigger Automated Build Worker"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Build</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onEditApp(proj)}
                        className="px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 font-medium text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
                        title="Edit Configuration Settings"
                      >
                        <Edit className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    </div>

                    {confirmDeleteId === proj.id ? (
                      <div className="flex items-center gap-1.5 animate-in fade-in" onClick={(e) => e.stopPropagation()}>
                        <span className="text-[10px] font-semibold text-rose-500">Delete?</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteApp(proj.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold transition-colors cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(null);
                          }}
                          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-[10px] transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(proj.id);
                        }}
                        className="text-[11px] text-slate-400 hover:text-rose-500 flex items-center gap-1 transition-colors cursor-pointer p-1"
                        title="Delete application"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Global Download Modal */}
      {selectedDownloadProject && (
        <DownloadModal
          isOpen={!!selectedDownloadProject}
          project={selectedDownloadProject}
          onClose={() => setSelectedDownloadProject(null)}
        />
      )}

      {/* Global Update for New Version Modal */}
      {selectedUpdateProject && (
        <UpdateVersionModal
          isOpen={!!selectedUpdateProject}
          project={selectedUpdateProject}
          currentUserEmail={currentUserEmail}
          onClose={() => setSelectedUpdateProject(null)}
          onUpdated={(updated) => {
            if (onProjectUpdated) onProjectUpdated(updated);
          }}
          onTransferred={(pid, newOwner) => {
            setDashboardNotice(
              `Ownership of "${selectedUpdateProject.appName}" has been transferred to ${newOwner.name} (${newOwner.email}).`
            );
            if (onProjectTransferred) onProjectTransferred(pid, newOwner);
          }}
          onBuildAndSave={(pid, platform) => {
            onBuildApp(pid, platform);
          }}
        />
      )}
    </div>
  );
};
