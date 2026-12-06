import React, { useState, useEffect } from 'react';
import {
  AdminStats,
  AppProject,
  BuildJob,
  UserProfile,
  ReportItem,
  AppAppeal,
  AuditLog,
  SecurityEvent,
  PlatformSettings,
  Announcement,
  WebsiteContent,
} from '../types';
import { api } from '../lib/api';
import { AdminHeader } from './admin/AdminHeader';
import { AdminSidebar, AdminTab } from './admin/AdminSidebar';
import { AdminDashboardTab } from './admin/AdminDashboardTab';
import { AdminReviewTab } from './admin/AdminReviewTab';
import { AdminUsersTab } from './admin/AdminUsersTab';
import { AdminAppsTab } from './admin/AdminAppsTab';
import { AdminReportsTab } from './admin/AdminReportsTab';
import { AdminBuildsTab } from './admin/AdminBuildsTab';
import { AdminContentTab } from './admin/AdminContentTab';
import { AdminSettingsTab } from './admin/AdminSettingsTab';
import { AdminAnnouncementsTab } from './admin/AdminAnnouncementsTab';
import { AdminSecurityTab } from './admin/AdminSecurityTab';
import { AdminAuditTab } from './admin/AdminAuditTab';
import { AdminAdminsTab } from './admin/AdminAdminsTab';
import { AdminHealthTab } from './admin/AdminHealthTab';

interface AdminPanelViewProps {
  currentUser: UserProfile | null;
  onBackToDashboard: () => void;
  onPreviewApp?: (app: AppProject) => void;
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({ currentUser, onBackToDashboard, onPreviewApp }) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [focusedReviewAppId, setFocusedReviewAppId] = useState<string | null>(null);

  // Platform Data Repositories
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<(UserProfile & { appCount: number; buildCount: number })[]>([]);
  const [projects, setProjects] = useState<AppProject[]>([]);
  const [builds, setBuilds] = useState<BuildJob[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [appeals, setAppeals] = useState<AppAppeal[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEvent[]>([]);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [content, setContent] = useState<WebsiteContent | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  const isSuperAdmin =
    currentUser?.role === 'super_admin' &&
    (currentUser?.email || '').trim().toLowerCase() === 'anupkanchi@gmail.com';

  const SUPER_ADMIN_ONLY_TABS: AdminTab[] = [
    'content',
    'settings',
    'announcements',
    'security',
    'audit',
    'admins',
  ];

  const handleSelectTab = (tab: AdminTab) => {
    if (!isSuperAdmin && SUPER_ADMIN_ONLY_TABS.includes(tab)) {
      setActiveTab('overview');
      return;
    }
    setActiveTab(tab);
  };

  useEffect(() => {
    if (!isSuperAdmin && SUPER_ADMIN_ONLY_TABS.includes(activeTab)) {
      setActiveTab('overview');
    }
  }, [isSuperAdmin, activeTab]);

  const loadAllAdminData = async () => {
    try {
      const [
        dashStats,
        userList,
        appList,
        buildList,
        reportList,
        appealList,
        logsList,
        secList,
        settData,
        cmsData,
        annList,
      ] = await Promise.all([
        api.getAdminDashboard().catch(() => null),
        api.getAdminUsers().catch(() => []),
        api.getAdminApps().catch(() => []),
        api.getAdminBuilds().catch(() => []),
        api.getAdminReports().catch(() => []),
        api.getAdminAppeals().catch(() => []),
        isSuperAdmin ? api.getAdminAuditLogs().catch(() => []) : Promise.resolve([]),
        isSuperAdmin ? api.getAdminSecurityEvents().catch(() => []) : Promise.resolve([]),
        api.getAdminSettings().catch(() => null),
        api.getAdminContent().catch(() => null),
        api.getAdminAnnouncements().catch(() => []),
      ]);

      if (dashStats) setStats(dashStats);
      setUsers(userList);
      setProjects(appList);
      setBuilds(buildList);
      setReports(reportList);
      setAppeals(appealList);
      setAuditLogs(logsList);
      setSecurityEvents(secList);
      if (settData) setSettings(settData);
      if (cmsData) setContent(cmsData);
      setAnnouncements(annList);
    } catch {
      // ignore
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAllAdminData();
    const interval = setInterval(loadAllAdminData, 15000);
    return () => clearInterval(interval);
  }, [currentUser?.id, isSuperAdmin]);

  const handleManualRefresh = () => {
    setRefreshing(true);
    loadAllAdminData();
  };

  const pendingReviewCount = projects.filter(
    (p) => p.reviewStatus === 'pending_review' || p.reviewStatus === 'changes_required'
  ).length;

  const openReportsCount = reports.filter(
    (r) => r.status === 'open' || r.status === 'action_required'
  ).length;

  const pendingAppealsCount = appeals.filter((a) => a.status === 'pending').length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col selection:bg-amber-500 selection:text-slate-950 font-sans">
      {/* Universal Admin Navigation Header */}
      <AdminHeader
        currentUser={currentUser}
        onBackToApp={onBackToDashboard}
        onRefresh={handleManualRefresh}
        isRefreshing={refreshing}
        onNavigateTab={handleSelectTab}
        onToggleSidebar={() => setMobileSidebarOpen((v) => !v)}
      />

      {/* Main Workspace Layout */}
      <div className="flex-1 flex overflow-hidden">
        {/* Sidebar Nav */}
        <AdminSidebar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          pendingReviewCount={pendingReviewCount}
          openReportsCount={openReportsCount}
          pendingAppealsCount={pendingAppealsCount}
          isSuperAdmin={isSuperAdmin}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        {/* Dynamic Center Canvas */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-950">
          <div className="max-w-7xl mx-auto">
            {loading && !stats ? (
              <div className="flex flex-col items-center justify-center py-24 text-slate-400 space-y-3">
                <span className="w-6 h-6 border-2 border-amber-400/40 border-t-amber-400 rounded-full animate-spin" />
                <p className="text-xs font-medium">Synchronizing Administrator Telemetry...</p>
              </div>
            ) : (
              <>
                {activeTab === 'overview' && (
                  <AdminDashboardTab
                    stats={stats}
                    projects={projects}
                    reports={reports}
                    auditLogs={auditLogs}
                    isSuperAdmin={isSuperAdmin}
                    onNavigateTab={handleSelectTab}
                  />
                )}

                {activeTab === 'review' && (
                  <AdminReviewTab
                    projects={projects}
                    onRefresh={handleManualRefresh}
                    focusedAppId={focusedReviewAppId}
                    isSuperAdmin={isSuperAdmin}
                    currentUserId={currentUser?.id}
                    currentUserEmail={currentUser?.email}
                  />
                )}

                {activeTab === 'users' && (
                  <AdminUsersTab
                    users={users}
                    onRefresh={handleManualRefresh}
                    isSuperAdmin={isSuperAdmin}
                    currentUserRole={currentUser?.role}
                    currentUserId={currentUser?.id}
                    currentUserEmail={currentUser?.email}
                  />
                )}

                {activeTab === 'apps' && (
                  <AdminAppsTab
                    apps={projects}
                    onRefresh={handleManualRefresh}
                    onPreviewApp={onPreviewApp}
                    isSuperAdmin={isSuperAdmin}
                    currentUserId={currentUser?.id}
                    currentUserEmail={currentUser?.email}
                    onOpenReview={(app) => {
                      setFocusedReviewAppId(app.id);
                      handleSelectTab('review');
                    }}
                  />
                )}

                {(activeTab === 'reports' || activeTab === 'appeals') && (
                  <AdminReportsTab
                    reports={reports}
                    appeals={appeals}
                    isSuperAdmin={isSuperAdmin}
                    initialSubTab={activeTab === 'appeals' ? 'appeals' : 'reports'}
                    onRefresh={handleManualRefresh}
                  />
                )}

                {activeTab === 'builds' && (
                  <AdminBuildsTab
                    builds={builds}
                    isSuperAdmin={isSuperAdmin}
                    onRefresh={handleManualRefresh}
                  />
                )}

                {activeTab === 'content' && isSuperAdmin && (
                  <AdminContentTab
                    content={content}
                    onRefresh={handleManualRefresh}
                  />
                )}

                {activeTab === 'settings' && isSuperAdmin && (
                  <AdminSettingsTab
                    settings={settings}
                    onRefresh={handleManualRefresh}
                  />
                )}

                {activeTab === 'announcements' && isSuperAdmin && (
                  <AdminAnnouncementsTab
                    announcements={announcements}
                    onRefresh={handleManualRefresh}
                  />
                )}

                {activeTab === 'security' && isSuperAdmin && (
                  <AdminSecurityTab
                    events={securityEvents}
                    onRefresh={handleManualRefresh}
                  />
                )}

                {activeTab === 'audit' && isSuperAdmin && (
                  <AdminAuditTab
                    auditLogs={auditLogs}
                  />
                )}

                {activeTab === 'admins' && isSuperAdmin && (
                  <AdminAdminsTab
                    currentUser={currentUser}
                    onRefresh={handleManualRefresh}
                  />
                )}

                {activeTab === 'health' && (
                  <AdminHealthTab />
                )}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
