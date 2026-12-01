// src/pages/SecurityPage.tsx
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FiShield,
  FiUsers,
  FiLock,
  FiKey,
  FiActivity,
  FiLayers,
  FiBriefcase,
  FiMapPin,
  FiChevronRight,
  FiFileText,
  FiServer,
  FiSlash,
  FiCheckCircle,
  FiXCircle,
  FiAlertTriangle,
  FiTrash2,
  FiPlus,
  FiRefreshCw,
  FiMonitor,
  FiSmartphone,
  FiSearch,
  FiClock,
} from 'react-icons/fi';
import { useAuthStore } from '../store/auth';
import { apiClient } from '../api';
import { useNotification } from '../components/NotificationContext';

/* ------------------------------------------------------------------ */
/* RBAC — Permission keys                                              */
/* ------------------------------------------------------------------ */

const PERMISSIONS = {
  SECURITY_VIEW: 'security.view',
  SECURITY_ROLES_VIEW: 'security.roles.view',
  SECURITY_USERS_VIEW: 'security.users.view',
  SECURITY_2FA_VIEW: 'security.2fa.view',
  SECURITY_LOGS_VIEW: 'security.logs.view',
  SECURITY_SESSIONS_VIEW: 'security.sessions.view',
  SECURITY_APPROVALS_VIEW: 'security.approvals.view',
} as const;

function normalisePermission(input: string): string {
  return input
    .toLowerCase()
    .replace(/[.:_/\-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ');
}

interface UsePagePermissionsResult {
  can: (permission: string | string[]) => boolean;
  isAuthenticated: boolean;
  isSuperAdmin: boolean;
  loadingUser: boolean;
}

function usePagePermissions(): UsePagePermissionsResult {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const loadingUser = useAuthStore((s) => s.loadingUser);
  const storeIsSuperAdmin = useAuthStore((s) => s.isSuperAdmin);
  const storeHasAnyPermission = useAuthStore((s) => s.hasAnyPermission);

  const isSuperAdmin = useMemo(() => storeIsSuperAdmin(), [storeIsSuperAdmin, user]);

  const can = useCallback(
    (permission: string | string[]): boolean => {
      if (!isAuthenticated) return false;
      if (isSuperAdmin) return true;

      const keys = Array.isArray(permission) ? permission : [permission];

      if (storeHasAnyPermission(keys)) return true;

      const hasMetadata =
        (user?.permission_names?.length ?? 0) > 0 ||
        (user?.permissions?.length ?? 0) > 0 ||
        (user?.roles?.length ?? 0) > 0 ||
        (user?.role_names?.length ?? 0) > 0;
      if (!hasMetadata) return false;

      const normalised = new Set<string>();
      (user?.permission_names ?? []).forEach((p) =>
        normalised.add(normalisePermission(p)),
      );
      (user?.permissions ?? []).forEach((p) =>
        normalised.add(normalisePermission(p.name)),
      );

      return keys.some((k) => normalised.has(normalisePermission(k)));
    },
    [isAuthenticated, isSuperAdmin, storeHasAnyPermission, user],
  );

  return { can, isAuthenticated, isSuperAdmin, loadingUser };
}

/* ------------------------------------------------------------------ */
/* Navigation policy cards                                             */
/* ------------------------------------------------------------------ */

interface SecurityCard {
  key: string;
  title: string;
  detail: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  route?: string;
  permission?: string;
  infoOnly?: boolean;
}

const POLICY_CARDS: SecurityCard[] = [
  {
    key: 'roles',
    title: 'Role-Based Access Control',
    detail:
      'Define roles, assign granular permissions, and control access by module, company and branch. Every ERP action is gated by real permissions.',
    icon: FiShield,
    route: '/user-roles',
    permission: PERMISSIONS.SECURITY_ROLES_VIEW,
  },
  {
    key: 'users',
    title: 'User Governance & Banning',
    detail:
      'Manage users, assign roles, enforce temporary suspensions, issue permanent bans, and clear lockouts.',
    icon: FiUsers,
    route: '/users',
    permission: PERMISSIONS.SECURITY_USERS_VIEW,
  },
  {
    key: '2fa',
    title: 'Two-Factor Authentication',
    detail:
      'Configure TOTP-based two-factor authentication and manage single-use recovery codes.',
    icon: FiKey,
    route: '/settings?tab=security',
    permission: PERMISSIONS.SECURITY_2FA_VIEW,
  },
  {
    key: 'activity-log',
    title: 'Audit Logs & Diff Ledger',
    detail:
      'Every ERP action is recorded with actor ID, timestamp, before/after values, IP address and outcome.',
    icon: FiActivity,
    route: '/audit-logs',
    permission: PERMISSIONS.SECURITY_LOGS_VIEW,
  },
  {
    key: 'approvals',
    title: 'Approval Workflow',
    detail:
      'Sensitive actions like payroll runs, backup triggers, and MCP token creation require elevated permissions.',
    icon: FiFileText,
    permission: PERMISSIONS.SECURITY_APPROVALS_VIEW,
    infoOnly: true,
  },
  {
    key: 'encryption',
    title: 'Encryption & Secret Masking',
    detail:
      'TOTP secrets, API credentials, and database passwords are encrypted at rest and masked in responses.',
    icon: FiLayers,
    infoOnly: true,
  },
];

/* ------------------------------------------------------------------ */
/* Main SecurityPage Component                                         */
/* ------------------------------------------------------------------ */

export function SecurityPage() {
  const navigate = useNavigate();
  const { showSuccess, showError } = useNotification();
  const { can, isAuthenticated, isSuperAdmin, loadingUser } = usePagePermissions();

  const canView = can(PERMISSIONS.SECURITY_VIEW);
  const canManageFirewall = can(['security.firewall.manage', 'security.manage_firewall', 'security.block_ip', 'security.unblock_ip', 'security.manage_whitelist']);
  const canManageSettings = isSuperAdmin || can(['security.manage_settings', 'security.manage_rate_limits']);
  const canExport = can(['security.export_reports', 'security.view']);

  // Active top-level tab
  const [activeTab, setActiveTab] = useState<'overview' | 'firewall' | 'events' | 'controls' | 'attempts' | 'sessions' | 'policies'>('overview');

  // Dashboard Stats
  const [dashboard, setDashboard] = useState<any>(null);
  const [loadingDashboard, setLoadingDashboard] = useState(false);

  // IP Rules Firewall
  const [ipRules, setIpRules] = useState<any[]>([]);
  const [loadingRules, setLoadingRules] = useState(false);
  const [ruleSearch, setRuleSearch] = useState('');
  const [ruleTypeFilter, setRuleTypeFilter] = useState<'all' | 'block' | 'allow'>('all');
  const [ruleActiveFilter, setRuleActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [showAddRuleModal, setShowAddRuleModal] = useState(false);
  const [editingRule, setEditingRule] = useState<any | null>(null);
  const [newIpAddress, setNewIpAddress] = useState('');
  const [newRuleType, setNewRuleType] = useState<'block' | 'allow'>('block');
  const [newRuleReason, setNewRuleReason] = useState('');
  const [newRuleDuration, setNewRuleDuration] = useState<number | ''>('');
  const [submittingRule, setSubmittingRule] = useState(false);
  const [emergencyUnblockIp, setEmergencyUnblockIp] = useState('');

  // Firewall Events & Audit History
  const [fwEvents, setFwEvents] = useState<any[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [eventSearchIp, setEventSearchIp] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState('all');

  // Firewall Settings & Rate Limits
  const [fwSettings, setFwSettings] = useState<any>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Login Attempts
  const [attempts, setAttempts] = useState<any[]>([]);
  const [loadingAttempts, setLoadingAttempts] = useState(false);
  const [attemptSearch, setAttemptSearch] = useState('');
  const [attemptFilterStatus, setAttemptFilterStatus] = useState('all');

  // Active Sessions
  const [sessions, setSessions] = useState<any[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [terminatingSessionId, setTerminatingSessionId] = useState<number | null>(null);

  // Fetch Dashboard Overview
  const fetchDashboard = useCallback(async () => {
    setLoadingDashboard(true);
    try {
      const res: any = await apiClient.getSecurityDashboard();
      const payload = res?.data ?? res;
      setDashboard(payload);
      if (payload?.settings) {
        setFwSettings(payload.settings);
      }
    } catch (err: any) {
      showError('Failed to load security overview', err?.response?.data?.message || err.message);
    } finally {
      setLoadingDashboard(false);
    }
  }, [showError]);

  // Fetch IP Rules
  const fetchIpRules = useCallback(async () => {
    setLoadingRules(true);
    try {
      const params: Record<string, unknown> = { per_page: 50 };
      if (ruleSearch.trim()) params.search = ruleSearch.trim();
      if (ruleTypeFilter !== 'all') params.type = ruleTypeFilter;
      if (ruleActiveFilter === 'active') params.active = 1;
      if (ruleActiveFilter === 'inactive') params.active = 0;
      const res: any = await apiClient.getIpRules(params);
      setIpRules(Array.isArray(res) ? res : res?.data || []);
    } catch (err: any) {
      showError('Failed to load IP rules', err?.response?.data?.message || err.message);
    } finally {
      setLoadingRules(false);
    }
  }, [ruleSearch, ruleTypeFilter, ruleActiveFilter, showError]);

  // Fetch Firewall Events
  const fetchFwEvents = useCallback(async () => {
    setLoadingEvents(true);
    try {
      const params: Record<string, unknown> = { per_page: 50 };
      if (eventSearchIp.trim()) params.ip_address = eventSearchIp.trim();
      if (eventTypeFilter !== 'all') params.event_type = eventTypeFilter;
      const res: any = await apiClient.getSecurityEvents(params);
      setFwEvents(Array.isArray(res) ? res : res?.data || []);
    } catch (err: any) {
      showError('Failed to load firewall events', err?.response?.data?.message || err.message);
    } finally {
      setLoadingEvents(false);
    }
  }, [eventSearchIp, eventTypeFilter, showError]);

  // Fetch Firewall Settings
  const fetchFwSettings = useCallback(async () => {
    try {
      const res: any = await apiClient.getSecuritySettings();
      setFwSettings(res?.data ?? res);
    } catch {
      // Non-fatal
    }
  }, []);

  // Fetch Login Attempts
  const fetchAttempts = useCallback(async () => {
    setLoadingAttempts(true);
    try {
      const res: any = await apiClient.getLoginAttempts({ per_page: 100 });
      setAttempts(Array.isArray(res) ? res : res?.data || []);
    } catch (err: any) {
      showError('Failed to load login attempts', err?.response?.data?.message || err.message);
    } finally {
      setLoadingAttempts(false);
    }
  }, [showError]);

  // Fetch Active Sessions
  const fetchSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const res: any = await apiClient.getActiveSessionsAdmin();
      setSessions(Array.isArray(res) ? res : res?.data || []);
    } catch (err: any) {
      showError('Failed to load active sessions', err?.response?.data?.message || err.message);
    } finally {
      setLoadingSessions(false);
    }
  }, [showError]);

  // Initial load
  useEffect(() => {
    if (canView) {
      void fetchDashboard();
    }
  }, [canView, fetchDashboard]);

  // Tab switch effect
  useEffect(() => {
    if (!canView) return;
    if (activeTab === 'overview') void fetchDashboard();
    if (activeTab === 'firewall') void fetchIpRules();
    if (activeTab === 'events') void fetchFwEvents();
    if (activeTab === 'controls') void fetchFwSettings();
    if (activeTab === 'attempts') void fetchAttempts();
    if (activeTab === 'sessions') void fetchSessions();
  }, [activeTab, canView, fetchDashboard, fetchIpRules, fetchFwEvents, fetchFwSettings, fetchAttempts, fetchSessions]);

  // Add or Update IP Rule Handler
  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRule && !newIpAddress.trim()) {
      showError('Validation Error', 'Please specify a valid IP address or CIDR subnet.');
      return;
    }
    setSubmittingRule(true);
    try {
      if (editingRule) {
        await apiClient.updateIpRule(editingRule.id, {
          reason: newRuleReason.trim() || undefined,
          duration_minutes: newRuleDuration ? Number(newRuleDuration) : undefined,
          is_permanent: !newRuleDuration,
        });
        showSuccess('Rule Updated', `Firewall rule for ${editingRule.ip_address} updated.`);
      } else {
        await apiClient.createIpRule({
          ip_address: newIpAddress.trim(),
          type: newRuleType,
          reason: newRuleReason.trim() || (newRuleType === 'allow' ? 'Trusted IP allowlist' : 'Administrative IP block'),
          duration_minutes: newRuleType === 'block' && newRuleDuration ? Number(newRuleDuration) : undefined,
        });
        showSuccess('Rule Created', `IP ${newRuleType} rule for ${newIpAddress} successfully saved.`);
      }
      setShowAddRuleModal(false);
      setEditingRule(null);
      setNewIpAddress('');
      setNewRuleReason('');
      setNewRuleDuration('');
      void fetchIpRules();
      void fetchDashboard();
    } catch (err: any) {
      showError('Failed to save rule', err?.response?.data?.message || err.message);
    } finally {
      setSubmittingRule(false);
    }
  };

  // Unblock IP Rule Handler
  const handleUnblockRule = async (ruleId: number, ip: string) => {
    if (!window.confirm(`Unblock IP ${ip} immediately?`)) return;
    try {
      await apiClient.unblockIpRule(ruleId, 'Manual unblock from Security Firewall');
      showSuccess('IP Unblocked', `${ip} is now unblocked and cache refreshed.`);
      void fetchIpRules();
      void fetchDashboard();
    } catch (err: any) {
      showError('Unblock Failed', err?.response?.data?.message || err.message);
    }
  };

  // Emergency Unblock Handler
  const handleEmergencyUnblock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emergencyUnblockIp.trim()) return;
    try {
      await apiClient.emergencyUnblockIp(emergencyUnblockIp.trim(), 'Emergency unblock from Security Dashboard');
      showSuccess('Emergency Unblock', `Cleared active block for ${emergencyUnblockIp.trim()}.`);
      setEmergencyUnblockIp('');
      void fetchIpRules();
      void fetchDashboard();
    } catch (err: any) {
      showError('Emergency Unblock Failed', err?.response?.data?.message || err.message);
    }
  };

  // Whitelist Current Admin IP
  const handleWhitelistMyIp = async () => {
    const ip = dashboard?.current_client_ip;
    if (!ip) return;
    try {
      await apiClient.createIpRule({
        ip_address: ip,
        type: 'allow',
        reason: 'Trusted administrator IP',
      });
      showSuccess('Whitelisted', `Your current IP (${ip}) is now allowlisted.`);
      void fetchIpRules();
      void fetchDashboard();
    } catch (err: any) {
      showError('Whitelist Failed', err?.response?.data?.message || err.message);
    }
  };

  // Save Global Firewall & Rate Limit Settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fwSettings) return;
    setSavingSettings(true);
    try {
      const res: any = await apiClient.updateSecuritySettings(fwSettings);
      setFwSettings(res?.data ?? fwSettings);
      showSuccess('Settings Saved', 'Global firewall, threat detection, and rate-limit settings updated.');
      void fetchDashboard();
    } catch (err: any) {
      showError('Save Failed', err?.response?.data?.message || err.message);
    } finally {
      setSavingSettings(false);
    }
  };

  // Export CSV Handler
  const handleExport = async (report: 'events' | 'rules') => {
    try {
      const blob = await apiClient.exportSecurityReport(report);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nixaerp_security_${report}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      showError('Export Failed', err?.message || 'Unable to export security report.');
    }
  };

  // Delete IP Rule Handler
  const handleDeleteRule = async (ruleId: number, ip: string) => {
    if (!window.confirm(`Are you sure you want to remove the rule for ${ip}?`)) return;
    try {
      await apiClient.deleteIpRule(ruleId);
      showSuccess('Rule Removed', `Access rule for ${ip} deleted.`);
      void fetchIpRules();
      void fetchDashboard();
    } catch (err: any) {
      showError('Action Failed', err?.response?.data?.message || err.message);
    }
  };

  // Terminate Active Session Handler
  const handleTerminateSession = async (sessionId: number) => {
    if (!window.confirm('Terminate this active device session? The user will be logged out immediately.')) return;
    setTerminatingSessionId(sessionId);
    try {
      await apiClient.terminateSessionAdmin(sessionId);
      showSuccess('Session Terminated', 'Device session revoked.');
      void fetchSessions();
      void fetchDashboard();
    } catch (err: any) {
      showError('Action Failed', err?.response?.data?.message || err.message);
    } finally {
      setTerminatingSessionId(null);
    }
  };

  // Filtered attempts
  const filteredAttempts = useMemo(() => {
    return attempts.filter((a) => {
      if (attemptFilterStatus !== 'all' && a.status !== attemptFilterStatus) return false;
      if (attemptSearch.trim()) {
        const q = attemptSearch.toLowerCase();
        const matchIp = (a.ip_address || '').toLowerCase().includes(q);
        const matchUser = (a.user?.name || a.email || '').toLowerCase().includes(q);
        const matchReason = (a.failure_reason || '').toLowerCase().includes(q);
        if (!matchIp && !matchUser && !matchReason) return false;
      }
      return true;
    });
  }, [attempts, attemptFilterStatus, attemptSearch]);

  if (loadingUser && !isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="rounded-2xl bg-white px-6 py-5 text-sm text-slate-600 shadow-sm">
          Loading permissions…
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !canView) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-rose-50 text-rose-500">
            <FiLock size={26} />
          </div>
          <h1 className="mt-4 text-lg font-bold text-slate-900">Access restricted</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Your account does not have permission to view the Security &amp; Firewall module.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 min-h-screen bg-slate-50 p-6 sm:p-8">
      {/* Header Banner */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-700 text-white shadow-md">
              <FiShield size={24} />
            </span>
            <div>
              <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600">
                Enterprise Defense &amp; Governance
              </div>
              <h1 className="text-2xl font-bold text-slate-900">
                Security Firewall &amp; Controls
              </h1>
              <p className="mt-1 text-xs text-slate-500 max-w-2xl">
                Real-time IP access control, CIDR subnet blocking, threat intelligence, and remote device session termination.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (activeTab === 'overview') void fetchDashboard();
                if (activeTab === 'firewall') void fetchIpRules();
                if (activeTab === 'events') void fetchFwEvents();
                if (activeTab === 'controls') void fetchFwSettings();
                if (activeTab === 'attempts') void fetchAttempts();
                if (activeTab === 'sessions') void fetchSessions();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              <FiRefreshCw size={13} /> Refresh
            </button>
            {canExport && (
              <button
                onClick={() => void handleExport('events')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
              >
                <FiFileText size={13} /> Export CSV
              </button>
            )}
            {canManageFirewall && (
              <button
                onClick={() => {
                  setEditingRule(null);
                  setNewRuleType('block');
                  setShowAddRuleModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
              >
                <FiPlus size={14} /> Add IP Rule
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-6 flex border-b border-slate-100 overflow-x-auto gap-2">
          {[
            { id: 'overview', label: 'Security Dashboard' },
            { id: 'firewall', label: `IP Firewall (${dashboard?.blocked_ips_count ?? 0} Blocked / ${dashboard?.allowlisted_ips_count ?? 0} Allow)` },
            { id: 'events', label: `Firewall Events (${dashboard?.suspicious_events_today ?? 0} High/Crit)` },
            ...(canManageSettings ? [{ id: 'controls', label: 'Rate Limits & Controls' }] : []),
            { id: 'attempts', label: `Logins (${attempts.length || dashboard?.failed_logins_today || 0})` },
            { id: 'sessions', label: `Active Sessions (${dashboard?.active_sessions_count ?? sessions.length ?? 0})` },
            { id: 'policies', label: 'Security Architecture' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`border-b-2 px-4 py-2.5 text-xs font-bold transition whitespace-nowrap ${
                activeTab === tab.id
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab 1: Overview Dashboard */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {dashboard?.firewall_health && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold ${dashboard.firewall_health.status === 'operational' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
                  <FiCheckCircle size={12} /> Firewall {dashboard.firewall_health.status}
                </span>
                <span className="text-slate-500">Your IP: <code className="font-mono font-semibold text-slate-800">{dashboard.current_client_ip}</code></span>
                <span className="text-slate-500">Cache: <strong>{dashboard.firewall_health.cache_driver}</strong></span>
              </div>
              {canManageFirewall && dashboard?.current_client_ip && (
                <button
                  onClick={() => void handleWhitelistMyIp()}
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  Whitelist My IP
                </button>
              )}
            </div>
          )}

          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 shadow-sm">
              <span className="text-[11px] font-medium text-rose-700 uppercase tracking-wide">Total Blocked IPs</span>
              <p className="mt-2 text-2xl font-bold text-rose-700">{dashboard?.blocked_ips_count ?? 0}</p>
              <span className="mt-1 text-[11px] text-rose-600">
                {dashboard?.temporary_blocks_count ?? 0} temp · {dashboard?.permanent_blocks_count ?? 0} perm
              </span>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm">
              <span className="text-[11px] font-medium text-emerald-700 uppercase tracking-wide">Whitelisted IPs</span>
              <p className="mt-2 text-2xl font-bold text-emerald-700">{dashboard?.allowlisted_ips_count ?? 0}</p>
              <span className="mt-1 text-[11px] text-emerald-600">Trusted allowlist</span>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-sm">
              <span className="text-[11px] font-medium text-amber-800 uppercase tracking-wide">Requests Blocked Today</span>
              <p className="mt-2 text-2xl font-bold text-amber-800">{dashboard?.requests_blocked_today ?? 0}</p>
              <span className="mt-1 text-[11px] text-amber-700">Firewall rejections</span>
            </div>
            <div className="rounded-2xl border border-purple-200 bg-purple-50/40 p-4 shadow-sm">
              <span className="text-[11px] font-medium text-purple-800 uppercase tracking-wide">Rate-Limit Violations</span>
              <p className="mt-2 text-2xl font-bold text-purple-800">{dashboard?.rate_limit_violations_today ?? 0}</p>
              <span className="mt-1 text-[11px] text-purple-700">HTTP 429 today</span>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">Failed Logins Today</span>
              <p className="mt-2 text-2xl font-bold text-slate-900">{dashboard?.failed_logins_today ?? 0}</p>
              <span className="mt-1 text-[11px] text-slate-400">Auth rejections</span>
            </div>
            <div className="rounded-2xl border border-orange-200 bg-orange-50/40 p-4 shadow-sm">
              <span className="text-[11px] font-medium text-orange-800 uppercase tracking-wide">Suspicious Activity</span>
              <p className="mt-2 text-2xl font-bold text-orange-800">{dashboard?.suspicious_events_today ?? 0}</p>
              <span className="mt-1 text-[11px] text-orange-700">High/Critical events</span>
            </div>
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 shadow-sm">
              <span className="text-[11px] font-medium text-indigo-700 uppercase tracking-wide">Active Sessions</span>
              <p className="mt-2 text-2xl font-bold text-indigo-700">{dashboard?.active_sessions_count ?? 0}</p>
              <span className="mt-1 text-[11px] text-indigo-600">Live devices</span>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">Suspended Users</span>
              <p className="mt-2 text-2xl font-bold text-slate-900">{dashboard?.banned_users_count ?? 0}</p>
              <span className="mt-1 text-[11px] text-slate-400">Account bans</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FiAlertTriangle className="text-amber-500" /> Recent Firewall &amp; Threat Events
                </h3>
                <button
                  onClick={() => setActiveTab('events')}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  View All &rarr;
                </button>
              </div>
              <div className="mt-3 divide-y divide-slate-100">
                {(dashboard?.recent_events || []).slice(0, 6).map((ev: any) => (
                  <div key={ev.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${ev.severity === 'critical' || ev.severity === 'high' ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-700'}`}>
                          {ev.event_type}
                        </span>
                        <span className="font-mono text-slate-700 font-medium">{ev.ip_address}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 truncate max-w-xs">{ev.reason || ev.endpoint || '—'}</p>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {ev.created_at ? new Date(ev.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                    </span>
                  </div>
                ))}
                {(dashboard?.recent_events || []).length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-400">No recent firewall events recorded.</p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FiSlash className="text-rose-500" /> Active Block &amp; Allowlist Rules
                </h3>
                <button
                  onClick={() => setActiveTab('firewall')}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  Manage Rules &rarr;
                </button>
              </div>
              <div className="mt-3 divide-y divide-slate-100">
                {(dashboard?.active_rules || []).slice(0, 6).map((r: any) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            r.type === 'block'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {(r.type || 'block').toUpperCase()}
                        </span>
                        <span className="font-mono font-semibold text-slate-800">{r.ip_address}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 truncate max-w-xs">
                        {r.reason || 'No reason provided'}
                      </p>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {r.expires_at ? `Expires ${new Date(r.expires_at).toLocaleDateString()}` : 'Permanent'}
                    </span>
                  </div>
                ))}
                {(dashboard?.active_rules || []).length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-400">No active IP rules configured.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: IP Firewall */}
      {activeTab === 'firewall' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <FiSearch className="absolute left-2.5 top-2.5 text-slate-400" size={13} />
                <input
                  type="text"
                  placeholder="Search IP or reason..."
                  value={ruleSearch}
                  onChange={(e) => setRuleSearch(e.target.value)}
                  className="rounded-xl border border-slate-200 py-1.5 pl-8 pr-3 text-xs focus:outline-none"
                />
              </div>
              <select
                value={ruleTypeFilter}
                onChange={(e) => setRuleTypeFilter(e.target.value as any)}
                className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Types</option>
                <option value="block">Blocked</option>
                <option value="allow">Whitelisted</option>
              </select>
              <select
                value={ruleActiveFilter}
                onChange={(e) => setRuleActiveFilter(e.target.value as any)}
                className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="inactive">Unblocked / Inactive</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canManageFirewall && (
                <form onSubmit={handleEmergencyUnblock} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="Emergency unblock IP..."
                    value={emergencyUnblockIp}
                    onChange={(e) => setEmergencyUnblockIp(e.target.value)}
                    className="rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    Unblock IP
                  </button>
                </form>
              )}
              {canExport && (
                <button
                  onClick={() => void handleExport('rules')}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Export Rules
                </button>
              )}
              {canManageFirewall && (
                <button
                  onClick={() => {
                    setEditingRule(null);
                    setNewRuleType('block');
                    setShowAddRuleModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
                >
                  <FiPlus size={14} /> Add IP Rule
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-600">
                <tr>
                  <th className="p-3.5">Rule Type</th>
                  <th className="p-3.5">IP / CIDR Pattern</th>
                  <th className="p-3.5">Status &amp; Hits</th>
                  <th className="p-3.5">Reason &amp; Purpose</th>
                  <th className="p-3.5">Created By</th>
                  <th className="p-3.5">Expiration</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ipRules.map((rule) => (
                  <tr key={rule.id} className="hover:bg-slate-50/50">
                    <td className="p-3.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          rule.type === 'block'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {rule.type === 'block' ? <FiSlash size={10} /> : <FiCheckCircle size={10} />}
                        {rule.type === 'block' ? 'BLOCK' : 'ALLOW'}
                      </span>
                      <span className="ml-1.5 text-[10px] text-slate-400 uppercase">{rule.block_scope || 'manual'}</span>
                    </td>
                    <td className="p-3.5 font-mono font-semibold text-slate-900 text-sm">
                      {rule.ip_address}
                    </td>
                    <td className="p-3.5">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${rule.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                        {rule.is_active ? 'Active' : 'Inactive'}
                      </span>
                      <span className="ml-2 text-[11px] text-slate-500">{rule.hit_count ?? 0} hits</span>
                    </td>
                    <td className="p-3.5 text-slate-600 max-w-xs truncate">
                      {rule.reason || '—'}
                    </td>
                    <td className="p-3.5 text-slate-600">
                      {rule.creator?.name || 'System'}
                    </td>
                    <td className="p-3.5">
                      {rule.expires_at ? (
                        <span className="text-amber-700 font-medium">
                          {new Date(rule.expires_at).toLocaleString()}
                        </span>
                      ) : (
                        <span className="text-slate-400">Permanent</span>
                      )}
                    </td>
                    <td className="p-3.5 text-right space-x-1.5 whitespace-nowrap">
                      {canManageFirewall && rule.is_active && rule.type === 'block' && (
                        <button
                          onClick={() => void handleUnblockRule(rule.id, rule.ip_address)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition"
                        >
                          Unblock
                        </button>
                      )}
                      {canManageFirewall && (
                        <button
                          onClick={() => {
                            setEditingRule(rule);
                            setNewRuleType(rule.type === 'allow' ? 'allow' : 'block');
                            setNewIpAddress(rule.ip_address);
                            setNewRuleReason(rule.reason || '');
                            setNewRuleDuration('');
                            setShowAddRuleModal(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                        >
                          Edit
                        </button>
                      )}
                      {canManageFirewall && (
                        <button
                          onClick={() => handleDeleteRule(rule.id, rule.ip_address)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-100 transition"
                        >
                          <FiTrash2 size={12} /> Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {ipRules.length === 0 && !loadingRules && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400">
                      No IP access rules match your filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2b: Firewall Events & Audit History */}
      {activeTab === 'events' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Filter by IP address..."
                value={eventSearchIp}
                onChange={(e) => setEventSearchIp(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-xs"
              />
              <select
                value={eventTypeFilter}
                onChange={(e) => setEventTypeFilter(e.target.value)}
                className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Event Types</option>
                <option value="request_blocked">Blocked Requests</option>
                <option value="rate_limit_exceeded">Rate-Limit Violations</option>
                <option value="failed_login">Failed Logins</option>
                <option value="invalid_token">Invalid Tokens</option>
                <option value="unauthorized_probe">Unauthorized Probes</option>
                <option value="auto_block_triggered">Auto-Blocks Triggered</option>
                <option value="ip_blocked">Manual Blocks</option>
                <option value="ip_unblocked">Manual Unblocks</option>
                <option value="settings_updated">Settings Changes</option>
              </select>
            </div>
            {canExport && (
              <button
                onClick={() => void handleExport('events')}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Export Events CSV
              </button>
            )}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-600">
                <tr>
                  <th className="p-3.5">Timestamp</th>
                  <th className="p-3.5">IP Address</th>
                  <th className="p-3.5">Event Type</th>
                  <th className="p-3.5">Severity</th>
                  <th className="p-3.5">Endpoint</th>
                  <th className="p-3.5">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fwEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/50">
                    <td className="p-3.5 whitespace-nowrap text-slate-500">
                      {new Date(ev.created_at).toLocaleString()}
                    </td>
                    <td className="p-3.5 font-mono font-semibold text-slate-900">{ev.ip_address}</td>
                    <td className="p-3.5">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {ev.event_type}
                      </span>
                    </td>
                    <td className="p-3.5">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${ev.severity === 'critical' || ev.severity === 'high' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}>
                        {ev.severity}
                      </span>
                    </td>
                    <td className="p-3.5 font-mono text-[11px] text-slate-600">
                      {ev.request_method} {ev.endpoint ? `/${ev.endpoint}` : ''}
                    </td>
                    <td className="p-3.5 text-slate-600">{ev.reason || '—'}</td>
                  </tr>
                ))}
                {fwEvents.length === 0 && !loadingEvents && (
                  <tr>
                    <td colSpan={6} className="p-10 text-center text-slate-400">No security firewall events recorded.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2c: Rate Limits & Emergency Firewall Controls */}
      {activeTab === 'controls' && canManageSettings && fwSettings && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { key: 'firewall_enabled', label: 'IP Firewall Enforcement' },
              { key: 'auto_block_enabled', label: 'Automatic Threat Blocking' },
              { key: 'rate_limiting_enabled', label: 'API Rate Limiting' },
              { key: 'notify_admins_on_auto_block', label: 'Notify Admins on Auto-Block' },
            ].map((toggle) => (
              <label key={toggle.key} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 text-xs font-semibold shadow-sm cursor-pointer">
                <span>{toggle.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(fwSettings[toggle.key])}
                  onChange={(e) => setFwSettings({ ...fwSettings, [toggle.key]: e.target.checked })}
                  className="h-4 w-4 accent-indigo-600"
                />
              </label>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Threat Detection Thresholds &amp; Trusted Proxies</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-4 text-xs">
              {[
                { key: 'auto_block_duration_minutes', label: 'Auto-Block Duration (min)' },
                { key: 'failed_login_threshold', label: 'Failed Login Threshold' },
                { key: 'failed_login_window_minutes', label: 'Detection Window (min)' },
                { key: 'invalid_token_threshold', label: 'Invalid Token Threshold' },
                { key: 'rate_limit_violation_threshold', label: 'Rate-Limit Violation Threshold' },
                { key: 'suspicious_403_threshold', label: '403 Probe Threshold' },
                { key: 'risk_score_block_threshold', label: 'Risk Score Block Threshold' },
                { key: 'log_retention_days', label: 'Event Log Retention (days)' },
              ].map((field) => (
                <div key={field.key}>
                  <label className="block font-semibold text-slate-600">{field.label}</label>
                  <input
                    type="number"
                    min={1}
                    value={fwSettings[field.key] ?? 1}
                    onChange={(e) => setFwSettings({ ...fwSettings, [field.key]: Number(e.target.value) })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
            <div className="text-xs">
              <label className="block font-semibold text-slate-600">Trusted Reverse Proxies (Comma-separated IPs / CIDRs, e.g. Cloudflare / Nginx)</label>
              <input
                type="text"
                placeholder="e.g. 127.0.0.1, 10.0.0.0/8, 173.245.48.0/20"
                value={fwSettings.trusted_proxies || ''}
                onChange={(e) => setFwSettings({ ...fwSettings, trusted_proxies: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Configurable Rate Limits by Endpoint Category</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="p-3">Category</th>
                    <th className="p-3">Max Attempts</th>
                    <th className="p-3">Window (sec)</th>
                    <th className="p-3">Burst</th>
                    <th className="p-3">Scope</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {Object.entries(fwSettings.rate_limits || {}).map(([cat, cfg]: [string, any]) => (
                    <tr key={cat}>
                      <td className="p-3 font-mono font-semibold capitalize">{cat.replace('_', ' ')}</td>
                      <td className="p-3">
                        <input
                          type="number"
                          min={1}
                          value={cfg.max_attempts}
                          onChange={(e) =>
                            setFwSettings({
                              ...fwSettings,
                              rate_limits: {
                                ...fwSettings.rate_limits,
                                [cat]: { ...cfg, max_attempts: Number(e.target.value) },
                              },
                            })
                          }
                          className="w-24 rounded-lg border border-slate-200 px-2 py-1"
                        />
                      </td>
                      <td className="p-3">
                        <input
                          type="number"
                          min={10}
                          value={cfg.decay_seconds}
                          onChange={(e) =>
                            setFwSettings({
                              ...fwSettings,
                              rate_limits: {
                                ...fwSettings.rate_limits,
                                [cat]: { ...cfg, decay_seconds: Number(e.target.value) },
                              },
                            })
                          }
                          className="w-24 rounded-lg border border-slate-200 px-2 py-1"
                        />
                      </td>
                      <td className="p-3">
                        <input
                          type="number"
                          min={0}
                          value={cfg.burst ?? 0}
                          onChange={(e) =>
                            setFwSettings({
                              ...fwSettings,
                              rate_limits: {
                                ...fwSettings.rate_limits,
                                [cat]: { ...cfg, burst: Number(e.target.value) },
                              },
                            })
                          }
                          className="w-20 rounded-lg border border-slate-200 px-2 py-1"
                        />
                      </td>
                      <td className="p-3">
                        <select
                          value={cfg.scope}
                          onChange={(e) =>
                            setFwSettings({
                              ...fwSettings,
                              rate_limits: {
                                ...fwSettings.rate_limits,
                                [cat]: { ...cfg, scope: e.target.value },
                              },
                            })
                          }
                          className="rounded-lg border border-slate-200 px-2 py-1"
                        >
                          <option value="ip">Per IP</option>
                          <option value="user">Per User</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {savingSettings ? 'Saving...' : 'Save Security Controls'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Tab 3: Threat & Logins Audit */}
      {activeTab === 'attempts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[240px] max-w-sm flex-1">
              <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
              <input
                type="text"
                placeholder="Search by IP, email, or failure reason…"
                value={attemptSearch}
                onChange={(e) => setAttemptSearch(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div className="flex items-center gap-1.5">
              {['all', 'success', 'failed', 'blocked'].map((st) => (
                <button
                  key={st}
                  onClick={() => setAttemptFilterStatus(st)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                    attemptFilterStatus === st
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-600">
                <tr>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5">Attempted User</th>
                  <th className="p-3.5">IP Address</th>
                  <th className="p-3.5">Client &amp; OS</th>
                  <th className="p-3.5">Timestamp</th>
                  <th className="p-3.5">Failure Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAttempts.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/50">
                    <td className="p-3.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          a.status === 'success'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : a.status === 'blocked'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {a.status === 'success' ? (
                          <FiCheckCircle size={10} />
                        ) : a.status === 'blocked' ? (
                          <FiSlash size={10} />
                        ) : (
                          <FiXCircle size={10} />
                        )}
                        {a.status}
                      </span>
                    </td>
                    <td className="p-3.5">
                      <span className="font-semibold text-slate-900">
                        {a.user?.name || a.email || '—'}
                      </span>
                    </td>
                    <td className="p-3.5 font-mono text-slate-800">{a.ip_address}</td>
                    <td className="p-3.5 text-slate-600">
                      {a.browser || 'Unknown'} · {a.platform || 'Unknown OS'}
                    </td>
                    <td className="p-3.5 text-slate-500">
                      {new Date(a.attempted_at).toLocaleString()}
                    </td>
                    <td className="p-3.5 text-rose-600 font-medium">
                      {a.failure_reason || '—'}
                    </td>
                  </tr>
                ))}
                {filteredAttempts.length === 0 && !loadingAttempts && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400">
                      No authentication records match your filter criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Active Device Sessions */}
      {activeTab === 'sessions' && (
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            Real-time directory of all active browser and API sessions across all system users.
          </p>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-600">
                <tr>
                  <th className="p-3.5">User</th>
                  <th className="p-3.5">Device</th>
                  <th className="p-3.5">IP Address</th>
                  <th className="p-3.5">Platform &amp; Browser</th>
                  <th className="p-3.5">Last Active</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/50">
                    <td className="p-3.5">
                      <div className="flex items-center gap-2">
                        <span className="grid h-7 w-7 place-items-center rounded-full bg-indigo-50 text-[10px] font-bold text-indigo-700">
                          {(s.user?.name || '?')[0].toUpperCase()}
                        </span>
                        <div>
                          <p className="font-semibold text-slate-900">{s.user?.name || `User #${s.user_id}`}</p>
                          <p className="text-[11px] text-slate-400">{s.user?.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="p-3.5 text-slate-700 font-medium">
                      <div className="flex items-center gap-1.5">
                        {s.device_type === 'mobile' ? <FiSmartphone /> : <FiMonitor />}
                        {s.device_name || 'Browser Session'}
                      </div>
                    </td>
                    <td className="p-3.5 font-mono text-slate-800">{s.ip_address}</td>
                    <td className="p-3.5 text-slate-600">
                      {s.browser || 'Unknown'} · {s.platform || 'Unknown OS'}
                    </td>
                    <td className="p-3.5 text-slate-500">
                      {new Date(s.last_activity_at).toLocaleString()}
                    </td>
                    <td className="p-3.5 text-right">
                      <button
                        onClick={() => handleTerminateSession(s.id)}
                        disabled={terminatingSessionId === s.id}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-100 transition disabled:opacity-50"
                      >
                        {terminatingSessionId === s.id ? 'Revoking…' : 'Terminate'}
                      </button>
                    </td>
                  </tr>
                ))}
                {sessions.length === 0 && !loadingSessions && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400">
                      No active sessions found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 5: Security Architecture & Policies */}
      {activeTab === 'policies' && (
        <div className="grid gap-4 md:grid-cols-2">
          {POLICY_CARDS.map((card) => {
            const Icon = card.icon;
            const isClickable = Boolean(card.route) && !card.infoOnly;
            const content = (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700">
                      <Icon size={18} />
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-semibold text-slate-900">{card.title}</h2>
                      <p className="mt-1 text-xs leading-5 text-slate-600">{card.detail}</p>
                    </div>
                  </div>
                  {isClickable && (
                    <FiChevronRight className="mt-1 shrink-0 text-slate-400" size={16} />
                  )}
                </div>
                {card.infoOnly && (
                  <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-500/10">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    Enforced by backend architecture
                  </div>
                )}
              </>
            );

            if (!isClickable) {
              return (
                <div key={card.key} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  {content}
                </div>
              );
            }

            return (
              <button
                key={card.key}
                type="button"
                onClick={() => navigate(card.route!)}
                className="group rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
              >
                {content}
              </button>
            );
          })}
        </div>
      )}

      {/* Add IP Rule Modal */}
      {showAddRuleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FiPlus className="text-indigo-600" /> Create IP Access Rule
              </h3>
              <button
                onClick={() => setShowAddRuleModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleCreateRule} className="mt-4 space-y-4 text-xs">
              {!editingRule && (
                <div>
                  <label className="block font-semibold text-slate-700">Rule Type</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-3">
                    <label
                      className={`flex cursor-pointer items-center justify-center rounded-xl border p-2.5 font-semibold transition ${
                        newRuleType === 'block'
                          ? 'border-rose-500 bg-rose-50/50 text-rose-800 ring-2 ring-rose-500/20'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="ruleType"
                        value="block"
                        checked={newRuleType === 'block'}
                        onChange={() => setNewRuleType('block')}
                        className="sr-only"
                      />
                      <span>Block IP</span>
                    </label>
                    <label
                      className={`flex cursor-pointer items-center justify-center rounded-xl border p-2.5 font-semibold transition ${
                        newRuleType === 'allow'
                          ? 'border-emerald-500 bg-emerald-50/50 text-emerald-800 ring-2 ring-emerald-500/20'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="ruleType"
                        value="allow"
                        checked={newRuleType === 'allow'}
                        onChange={() => setNewRuleType('allow')}
                        className="sr-only"
                      />
                      <span>Allow (Whitelist)</span>
                    </label>
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700">
                  IP Address or CIDR Subnet <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingRule)}
                  placeholder="e.g. 203.0.113.195 or 192.168.1.0/24"
                  value={newIpAddress}
                  onChange={(e) => setNewIpAddress(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Supports single IPv4/IPv6 addresses and CIDR notation.
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700">Duration (Minutes)</label>
                <input
                  type="number"
                  min="1"
                  placeholder="Leave blank for permanent rule"
                  value={newRuleDuration}
                  onChange={(e) => setNewRuleDuration(e.target.value ? Number(e.target.value) : '')}
                  className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Examples: 60 = 1 hour, 1440 = 24 hours, empty = permanent.
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700">Reason / Notes</label>
                <textarea
                  rows={2}
                  placeholder="Security audit justification…"
                  value={newRuleReason}
                  onChange={(e) => setNewRuleReason(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddRuleModal(false)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingRule}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  {submittingRule ? 'Saving…' : 'Save Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default SecurityPage;