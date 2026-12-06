import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  ShieldCheck,
  Activity,
  ArrowLeft,
  RefreshCw,
  User,
  Layers,
  Cpu,
  FileText,
  X,
  ExternalLink,
  Menu,
} from 'lucide-react';
import { UserProfile } from '../../types';
import { api } from '../../lib/api';

interface AdminHeaderProps {
  currentUser: UserProfile | null;
  onBackToApp: () => void;
  onRefresh: () => void;
  isRefreshing?: boolean;
  onNavigateTab?: (tab: any) => void;
  onToggleSidebar?: () => void;
}

export const AdminHeader: React.FC<AdminHeaderProps> = ({
  currentUser,
  onBackToApp,
  onRefresh,
  isRefreshing = false,
  onNavigateTab,
  onToggleSidebar,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ type: string; id: string; title: string; subtitle: string }[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const results = await api.adminGlobalSearch(searchQuery.trim());
        setSearchResults(results);
        setShowResults(true);
      } catch {
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowResults(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectResult = (item: { type: string; id: string }) => {
    setShowResults(false);
    setSearchQuery('');
    if (!onNavigateTab) return;

    if (item.type === 'User') onNavigateTab('users');
    else if (item.type === 'App') onNavigateTab('apps');
    else if (item.type === 'Build') onNavigateTab('builds');
    else if (item.type === 'Report') onNavigateTab('reports');
  };

  return (
    <header className="sticky top-0 z-40 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 text-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Left: Branding & Back Button */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {onToggleSidebar && (
            <button
              type="button"
              id="admin-mobile-sidebar-toggle"
              onClick={onToggleSidebar}
              className="md:hidden p-2 rounded-xl text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-750 border border-slate-700/60 cursor-pointer"
              aria-label="Toggle admin navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
          <button
            id="admin-back-to-app-btn"
            onClick={onBackToApp}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-750 transition-colors border border-slate-700/60"
            title="Return to user platform"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Exit to Studio</span>
          </button>

          <div className="h-6 w-px bg-slate-800 hidden sm:block" />

          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shadow-xs">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-sm text-white tracking-tight">Web2App</span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 uppercase tracking-wider">
                  Admin Console
                </span>
              </div>
              <p className="text-[10px] text-slate-400 hidden sm:block leading-none mt-0.5">
                Role-Enforced Operations & Moderation
              </p>
            </div>
          </div>
        </div>

        {/* Center: Global Search Bar */}
        <div className="flex-1 max-w-md relative" ref={searchRef}>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              id="admin-global-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => searchQuery.trim() && setShowResults(true)}
              placeholder="Search user email, app name, package ID, build..."
              className="w-full pl-9 pr-8 py-2 rounded-xl text-xs bg-slate-950 border border-slate-800 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500/50 transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2.5 text-slate-500 hover:text-slate-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Search Dropdown */}
          {showResults && (
            <div className="absolute left-0 right-0 mt-2 bg-slate-900 border border-slate-800 rounded-xl shadow-2xl overflow-hidden z-50 animate-in fade-in slide-in-from-top-2">
              <div className="p-2 border-b border-slate-800/80 text-[11px] font-semibold text-slate-400 flex items-center justify-between">
                <span>Search Results</span>
                {isSearching && <RefreshCw className="w-3 h-3 animate-spin text-amber-400" />}
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/50">
                {searchResults.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">
                    {isSearching ? 'Querying system index...' : 'No matching records found'}
                  </div>
                ) : (
                  searchResults.map((item, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleSelectResult(item)}
                      className="w-full px-3 py-2.5 text-left hover:bg-slate-800/80 transition-colors flex items-start gap-2.5 group"
                    >
                      <span className="mt-0.5 p-1 rounded bg-slate-800 text-slate-400 group-hover:text-amber-400">
                        {item.type === 'User' && <User className="w-3.5 h-3.5" />}
                        {item.type === 'App' && <Layers className="w-3.5 h-3.5" />}
                        {item.type === 'Build' && <Cpu className="w-3.5 h-3.5" />}
                        {item.type === 'Report' && <FileText className="w-3.5 h-3.5" />}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-200 group-hover:text-white truncate">
                            {item.title}
                          </span>
                          <span className="text-[10px] font-mono uppercase px-1.5 py-0.2 rounded bg-slate-800 text-slate-400">
                            {item.type}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate">{item.subtitle}</p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Health, Refresh & Current Admin */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden lg:flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-950/50 border border-emerald-800/50 text-[11px] text-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Systems Normal</span>
          </div>

          <button
            id="admin-refresh-data-btn"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="p-2 rounded-xl text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-750 border border-slate-700/60 transition-colors"
            title="Refresh metrics"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-amber-400' : ''}`} />
          </button>

          {/* Current Admin Profile */}
          <div className="flex items-center gap-2 pl-2 border-l border-slate-800">
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-amber-600 to-amber-500 text-slate-950 flex items-center justify-center font-bold text-xs uppercase shadow-xs">
              {currentUser?.name?.charAt(0) || 'A'}
            </div>
            <div className="hidden md:block text-left">
              <div className="text-xs font-semibold text-white leading-none">
                {currentUser?.name || 'Administrator'}
              </div>
              <div className="text-[10px] text-amber-400 mt-0.5 leading-none font-mono">
                {currentUser?.email || 'anupkanchi@gmail.com'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
