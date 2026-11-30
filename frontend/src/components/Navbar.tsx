// src/components/Navbar.tsx
import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Menu,
  Search,
  Bell,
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
  Plus,
  FileText,
  Users,
  CreditCard,
  Check,
  CheckCheck,
  X,
  MessageSquare,
  Activity,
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
/* Navbar Component                                                    */
/* ------------------------------------------------------------------ */

export function Navbar({ onMenuClick }: NavbarProps) {
  const navigate = useNavigate();
  const { user, setUser, logout } = useAuthStore();
  const { showSuccess, showError } = useNotification();

  // Navigation & Dropdown states
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [isQuickActionOpen, setIsQuickActionOpen] = useState(false);
  const [isFyOpen, setIsFyOpen] = useState(false);
  const [isTenantOpen, setIsTenantOpen] = useState(false);

  // Notifications state
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [notificationUnreadCount, setNotificationUnreadCount] = useState(0);
  const [notificationTab, setNotificationTab] = useState<'all' | 'unread'>('all');

  // Tenant state
  const [tenantCompanies, setTenantCompanies] = useState<Array<{ id: number; name: string }>>([]);
  const [tenantBranches, setTenantBranches] = useState<Array<{ id: number; name: string; company_id: number }>>([]);
  const [tenantSearch, setTenantSearch] = useState('');
  const [switchingTenant, setSwitchingTenant] = useState(false);

  // Financial Year store
  const { selectedFy, setSelectedFy, availableFys, fetchFinancialYears } = useFyStore();

  // Refs for click outside
  const dropdownRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const quickActionRef = useRef<HTMLDivElement>(null);
  const fyDropdownRef = useRef<HTMLDivElement>(null);
  const tenantRef = useRef<HTMLDivElement>(null);

  // Initialize Financial Years
  useEffect(() => {
    fetchFinancialYears();
  }, [fetchFinancialYears]);

  /* -------------------- Load Notifications -------------------- */

  const loadNotifications = useCallback(async () => {
    setNotificationsLoading(true);
    try {
      const [inboxResponse, unreadResponse] = await Promise.all([
        apiClient.request('GET', '/notifications?per_page=12'),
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
      // Fallback silently if service is temporarily unavailable
    } finally {
      setNotificationsLoading(false);
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    try {
      await apiClient.request('POST', '/notifications/mark-all-read');
      setNotificationUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      showSuccess('Notifications', 'All notifications marked as read.');
    } catch {
      setNotificationUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    }
  }, [showSuccess]);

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

  /* -------------------- Dropdown Toggles -------------------- */

  const closeAllDropdowns = useCallback(() => {
    setIsDropdownOpen(false);
    setIsNotificationsOpen(false);
    setIsQuickActionOpen(false);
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

  /* -------------------- Click Outside Listeners -------------------- */

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (dropdownRef.current && !dropdownRef.current.contains(target)) {
        setIsDropdownOpen(false);
      }
      if (notificationsRef.current && !notificationsRef.current.contains(target)) {
        setIsNotificationsOpen(false);
      }
      if (quickActionRef.current && !quickActionRef.current.contains(target)) {
        setIsQuickActionOpen(false);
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

  /* -------------------- Global Keyboard Shortcuts (Ctrl+K, Esc) -------------------- */

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchModalOpen((prev) => !prev);
        closeAllDropdowns();
      }
      if (e.key === 'Escape') {
        closeAllDropdowns();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [closeAllDropdowns]);

  /* -------------------- Derived Values -------------------- */

  const initials = useMemo(() => {
    if (!user?.name) return 'U';
    return user.name
      .split(' ')
      .filter(Boolean)
      .map((segment) => segment[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }, [user?.name]);

  const userRole = user?.role_names?.[0] || 'Member';

  const filteredNotifications = useMemo(() => {
    if (notificationTab === 'unread') {
      return notifications.filter((n) => !n.read);
    }
    return notifications;
  }, [notifications, notificationTab]);

  const filteredTenantCompanies = useMemo(() => {
    if (!tenantSearch.trim()) return tenantCompanies;
    return tenantCompanies.filter((c) =>
      c.name.toLowerCase().includes(tenantSearch.toLowerCase())
    );
  }, [tenantCompanies, tenantSearch]);

  const filteredTenantBranches = useMemo(() => {
    let list = tenantBranches;
    if (user?.active_company_id) {
      list = list.filter((b) => b.company_id === user.active_company_id);
    }
    if (!tenantSearch.trim()) return list;
    return list.filter((b) =>
      b.name.toLowerCase().includes(tenantSearch.toLowerCase())
    );
  }, [tenantBranches, user?.active_company_id, tenantSearch]);

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-40 h-16 w-full border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-xl shadow-lg shadow-black/20 transition-all select-none">
        <div className="mx-auto flex h-full w-full max-w-[2400px] items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6 2xl:px-8">
          
          {/* ========================================================= */}
          {/* LEFT: Mobile Menu Button + Adaptive Brand Title            */}
          {/* ========================================================= */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Mobile Hamburger Button */}
            <button
              type="button"
              onClick={onMenuClick}
              className="inline-flex h-9.5 w-9.5 items-center justify-center rounded-xl border border-slate-800/90 bg-slate-900/80 text-slate-300 transition-all hover:bg-slate-800 hover:text-white active:scale-95 md:hidden"
              aria-label="Toggle navigation menu"
            >
              <Menu size={18} />
            </button>

            {/* Brand Logo & Name */}
            <Link
              to="/dashboard"
              className="group flex items-center gap-2.5 transition"
              aria-label="Go to dashboard"
            >
              <div className="relative flex h-9.5 w-9.5 items-center justify-center rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-violet-500 text-xs font-black text-white shadow-md shadow-indigo-500/25 ring-1 ring-white/20 transition-transform duration-300 group-hover:scale-105">
                OS
                <span className="absolute -bottom-0.5 -right-0.5 flex h-2.5 w-2.5 items-center justify-center">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500 ring-1 ring-slate-950" />
                </span>
              </div>

              <div className="flex flex-col text-left">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs sm:text-sm font-extrabold tracking-tight text-white group-hover:text-indigo-300 transition-colors">
                    NixaERP
                  </span>
                  <span className="hidden xs:inline-flex rounded-full bg-gradient-to-r from-indigo-500/10 to-violet-500/10 px-1.5 py-0.2 text-[9px] font-bold text-indigo-300 border border-indigo-500/20">
                    Enterprise
                  </span>
                </div>
                <p className="hidden md:block text-[10px] font-medium text-slate-400 truncate max-w-[150px] lg:max-w-none">
                  Business Management System
                </p>
              </div>
            </Link>
          </div>

          {/* ========================================================= */}
          {/* CENTER: Smart Search Bar / Command Palette                */}
          {/* ========================================================= */}
          <div className="hidden sm:flex flex-1 items-center justify-center px-2 md:max-w-md lg:max-w-lg xl:max-w-xl 2xl:max-w-2xl">
            <button
              type="button"
              onClick={() => setIsSearchModalOpen(true)}
              className="group relative flex h-9.5 w-full items-center justify-between rounded-xl border border-slate-800/90 bg-slate-900/60 px-3.5 text-left text-xs text-slate-400 shadow-inner transition-all hover:border-slate-700 hover:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              aria-label="Open global search (Ctrl+K)"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Search size={14} className="shrink-0 text-slate-400 group-hover:text-indigo-400 transition-colors" />
                <span className="truncate hidden md:inline">Search invoices, customers, items, ledgers, analytics…</span>
                <span className="truncate md:hidden">Search modules & records…</span>
              </div>
              <div className="hidden items-center gap-1 shrink-0 sm:flex">
                <kbd className="flex items-center gap-0.5 rounded-md border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-mono font-medium text-slate-300 shadow-xs">
                  <Command size={10} /> K
                </kbd>
              </div>
            </button>
          </div>

          {/* ========================================================= */}
          {/* RIGHT: Quick Action, Context, FY, Notifications, Profile  */}
          {/* ========================================================= */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">

            {/* Mobile Search Icon Button */}
            <button
              type="button"
              onClick={() => setIsSearchModalOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800/80 bg-slate-900/80 text-slate-300 transition hover:bg-slate-800 hover:text-white sm:hidden active:scale-95"
              aria-label="Search"
            >
              <Search size={16} />
            </button>

            {/* QUICK CREATE ("+ NEW") POPUP */}
            <div className="relative" ref={quickActionRef}>
              <button
                type="button"
                onClick={() => {
                  setIsQuickActionOpen((p) => !p);
                  setIsNotificationsOpen(false);
                  setIsDropdownOpen(false);
                  setIsFyOpen(false);
                  setIsTenantOpen(false);
                }}
                className="flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-500 px-2.5 sm:px-3 text-xs font-bold text-white shadow-md shadow-indigo-600/20 transition hover:from-indigo-500 hover:to-indigo-400 active:scale-95"
                title="Create New Record"
              >
                <Plus size={14} className={`transition-transform duration-200 ${isQuickActionOpen ? 'rotate-45' : ''}`} />
                <span className="hidden md:inline">New</span>
              </button>

              {isQuickActionOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-slate-800 bg-slate-900/95 p-1.5 shadow-2xl backdrop-blur-xl z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800/80 mb-1">
                    Quick Actions
                  </div>
                  <div className="space-y-0.5">
                    <Link
                      to="/invoices/create"
                      onClick={() => setIsQuickActionOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-indigo-600/20 hover:text-indigo-300"
                    >
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                        <FileText size={14} />
                      </div>
                      <div>
                        <div>New Sales Invoice</div>
                        <div className="text-[10px] text-slate-400 font-normal">Generate GST bill</div>
                      </div>
                    </Link>

                    <Link
                      to="/quotations/create"
                      onClick={() => setIsQuickActionOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-violet-600/20 hover:text-violet-300"
                    >
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/10 text-violet-400 border border-violet-500/20">
                        <Sparkles size={14} />
                      </div>
                      <div>
                        <div>New Quotation</div>
                        <div className="text-[10px] text-slate-400 font-normal">Sales estimate / quote</div>
                      </div>
                    </Link>

                    <Link
                      to="/customers"
                      onClick={() => setIsQuickActionOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-emerald-600/20 hover:text-emerald-300"
                    >
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        <Users size={14} />
                      </div>
                      <div>
                        <div>New Customer</div>
                        <div className="text-[10px] text-slate-400 font-normal">Add client profile</div>
                      </div>
                    </Link>

                    <Link
                      to="/payments"
                      onClick={() => setIsQuickActionOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-amber-600/20 hover:text-amber-300"
                    >
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
                        <CreditCard size={14} />
                      </div>
                      <div>
                        <div>Record Payment</div>
                        <div className="text-[10px] text-slate-400 font-normal">Inward / settlement</div>
                      </div>
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* TENANT CONTEXT SWITCHER / INDICATOR */}
            {user?.can_switch_context ? (
              <div className="relative" ref={tenantRef}>
                <button
                  type="button"
                  onClick={() => {
                    setIsTenantOpen((prev) => !prev);
                    setIsNotificationsOpen(false);
                    setIsDropdownOpen(false);
                    setIsQuickActionOpen(false);
                    setIsFyOpen(false);
                    if (!tenantCompanies.length) void loadTenantOptions();
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-slate-900/80 px-2 sm:px-2.5 text-xs font-semibold text-indigo-300 transition hover:bg-slate-800 hover:text-white"
                  title="Switch Company or Branch Context"
                  aria-label="Tenant Context Switcher"
                >
                  <Building2 size={13} className="text-indigo-400 shrink-0" />
                  <span className="hidden sm:inline truncate max-w-[80px] md:max-w-[100px] 2xl:max-w-[140px]">
                    {user?.active_company_name || 'All Companies'}
                  </span>
                  <span className="hidden sm:inline text-slate-600">/</span>
                  <GitBranch size={12} className="text-violet-400 shrink-0 hidden xs:inline" />
                  <span className="hidden lg:inline truncate max-w-[80px] 2xl:max-w-[120px] text-slate-300">
                    {user?.active_branch_name || 'All Branches'}
                  </span>
                  <ChevronDown size={11} className={`text-slate-400 transition-transform duration-200 ${isTenantOpen ? 'rotate-180' : ''}`} />
                </button>

                {isTenantOpen && (
                  <div className="absolute right-0 mt-2 w-72 sm:w-84 rounded-2xl border border-slate-800 bg-slate-900/95 p-3 shadow-2xl backdrop-blur-xl z-50 animate-in fade-in zoom-in-95 duration-150">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-800 mb-2">
                      <div className="flex items-center gap-1.5">
                        <Building2 size={13} className="text-indigo-400" />
                        <span className="text-xs font-bold text-white">Switch Working Context</span>
                      </div>
                      {switchingTenant && <RefreshCw size={12} className="animate-spin text-indigo-400" />}
                    </div>

                    {/* Quick filter input if many branches/companies */}
                    {(tenantCompanies.length > 3 || tenantBranches.length > 3) && (
                      <div className="mb-2">
                        <input
                          type="text"
                          value={tenantSearch}
                          onChange={(e) => setTenantSearch(e.target.value)}
                          placeholder="Search facility name..."
                          className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    )}

                    {/* Company Switch */}
                    {user.can_switch_company && (
                      <div className="mb-2.5">
                        <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Company</p>
                        <div className="max-h-32 overflow-y-auto space-y-0.5">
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
                          {filteredTenantCompanies.map((c) => (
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
                      <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Branch</p>
                      <div className="max-h-32 overflow-y-auto space-y-0.5">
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
                        {filteredTenantBranches.map((b) => (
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
              /* Regular assigned employee badge */
              <div
                className="hidden xl:inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/60 px-2.5 py-1 text-xs"
                title={`Assigned Facility: ${user?.company_name || 'Assigned Company'} / ${user?.branch_name || 'Assigned Branch'}`}
              >
                <Building2 size={12} className="text-indigo-400 shrink-0" />
                <span className="font-medium text-slate-200 truncate max-w-[100px]">{user?.company_name || 'Company'}</span>
                <span className="text-slate-600">/</span>
                <GitBranch size={12} className="text-violet-400 shrink-0" />
                <span className="text-slate-400 truncate max-w-[90px]">{user?.branch_name || 'Branch'}</span>
              </div>
            )}

            {/* FINANCIAL YEAR (FY) SELECTOR */}
            <div className="relative hidden md:block" ref={fyDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setIsFyOpen((prev) => !prev);
                  setIsNotificationsOpen(false);
                  setIsDropdownOpen(false);
                  setIsQuickActionOpen(false);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-800/90 bg-slate-900/80 px-2.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-800 hover:text-white"
                title="Active Financial Year"
                aria-label="Financial Year Filter"
              >
                <Calendar size={13} className="text-emerald-400" />
                <span className="font-mono text-[11px] font-bold text-emerald-400">
                  {selectedFy || 'FY 2026-27'}
                </span>
                <ChevronDown size={11} className={`text-slate-400 transition-transform duration-200 ${isFyOpen ? 'rotate-180' : ''}`} />
              </button>

              {isFyOpen && (
                <div className="absolute right-0 mt-2 w-48 rounded-xl border border-slate-800 bg-slate-900/95 p-1.5 shadow-2xl backdrop-blur-xl z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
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

            {/* NOTIFICATIONS CENTER */}
            <div className="relative" ref={notificationsRef}>
              <button
                type="button"
                onClick={() => {
                  setIsNotificationsOpen((p) => !p);
                  setIsDropdownOpen(false);
                  setIsQuickActionOpen(false);
                  setIsFyOpen(false);
                  setIsTenantOpen(false);
                }}
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800/80 bg-slate-900/80 text-slate-300 transition hover:bg-slate-800 hover:text-white active:scale-95"
                aria-label="Notifications"
              >
                <Bell size={15} />
                {notificationUnreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white ring-2 ring-slate-950 animate-pulse">
                    {notificationUnreadCount > 9 ? '9+' : notificationUnreadCount}
                  </span>
                )}
              </button>

              {isNotificationsOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-800 bg-slate-900/95 p-3 shadow-2xl backdrop-blur-xl z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-white">Notifications</span>
                      {notificationUnreadCount > 0 && (
                        <span className="rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold text-rose-400 border border-rose-500/30">
                          {notificationUnreadCount} unread
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {notificationUnreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllNotificationsRead}
                          className="flex items-center gap-1 text-[10px] font-semibold text-emerald-400 hover:text-emerald-300 transition"
                          title="Mark all as read"
                        >
                          <CheckCheck size={12} /> Mark Read
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void loadNotifications()}
                        className="text-[10px] text-indigo-400 hover:text-indigo-300 transition"
                      >
                        Refresh
                      </button>
                    </div>
                  </div>

                  {/* Tabs: All / Unread */}
                  <div className="flex gap-1 border-b border-slate-800/80 py-1.5 my-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setNotificationTab('all')}
                      className={`px-2.5 py-0.5 rounded-lg font-semibold transition ${
                        notificationTab === 'all'
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      All ({notifications.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setNotificationTab('unread')}
                      className={`px-2.5 py-0.5 rounded-lg font-semibold transition ${
                        notificationTab === 'unread'
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Unread ({notificationUnreadCount})
                    </button>
                  </div>

                  {/* Notifications list */}
                  <div className="max-h-72 overflow-y-auto py-1 space-y-1">
                    {notificationsLoading ? (
                      <div className="py-8 text-center text-xs text-slate-500">
                        <RefreshCw className="animate-spin mx-auto mb-1.5 text-slate-600" size={16} />
                        Loading notifications…
                      </div>
                    ) : filteredNotifications.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-500">
                        <CheckCircle2 size={24} className="mx-auto mb-1.5 text-slate-600" />
                        {notificationTab === 'unread'
                          ? 'Zero unread notifications.'
                          : 'All caught up! No notifications yet.'}
                      </div>
                    ) : (
                      filteredNotifications.map((n) => (
                        <div
                          key={n.id}
                          className={`rounded-xl p-2.5 transition border ${
                            !n.read
                              ? 'bg-slate-800/70 border-slate-700/60'
                              : 'bg-transparent border-transparent hover:bg-slate-800/40'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-200">{n.title || 'System Notification'}</p>
                            <span className="text-[10px] text-slate-500 shrink-0 font-mono">
                              {n.created_at ? new Date(n.created_at).toLocaleDateString() : ''}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-400 line-clamp-2 leading-relaxed">{n.message || ''}</p>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="border-t border-slate-800 pt-2 text-center">
                    <Link
                      to="/notifications"
                      onClick={() => setIsNotificationsOpen(false)}
                      className="text-xs font-semibold text-indigo-400 hover:text-indigo-300 transition"
                    >
                      View all notifications center →
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* USER PROFILE & LOGOUT DROPDOWN */}
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setIsDropdownOpen((p) => !p);
                  setIsNotificationsOpen(false);
                  setIsQuickActionOpen(false);
                  setIsFyOpen(false);
                  setIsTenantOpen(false);
                }}
                className="flex items-center gap-2 rounded-xl border border-slate-800/80 bg-slate-900/80 py-1 pl-1 pr-2 text-left transition hover:bg-slate-800 active:scale-95"
                aria-label="User account menu"
              >
                <div className="relative flex h-7.5 w-7.5 items-center justify-center rounded-lg bg-indigo-600/30 text-xs font-bold text-indigo-300 border border-indigo-500/30 shadow-xs">
                  {initials}
                  <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-slate-950" />
                </div>
                <div className="hidden lg:block text-left">
                  <p className="truncate text-xs font-bold text-white max-w-[100px] leading-tight">
                    {user?.name || 'Administrator'}
                  </p>
                  <p className="truncate text-[9px] font-semibold text-slate-400 leading-tight">
                    {userRole}
                  </p>
                </div>
                <ChevronDown size={12} className={`text-slate-400 transition-transform duration-200 ${isDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              {isDropdownOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-800 bg-slate-900/95 p-1.5 shadow-2xl backdrop-blur-xl z-50 animate-in fade-in zoom-in-95 duration-150">
                  {/* User Profile Summary */}
                  <div className="border-b border-slate-800 px-3 py-2.5">
                    <p className="text-xs font-extrabold text-white truncate">{user?.name || 'Admin User'}</p>
                    <p className="text-[11px] text-slate-400 truncate">{user?.email || 'admin@business.local'}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      <div className="inline-flex items-center gap-1 rounded bg-indigo-500/10 px-1.5 py-0.5 text-[9px] font-bold text-indigo-300 border border-indigo-500/20">
                        <Shield size={10} />
                        {userRole}
                      </div>
                      {(user?.active_company_name || user?.company_name) && (
                        <div className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-medium text-slate-300 border border-slate-700/50">
                          <Building2 size={9} />
                          <span className="truncate max-w-[90px]">{user.active_company_name || user.company_name}</span>
                        </div>
                      )}
                      {(user?.active_branch_name || user?.branch_name) && (
                        <div className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-medium text-slate-300 border border-slate-700/50">
                          <GitBranch size={9} />
                          <span className="truncate max-w-[80px]">{user.active_branch_name || user.branch_name}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Menu Links */}
                  <div className="py-1 space-y-0.5">
                    <Link
                      to="/settings"
                      onClick={() => setIsDropdownOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
                    >
                      <Settings size={14} className="text-slate-400" />
                      Settings &amp; Preferences
                    </Link>

                    <Link
                      to="/settings?tab=whatsapp"
                      onClick={() => setIsDropdownOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-emerald-400 transition hover:bg-emerald-500/10 hover:text-emerald-300"
                    >
                      <MessageSquare size={14} className="text-emerald-400" />
                      WhatsApp (Wuapi) Integration
                    </Link>

                    <Link
                      to="/user-roles"
                      onClick={() => setIsDropdownOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
                    >
                      <Shield size={14} className="text-slate-400" />
                      Roles &amp; Access Controls
                    </Link>

                    <Link
                      to="/system/audit-monitoring"
                      onClick={() => setIsDropdownOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
                    >
                      <Activity size={14} className="text-slate-400" />
                      System Telemetry &amp; Health
                    </Link>
                  </div>

                  {/* Logout Button */}
                  <div className="border-t border-slate-800 pt-1">
                    <button
                      type="button"
                      disabled={isLoggingOut}
                      onClick={() => void handleLogout()}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50"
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

      {/* Global Search Modal Component (Command Palette) */}
      <GlobalSearchModal
        isOpen={isSearchModalOpen}
        onClose={() => setIsSearchModalOpen(false)}
      />
    </>
  );
}

export default Navbar;
