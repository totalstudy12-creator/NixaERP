// src/components/Navbar.tsx
import { useState, useCallback, useRef, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Menu,
  Search,
  Bell,
  User,
  Settings,
  LogOut,
  ChevronDown,
  Calendar,
  CheckCircle2,
  Clock,
  Shield,
  Sparkles,
  Command,
  Building2,
  GitBranch,
  RefreshCw,
} from 'lucide-react';

import { useAuthStore } from '../store/auth';
import { useFyStore } from '../store/fyStore';
import { apiClient } from '../api';
import { useNotification } from '../components/NotificationContext';
import { GlobalSearchModal } from './GlobalSearchModal';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

interface NavbarProps {
  onMenuClick?: () => void;
}

interface NotificationItem {
  id: number | string;
  title?: string | null;
  message?: string | null;
  created_at?: string | null;
  read?: boolean;
}

/* ------------------------------------------------------------------ */
/* Navbar                                                              */
/* ------------------------------------------------------------------ */

export function Navbar({ onMenuClick }: NavbarProps) {
  const navigate = useNavigate();
  const { user, setUser, logout } = useAuthStore();
  const { showSuccess, showError } = useNotification();

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [notificationUnreadCount, setNotificationUnreadCount] = useState(0);

  const [isTenantOpen, setIsTenantOpen] = useState(false);
  const [tenantCompanies, setTenantCompanies] = useState<Array<{ id: number; name: string }>>([]);
  const [tenantBranches, setTenantBranches] = useState<Array<{ id: number; name: string; company_id: number }>>([]);
  const [switchingTenant, setSwitchingTenant] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const fyDropdownRef = useRef<HTMLDivElement>(null);
  const tenantRef = useRef<HTMLDivElement>(null);

  const { selectedFy, setSelectedFy, availableFys, fetchFinancialYears } = useFyStore();
  const [isFyOpen, setIsFyOpen] = useState(false);

  useEffect(() => {
    fetchFinancialYears();
  }, [fetchFinancialYears]);

  /* -------------------- Fetch notifications -------------------- */

  const loadNotifications = useCallback(async () => {
    setNotificationsLoading(true);
    try {
      const [inboxResponse, unreadResponse] = await Promise.all([
        apiClient.request('GET', '/notifications?per_page=8'),
        apiClient.request('GET', '/notifications/unread-count'),
      ]);
      const list = Array.isArray(inboxResponse) ? inboxResponse : (inboxResponse as { data?: unknown })?.data;
      const unreadData = (unreadResponse as { data?: { count?: number } })?.data;
      if (Array.isArray(list)) {
        setNotifications(list as NotificationItem[]);
      }
      if (typeof unreadData?.count === 'number') {
        setNotificationUnreadCount(unreadData.count);
      }
    } catch {
      // Fallback silently if notification service is transiently unavailable
    } finally {
      setNotificationsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    const refreshTimer = window.setInterval(() => void loadNotifications(), 60_000);
    return () => window.clearInterval(refreshTimer);
  }, [loadNotifications]);

  /* -------------------- Logout -------------------- */

  const handleLogout = useCallback(async () => {
    setIsLoggingOut(true);
    try {
      await apiClient.logout();
      showSuccess('Logged out', 'You have been successfully logged out.');
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Could not log out. Please try again.';
      showError('Logout failed', message);
    } finally {
      logout();
      setIsLoggingOut(false);
      navigate('/login');
    }
  }, [logout, navigate, showSuccess, showError]);

  /* -------------------- Dropdown toggles -------------------- */

  const toggleDropdown = useCallback(() => {
    setIsDropdownOpen((prev) => !prev);
    setIsNotificationsOpen(false);
    setIsFyOpen(false);
    setIsTenantOpen(false);
  }, []);

  const toggleNotifications = useCallback(() => {
    setIsNotificationsOpen((prev) => !prev);
    setIsDropdownOpen(false);
    setIsFyOpen(false);
    setIsTenantOpen(false);
  }, []);

  const loadTenantOptions = useCallback(async () => {
    try {
      const [coRes, brRes] = await Promise.all([
        apiClient.request('GET', '/companies?all=1'),
        apiClient.request('GET', '/branches?all=1'),
      ]);
      const coList = Array.isArray(coRes) ? coRes : (coRes as { data?: unknown })?.data;
      const brList = Array.isArray(brRes) ? brRes : (brRes as { data?: unknown })?.data;
      if (Array.isArray(coList)) {
        setTenantCompanies(coList as Array<{ id: number; name: string }>);
      }
      if (Array.isArray(brList)) {
        setTenantBranches(brList as Array<{ id: number; name: string; company_id: number }>);
      }
    } catch {
      // Ignore
    }
  }, []);

  const handleSwitchContext = useCallback(
    async (companyId: number | null, branchId: number | null) => {
      setSwitchingTenant(true);
      try {
        const response = await apiClient.switchTenantContext({
          company_id: companyId,
          branch_id: branchId,
        });
        if (response.data?.user) {
          setUser(response.data.user);
          showSuccess(
            'Tenant Context Switched',
            `Now active in: ${response.data.user.active_company_name || 'All Companies'} / ${response.data.user.active_branch_name || 'All Branches'}`
          );
          setIsTenantOpen(false);
          window.location.reload();
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Failed to switch tenant context.';
        showError('Switch Failed', message);
      } finally {
        setSwitchingTenant(false);
      }
    },
    [setUser, showSuccess, showError]
  );

  /* -------------------- Click outside -------------------- */

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (dropdownRef.current && !dropdownRef.current.contains(target)) {
        setIsDropdownOpen(false);
      }
      if (notificationsRef.current && !notificationsRef.current.contains(target)) {
        setIsNotificationsOpen(false);
      }
      if (fyDropdownRef.current && !fyDropdownRef.current.contains(target)) {
        setIsFyOpen(false);
      }
      if (tenantRef.current && !tenantRef.current.contains(target)) {
        setIsTenantOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  /* -------------------- Global Keyboard Shortcut (Ctrl+K) -------------------- */

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchModalOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setIsDropdownOpen(false);
        setIsNotificationsOpen(false);
        setIsFyOpen(false);
        setIsTenantOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  /* -------------------- Derived -------------------- */

  const initials = user?.name
    ? user.name
        .split(' ')
        .map((segment) => segment[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'U';

  const userRole = user?.role_names?.[0] || 'Member';

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-40 h-16 w-full border-b border-slate-800/80 bg-slate-950/95 backdrop-blur-md transition-all">
        <div className="mx-auto flex h-full w-full max-w-[1600px] items-center justify-between gap-3 px-3 sm:px-6">
          {/* Left: Mobile Menu Toggle + Brand */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onMenuClick}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-slate-300 transition hover:bg-slate-800 hover:text-white md:hidden"
              aria-label="Toggle navigation menu"
            >
              <Menu size={18} />
            </button>

            <Link
              to="/dashboard"
              className="group flex items-center gap-3 transition"
              aria-label="Go to dashboard"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-violet-500 text-sm font-black text-white shadow-md shadow-indigo-500/20 transition group-hover:scale-105">
                OS
              </div>
              <div className="hidden text-left sm:block">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold tracking-tight text-white">NixaERP By Sahil</span>
                  <span className="rounded bg-indigo-500/10 px-1.5 py-0.2 text-[9px] font-semibold text-indigo-400 border border-indigo-500/20">
                    Enterprise
                  </span>
                </div>
                <p className="text-[10px] font-medium text-slate-400">Business Management System</p>
              </div>
            </Link>
          </div>

          {/* Center: Command Palette / Working Search Bar */}
          <div className="flex flex-1 items-center justify-center px-2 md:max-w-lg lg:max-w-xl">
            <button
              type="button"
              onClick={() => setIsSearchModalOpen(true)}
              className="group relative flex h-9.5 w-full items-center justify-between rounded-xl border border-slate-800/90 bg-slate-900/60 px-3 text-left text-xs text-slate-400 shadow-inner transition hover:border-slate-700 hover:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              aria-label="Open global search (Ctrl+K)"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Search size={14} className="shrink-0 text-slate-400 group-hover:text-indigo-400 transition" />
                <span className="truncate">Search modules, orders, invoices, customers…</span>
              </div>
              <kbd className="hidden shrink-0 items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-400 sm:flex">
                <Command size={10} /> K
              </kbd>
            </button>
          </div>

          {/* Right: Actions, FY Selector, Notifications, Profile */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Mobile search icon button */}
            <button
              type="button"
              onClick={() => setIsSearchModalOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-800/80 hover:text-white md:hidden"
              aria-label="Search"
            >
              <Search size={16} />
            </button>

            {/* Tenant Context Indicator / Switcher */}
            {user?.can_switch_context ? (
              <div className="relative" ref={tenantRef}>
                <button
                  type="button"
                  onClick={() => {
                    setIsTenantOpen((prev) => !prev);
                    setIsNotificationsOpen(false);
                    setIsDropdownOpen(false);
                    setIsFyOpen(false);
                    if (!tenantCompanies.length) void loadTenantOptions();
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-slate-900/80 px-2.5 text-xs font-semibold text-indigo-300 transition hover:bg-slate-800 hover:text-white"
                  title="Switch Company or Branch Context"
                  aria-label="Tenant Context Switcher"
                >
                  <Building2 size={13} className="text-indigo-400 shrink-0" />
                  <span className="hidden truncate max-w-[100px] md:inline">
                    {user?.active_company_name || 'All Companies'}
                  </span>
                  <span className="hidden text-slate-600 md:inline">/</span>
                  <GitBranch size={12} className="text-violet-400 shrink-0" />
                  <span className="hidden truncate max-w-[90px] sm:inline text-slate-300">
                    {user?.active_branch_name || 'All Branches'}
                  </span>
                  <ChevronDown size={11} className={`text-slate-400 transition ${isTenantOpen ? 'rotate-180' : ''}`} />
                </button>

                {isTenantOpen && (
                  <div className="absolute right-0 mt-2 w-72 sm:w-80 rounded-2xl border border-slate-800 bg-slate-900/95 p-2 shadow-2xl backdrop-blur-lg z-50">
                    <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-800 mb-2">
                      <div className="flex items-center gap-1.5">
                        <Building2 size={13} className="text-indigo-400" />
                        <span className="text-xs font-bold text-white">Switch Working Context</span>
                      </div>
                      {switchingTenant && (
                        <RefreshCw size={12} className="animate-spin text-indigo-400" />
                      )}
                    </div>

                    {/* Company Switch (if authorized) */}
                    {user.can_switch_company && (
                      <div className="mb-2">
                        <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Company
                        </p>
                        <div className="max-h-36 overflow-y-auto space-y-0.5">
                          {user.tenant_scope === 'global' && (
                            <button
                              type="button"
                              disabled={switchingTenant}
                              onClick={() => void handleSwitchContext(null, null)}
                              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                                !user.active_company_id
                                  ? 'bg-indigo-600/20 text-indigo-400 font-bold'
                                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                              }`}
                            >
                              <span className="truncate">All Companies (Global)</span>
                              {!user.active_company_id && <CheckCircle2 size={12} className="text-indigo-400" />}
                            </button>
                          )}
                          {tenantCompanies.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              disabled={switchingTenant}
                              onClick={() => void handleSwitchContext(c.id, null)}
                              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                                user.active_company_id === c.id
                                  ? 'bg-indigo-600/20 text-indigo-400 font-bold'
                                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                              }`}
                            >
                              <span className="truncate">{c.name}</span>
                              {user.active_company_id === c.id && <CheckCircle2 size={12} className="text-indigo-400" />}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Branch Switch */}
                    <div>
                      <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Branch
                      </p>
                      <div className="max-h-36 overflow-y-auto space-y-0.5">
                        <button
                          type="button"
                          disabled={switchingTenant}
                          onClick={() => void handleSwitchContext(user.active_company_id ?? null, null)}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                            !user.active_branch_id
                              ? 'bg-indigo-600/20 text-indigo-400 font-bold'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          <span className="truncate">All Branches</span>
                          {!user.active_branch_id && <CheckCircle2 size={12} className="text-indigo-400" />}
                        </button>
                        {tenantBranches
                          .filter((b) => !user.active_company_id || b.company_id === user.active_company_id)
                          .map((b) => (
                            <button
                              key={b.id}
                              type="button"
                              disabled={switchingTenant}
                              onClick={() => void handleSwitchContext(user.active_company_id ?? b.company_id, b.id)}
                              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                                user.active_branch_id === b.id
                                  ? 'bg-indigo-600/20 text-indigo-400 font-bold'
                                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                              }`}
                            >
                              <span className="truncate">{b.name}</span>
                              {user.active_branch_id === b.id && <CheckCircle2 size={12} className="text-indigo-400" />}
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Regular assigned employee — strictly read-only badge, zero switching */
              <div
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/60 px-2.5 py-1 text-xs"
                title={`Assigned Facility: ${user?.company_name || 'Assigned Company'} / ${user?.branch_name || 'Assigned Branch'}`}
              >
                <Building2 size={12} className="text-indigo-400 shrink-0" />
                <span className="font-medium text-slate-200 truncate max-w-[110px]">
                  {user?.company_name || 'Company'}
                </span>
                <span className="text-slate-600">/</span>
                <GitBranch size={12} className="text-violet-400 shrink-0" />
                <span className="text-slate-400 truncate max-w-[100px]">
                  {user?.branch_name || 'Branch'}
                </span>
                <span className="ml-1 rounded bg-indigo-500/10 px-1 py-0.2 text-[8px] font-semibold text-indigo-400 border border-indigo-500/20">
                  Assigned
                </span>
              </div>
            )}

            {/* Financial Year (FY) Selector */}
            <div className="relative" ref={fyDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setIsFyOpen((prev) => !prev);
                  setIsNotificationsOpen(false);
                  setIsDropdownOpen(false);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-2.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-800 hover:text-white"
                title="Active Financial Year"
                aria-label="Financial Year Filter"
              >
                <Calendar size={13} className="text-emerald-400" />
                <span className="hidden font-mono text-[11px] font-bold text-emerald-400 sm:inline">
                  {selectedFy || 'FY 2026-27'}
                </span>
                <ChevronDown size={11} className={`text-slate-400 transition ${isFyOpen ? 'rotate-180' : ''}`} />
              </button>

              {isFyOpen && (
                <div className="absolute right-0 mt-2 w-48 rounded-xl border border-slate-800 bg-slate-900/95 p-1.5 shadow-2xl backdrop-blur-lg z-50">
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Select Financial Year
                  </div>
                  <div className="space-y-0.5">
                    {(availableFys.length > 0
                      ? availableFys.map((f) => (typeof f === 'string' ? f : f.label))
                      : ['FY 2026-27', 'FY 2025-26', 'FY 2024-25']
                    ).map((fyLabel) => (
                      <button
                        key={fyLabel}
                        type="button"
                        onClick={() => {
                          setSelectedFy(fyLabel);
                          setIsFyOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                          selectedFy === fyLabel
                            ? 'bg-indigo-600/20 text-indigo-400 font-bold'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        <span className="font-mono">{fyLabel}</span>
                        {selectedFy === fyLabel && <CheckCircle2 size={12} className="text-indigo-400" />}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Notifications Menu */}
            <div className="relative" ref={notificationsRef}>
              <button
                type="button"
                onClick={toggleNotifications}
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-slate-300 transition hover:bg-slate-800 hover:text-white"
                aria-label="Notifications"
              >
                <Bell size={15} />
                {notificationUnreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-extrabold text-white ring-2 ring-slate-950">
                    {notificationUnreadCount > 9 ? '9+' : notificationUnreadCount}
                  </span>
                )}
              </button>

              {isNotificationsOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-800 bg-slate-900/95 p-3 shadow-2xl backdrop-blur-lg z-50">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-white">Notifications</span>
                      {notificationUnreadCount > 0 && (
                        <span className="rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-rose-400">
                          {notificationUnreadCount} unread
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadNotifications()}
                      className="text-[11px] text-indigo-400 hover:text-indigo-300"
                    >
                      Refresh
                    </button>
                  </div>

                  <div className="max-h-72 overflow-y-auto py-2 space-y-1">
                    {notificationsLoading ? (
                      <div className="py-6 text-center text-xs text-slate-500">Loading notifications…</div>
                    ) : notifications.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500">
                        <CheckCircle2 size={24} className="mx-auto mb-1 text-slate-600" />
                        All caught up! No unread notifications.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className="rounded-lg p-2 transition hover:bg-slate-800/60 border border-transparent hover:border-slate-800"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-200">{n.title || 'System Notification'}</p>
                            <span className="text-[10px] text-slate-500 shrink-0">
                              {n.created_at ? new Date(n.created_at).toLocaleDateString() : ''}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-400 line-clamp-2">{n.message || ''}</p>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="border-t border-slate-800 pt-2 text-center">
                    <Link
                      to="/notifications"
                      onClick={() => setIsNotificationsOpen(false)}
                      className="text-xs font-medium text-indigo-400 hover:text-indigo-300 transition"
                    >
                      View all notifications →
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Dropdown */}
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={toggleDropdown}
                className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 py-1 pl-1 pr-2 text-left transition hover:bg-slate-800"
                aria-label="User account menu"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600/30 text-xs font-bold text-indigo-300 border border-indigo-500/30">
                  {initials}
                </div>
                <div className="hidden text-left lg:block">
                  <p className="truncate text-xs font-semibold text-white max-w-[100px] leading-tight">
                    {user?.name || 'Administrator'}
                  </p>
                  <p className="truncate text-[9px] font-medium text-slate-400 leading-tight">
                    {userRole}
                  </p>
                </div>
                <ChevronDown size={12} className={`text-slate-400 transition ${isDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              {isDropdownOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-slate-800 bg-slate-900/95 p-1.5 shadow-2xl backdrop-blur-lg z-50">
                  {/* User snippet */}
                  <div className="border-b border-slate-800 px-3 py-2.5">
                    <p className="text-xs font-bold text-white truncate">{user?.name || 'Admin User'}</p>
                    <p className="text-[11px] text-slate-400 truncate">{user?.email || 'admin@business.local'}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      <div className="inline-flex items-center gap-1 rounded bg-indigo-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-indigo-400 border border-indigo-500/20">
                        <Shield size={10} />
                        {userRole}
                      </div>
                      {(user?.active_company_name || user?.company_name) && (
                        <div className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-medium text-slate-300">
                          <Building2 size={9} />
                          {user.active_company_name || user.company_name}
                        </div>
                      )}
                      {(user?.active_branch_name || user?.branch_name) && (
                        <div className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-medium text-slate-300">
                          <GitBranch size={9} />
                          {user.active_branch_name || user.branch_name}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Menu Links */}
                  <div className="py-1 space-y-0.5">
                    <Link
                      to="/settings"
                      onClick={() => setIsDropdownOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
                    >
                      <Settings size={14} className="text-slate-400" />
                      Settings & Preferences
                    </Link>

                    <Link
                      to="/user-roles"
                      onClick={() => setIsDropdownOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
                    >
                      <Shield size={14} className="text-slate-400" />
                      Roles & Permissions
                    </Link>

                    <Link
                      to="/system/audit-monitoring"
                      onClick={() => setIsDropdownOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
                    >
                      <Clock size={14} className="text-slate-400" />
                      System Audit & Telemetry
                    </Link>
                  </div>

                  {/* Logout */}
                  <div className="border-t border-slate-800 pt-1">
                    <button
                      type="button"
                      disabled={isLoggingOut}
                      onClick={() => void handleLogout()}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-rose-400 transition hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50"
                    >
                      <LogOut size={14} />
                      {isLoggingOut ? 'Signing out…' : 'Sign Out'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Global Search Modal Component */}
      <GlobalSearchModal
        isOpen={isSearchModalOpen}
        onClose={() => setIsSearchModalOpen(false)}
      />
    </>
  );
}

export default Navbar;
