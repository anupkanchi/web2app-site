import React from 'react';
import {
  LayoutDashboard,
  ShieldAlert,
  Users,
  Layers,
  Flag,
  RotateCcw,
  Cpu,
  FileText,
  Settings,
  Megaphone,
  Lock,
  History,
  UserCheck,
  Activity,
  ChevronRight,
  X,
} from 'lucide-react';

export type AdminTab =
  | 'overview'
  | 'review'
  | 'users'
  | 'apps'
  | 'reports'
  | 'appeals'
  | 'builds'
  | 'content'
  | 'settings'
  | 'announcements'
  | 'security'
  | 'audit'
  | 'admins'
  | 'health';

interface AdminSidebarProps {
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  pendingReviewCount?: number;
  openReportsCount?: number;
  pendingAppealsCount?: number;
  isSuperAdmin?: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  activeTab,
  onSelectTab,
  pendingReviewCount = 0,
  openReportsCount = 0,
  pendingAppealsCount = 0,
  isSuperAdmin = true,
  mobileOpen = false,
  onCloseMobile,
}) => {
  const navSections = [
    {
      group: 'Core Operations',
      items: [
        { id: 'overview' as AdminTab, label: 'Dashboard', icon: LayoutDashboard },
        {
          id: 'review' as AdminTab,
          label: 'App Review',
          icon: ShieldAlert,
          badge: pendingReviewCount > 0 ? pendingReviewCount : undefined,
          badgeColor: 'bg-amber-500 text-slate-950 font-bold',
        },
        { id: 'users' as AdminTab, label: 'User Management', icon: Users },
        { id: 'apps' as AdminTab, label: 'All Applications', icon: Layers },
      ],
    },
    {
      group: 'Moderation & Safety',
      items: [
        {
          id: 'reports' as AdminTab,
          label: 'Reported Content',
          icon: Flag,
          badge: openReportsCount > 0 ? openReportsCount : undefined,
          badgeColor: 'bg-rose-500 text-white font-bold',
        },
        {
          id: 'appeals' as AdminTab,
          label: 'User Appeals',
          icon: RotateCcw,
          badge: pendingAppealsCount > 0 ? pendingAppealsCount : undefined,
          badgeColor: 'bg-sky-500 text-white font-bold',
        },
        ...(isSuperAdmin
          ? [{ id: 'security' as AdminTab, label: 'Security Events', icon: Lock }]
          : []),
      ],
    },
    {
      group: 'Platform Services',
      items: [
        { id: 'builds' as AdminTab, label: 'Build Pipeline', icon: Cpu },
        ...(isSuperAdmin
          ? [
              { id: 'content' as AdminTab, label: 'Website CMS', icon: FileText },
              { id: 'announcements' as AdminTab, label: 'Announcements', icon: Megaphone },
              { id: 'settings' as AdminTab, label: 'Platform Settings', icon: Settings },
            ]
          : []),
      ],
    },
    {
      group: 'Governance & Logs',
      items: [
        ...(isSuperAdmin
          ? [
              { id: 'audit' as AdminTab, label: 'Audit Logs', icon: History },
              { id: 'admins' as AdminTab, label: 'Administrator Accounts', icon: UserCheck },
            ]
          : []),
        { id: 'health' as AdminTab, label: 'System Health', icon: Activity },
      ],
    },
  ];

  const sidebarContent = (
    <div className="space-y-6">
      {navSections.map((section, sIdx) => (
        <div key={sIdx} className="space-y-1.5">
          <div className="px-3 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
            {section.group}
          </div>
          <div className="space-y-0.5">
            {section.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  id={`admin-nav-${item.id}`}
                  onClick={() => {
                    onSelectTab(item.id);
                    onCloseMobile?.();
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold shadow-xs'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className={`w-4 h-4 ${isActive ? 'text-amber-400' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </div>

                  {item.badge !== undefined ? (
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${item.badgeColor || 'bg-slate-800 text-slate-300'}`}>
                      {item.badge}
                    </span>
                  ) : (
                    isActive && <ChevronRight className="w-3.5 h-3.5 text-amber-400/60" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  const sidebarFooter = (
    <div className="mt-8 pt-4 border-t border-slate-800/80 px-2">
      <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 text-[11px] text-slate-400 space-y-1">
        <div className="flex items-center justify-between text-slate-300 font-medium">
          <span>Admin Guard</span>
          <span className="text-[10px] text-emerald-400">ACTIVE</span>
        </div>
        <p className="text-[10px] text-slate-500 leading-normal">
          Every state mutation is recorded in append-only audit storage.
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden md:flex w-64 shrink-0 bg-slate-900 border-r border-slate-800 p-4 min-h-[calc(100vh-4rem)] flex-col justify-between">
        {sidebarContent}
        {sidebarFooter}
      </aside>

      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex bg-slate-950/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMobile?.();
          }}
        >
          <aside className="w-72 max-w-[85vw] h-full bg-slate-900 border-r border-slate-800 p-4 overflow-y-auto flex flex-col justify-between shadow-2xl">
            <div>
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Admin Navigation
                </span>
                <button
                  type="button"
                  onClick={onCloseMobile}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {sidebarContent}
            </div>
            {sidebarFooter}
          </aside>
        </div>
      )}
    </>
  );
};
