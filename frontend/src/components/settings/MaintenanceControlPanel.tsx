import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  History,
  Lock,
  Palette,
  Power,
  RefreshCw,
  Save,
  ShieldCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import apiClient from '../../api';
import { useAuthStore } from '../../store/auth';
import { useMaintenanceStore } from '../../store/maintenance';
import { useNotification } from '../NotificationContext';

interface MaintenanceOverviewPayload {
  effective: {
    enabled: boolean;
    mode: 'normal' | 'full' | 'read_only';
    title: string;
    message: string;
    timezone: string;
    scheduled_start_at: string | null;
    scheduled_end_at: string | null;
    estimated_completion_at: string | null;
  };
  config: {
    is_enabled: boolean;
    mode: 'normal' | 'full' | 'read_only';
    title: string;
    message: string;
    support_email: string | null;
    support_phone: string | null;
    support_url: string | null;
    logo_url: string | null;
    primary_color: string;
    timezone: string;
    scheduled_start_at: string | null;
    scheduled_end_at: string | null;
    estimated_completion_at: string | null;
    schedule_state: string;
    auto_restore: boolean;
    notify_advance_minutes: number;
    notify_channels: string[];
    activated_at: string | null;
    disabled_at: string | null;
    reason: string | null;
    updated_at: string | null;
    updated_by: { id: number; name: string; email: string } | null;
  };
  schedules: Array<{
    id: number;
    title: string;
    message: string | null;
    mode: 'full' | 'read_only';
    timezone: string;
    start_at: string;
    end_at: string | null;
    status: string;
    auto_restore: boolean;
    notify_advance_minutes: number;
    reason: string | null;
    creator?: { id: number; name: string } | null;
  }>;
  last_activity: {
    event: string;
    action_performed: string;
    user_name: string | null;
    created_at: string;
  } | null;
  bypass_directory: {
    permission_key: string;
    roles: Array<{ id: number; name: string; grant: string }>;
  };
  channels_available: {
    in_app: boolean;
    email: boolean;
    whatsapp: boolean;
  };
}

interface MaintenanceHistoryRow {
  id: number;
  event: string;
  previous_mode: string | null;
  new_mode: string | null;
  action_performed: string;
  user_name: string | null;
  user_email: string | null;
  scheduled_start_at: string | null;
  scheduled_end_at: string | null;
  reason: string | null;
  ip_address: string | null;
  request_id: string | null;
  created_at: string;
}

const TIMEZONES = ['Asia/Kolkata', 'UTC', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York'];

function formatDateTime(iso: string | null | undefined, tz = 'Asia/Kolkata'): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: tz,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function toLocalInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const MaintenanceControlPanel: React.FC = () => {
  const { showSuccess, showError } = useNotification();
  const canAny = useAuthStore((s) => s.hasAnyPermission);
  const fetchPublicStatus = useMaintenanceStore((s) => s.fetchStatus);

  const canEnable = canAny(['system.maintenance.enable', 'system.maintenance.manage']);
  const canDisable = canAny(['system.maintenance.disable', 'system.maintenance.manage']);
  const canMessage = canAny(['system.maintenance.manage_message', 'system.maintenance.manage']);
  const canSchedule = canAny(['system.maintenance.schedule', 'system.maintenance.manage']);
  const canHistory = canAny(['system.maintenance.view_history', 'system.maintenance.view', 'system.maintenance.manage']);

  const [subTab, setSubTab] = useState<'control' | 'schedule' | 'branding' | 'history'>('control');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<MaintenanceOverviewPayload | null>(null);

  // Immediate activation form
  const [selectedMode, setSelectedMode] = useState<'full' | 'read_only'>('full');
  const [enableReason, setEnableReason] = useState('');
  const [enableEstEnd, setEnableEstEnd] = useState('');
  const [notifyOnEnable, setNotifyOnEnable] = useState(false);
  const [enableChannels, setEnableChannels] = useState<string[]>(['in_app']);

  // Branding & message form
  const [title, setTitle] = useState('System Under Maintenance');
  const [message, setMessage] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [supportUrl, setSupportUrl] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#4f46e5');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [autoRestore, setAutoRestore] = useState(true);

  // Schedule form
  const [schedTitle, setSchedTitle] = useState('Planned System Maintenance');
  const [schedMessage, setSchedMessage] = useState('Scheduled performance and database maintenance.');
  const [schedMode, setSchedMode] = useState<'full' | 'read_only'>('full');
  const [schedStart, setSchedStart] = useState('');
  const [schedEnd, setSchedEnd] = useState('');
  const [schedTimezone, setSchedTimezone] = useState('Asia/Kolkata');
  const [schedAutoRestore, setSchedAutoRestore] = useState(true);
  const [schedAdvanceMins, setSchedAdvanceMins] = useState(30);
  const [schedChannels, setSchedChannels] = useState<string[]>(['in_app']);
  const [schedReason, setSchedReason] = useState('');

  // History state
  const [historyRows, setHistoryRows] = useState<MaintenanceHistoryRow[]>([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLastPage, setHistoryLastPage] = useState(1);
  const [historyEventFilter, setHistoryEventFilter] = useState('all');
  const [historySearch, setHistorySearch] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await apiClient.getMaintenanceOverview();
      const data: MaintenanceOverviewPayload | undefined = res?.data;
      if (data) {
        setOverview(data);
        setTitle(data.config.title || 'System Under Maintenance');
        setMessage(data.config.message || '');
        setSupportEmail(data.config.support_email || '');
        setSupportPhone(data.config.support_phone || '');
        setSupportUrl(data.config.support_url || '');
        setLogoUrl(data.config.logo_url || '');
        setPrimaryColor(data.config.primary_color || '#4f46e5');
        setTimezone(data.config.timezone || 'Asia/Kolkata');
        setAutoRestore(data.config.auto_restore);
        setEnableEstEnd(toLocalInputValue(data.config.estimated_completion_at));
        if (data.config.mode === 'full' || data.config.mode === 'read_only') {
          setSelectedMode(data.config.mode);
        }
      }
    } catch (err: unknown) {
      showError('Maintenance Load Error', err instanceof Error ? err.message : 'Unable to load maintenance configuration.');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  const loadHistory = useCallback(async () => {
    if (!canHistory) return;
    try {
      const res: any = await apiClient.getMaintenanceHistory({
        page: historyPage,
        per_page: 15,
        event: historyEventFilter,
        search: historySearch.trim() || undefined,
      });
      setHistoryRows(res?.data?.data ?? []);
      setHistoryLastPage(res?.data?.last_page ?? 1);
    } catch {
      // Non-fatal
    }
  }, [canHistory, historyPage, historyEventFilter, historySearch]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (subTab === 'history') {
      void loadHistory();
    }
  }, [subTab, loadHistory]);

  const handleEnable = async () => {
    setBusy(true);
    try {
      const res: any = await apiClient.enableMaintenanceMode({
        mode: selectedMode,
        title,
        message,
        estimated_completion_at: enableEstEnd || null,
        timezone,
        auto_restore: autoRestore,
        reason: enableReason.trim() || `Enabled ${selectedMode} maintenance from Settings`,
        notify_users: notifyOnEnable,
        notify_channels: enableChannels,
      });
      if (res?.cache_warning) {
        showError('Cache Warning', res.cache_warning);
      } else {
        showSuccess('Maintenance Activated', `System is now in ${selectedMode === 'full' ? 'Full' : 'Read-Only'} Maintenance mode.`);
      }
      await Promise.all([loadOverview(), fetchPublicStatus()]);
    } catch (err: unknown) {
      showError('Activation Failed', err instanceof Error ? err.message : 'Failed to enable maintenance mode.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    setBusy(true);
    try {
      const res: any = await apiClient.disableMaintenanceMode('Disabled from Settings control panel');
      if (res?.cache_warning) {
        showError('Cache Warning', res.cache_warning);
      } else {
        showSuccess('Normal Mode Restored', 'Maintenance mode disabled. All authorized staff can now access the ERP.');
      }
      await Promise.all([loadOverview(), fetchPublicStatus()]);
    } catch (err: unknown) {
      showError('Disable Failed', err instanceof Error ? err.message : 'Failed to disable maintenance mode.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiClient.updateMaintenanceConfig({
        title,
        message,
        support_email: supportEmail || null,
        support_phone: supportPhone || null,
        support_url: supportUrl || null,
        logo_url: logoUrl || null,
        primary_color: primaryColor,
        timezone,
        auto_restore: autoRestore,
      });
      showSuccess('Saved', 'Maintenance message, branding, and support details updated.');
      await Promise.all([loadOverview(), fetchPublicStatus()]);
    } catch (err: unknown) {
      showError('Save Failed', err instanceof Error ? err.message : 'Unable to save maintenance configuration.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedStart) {
      showError('Validation', 'Please choose a scheduled start date and time.');
      return;
    }
    setBusy(true);
    try {
      await apiClient.createMaintenanceSchedule({
        title: schedTitle,
        message: schedMessage,
        mode: schedMode,
        start_at: schedStart,
        end_at: schedEnd || null,
        timezone: schedTimezone,
        auto_restore: schedAutoRestore,
        notify_advance_minutes: schedAdvanceMins,
        notify_channels: schedChannels,
        reason: schedReason || 'Planned maintenance schedule',
      });
      showSuccess('Scheduled', 'Planned maintenance window created.');
      setSchedStart('');
      setSchedEnd('');
      setSchedReason('');
      await Promise.all([loadOverview(), fetchPublicStatus()]);
    } catch (err: unknown) {
      showError('Schedule Error', err instanceof Error ? err.message : 'Unable to create maintenance schedule.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelSchedule = async (scheduleId: number) => {
    setBusy(true);
    try {
      await apiClient.cancelMaintenanceSchedule(scheduleId, 'Cancelled by administrator');
      showSuccess('Cancelled', `Maintenance window #${scheduleId} cancelled.`);
      await Promise.all([loadOverview(), fetchPublicStatus()]);
    } catch (err: unknown) {
      showError('Cancel Failed', err instanceof Error ? err.message : 'Unable to cancel schedule.');
    } finally {
      setBusy(false);
    }
  };

  const toggleChannel = (list: string[], setList: (v: string[]) => void, channel: string) => {
    setList(list.includes(channel) ? list.filter((c) => c !== channel) : [...list, channel]);
  };

  const effective = overview?.effective;
  const cfg = overview?.config;
  const tz = cfg?.timezone || 'Asia/Kolkata';

  return (
    <div className="space-y-5">
      {/* Top Status Banner Card */}
      <Card className="border-slate-200/80 dark:border-slate-800">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white ${
                  !effective?.enabled
                    ? 'bg-emerald-600'
                    : effective.mode === 'full'
                    ? 'bg-rose-600'
                    : 'bg-amber-600'
                }`}
              >
                {!effective?.enabled ? (
                  <CheckCircle2 className="h-5 w-5" />
                ) : effective.mode === 'full' ? (
                  <Wrench className="h-5 w-5" />
                ) : (
                  <Lock className="h-5 w-5" />
                )}
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base font-bold">System Maintenance Mode</CardTitle>
                  <Badge
                    variant="outline"
                    className={
                      !effective?.enabled
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : effective.mode === 'full'
                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }
                  >
                    {!effective?.enabled
                      ? 'Normal Operation'
                      : effective.mode === 'full'
                      ? 'Full Maintenance Active'
                      : 'Read-Only Maintenance Active'}
                  </Badge>
                </div>
                <CardDescription className="text-xs">
                  Database-backed maintenance enforcement, RBAC administrator bypass, scheduled windows, and audit trail.
                </CardDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadOverview()}
                disabled={loading}
                className="h-8 gap-1.5 text-xs"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              {effective?.enabled && canDisable && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleDisable()}
                  disabled={busy}
                  className="h-8 gap-1.5 bg-emerald-600 text-xs text-white hover:bg-emerald-700"
                >
                  <Power className="h-3.5 w-3.5" />
                  Emergency Disable
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Activated / Started</p>
              <p className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
                {formatDateTime(cfg?.activated_at || effective?.scheduled_start_at, tz)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Expected Completion</p>
              <p className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
                {formatDateTime(effective?.estimated_completion_at, tz)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Last Updated By</p>
              <p className="mt-1 truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                {cfg?.updated_by ? `${cfg.updated_by.name} (${cfg.updated_by.email})` : 'System'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Last Activity</p>
              <p className="mt-1 truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                {overview?.last_activity ? overview.last_activity.action_performed : 'No maintenance events yet'}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Sub-navigation tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto rounded-xl border border-slate-200/80 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
        {[
          { id: 'control' as const, label: 'Mode & Bypass Control', icon: Activity },
          { id: 'schedule' as const, label: 'Schedule Maintenance', icon: Calendar },
          { id: 'branding' as const, label: 'Message & Branding', icon: Palette },
          ...(canHistory ? [{ id: 'history' as const, label: 'Maintenance History', icon: History }] : []),
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Sub-tab 1: Mode & Bypass Control */}
      {subTab === 'control' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Card className="border-slate-200/80 dark:border-slate-800 lg:col-span-2">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold">Immediate Operating Mode Control</CardTitle>
              <CardDescription className="text-xs">
                Switch operating mode transactionally across all API nodes. Staff without{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] dark:bg-slate-800">system.maintenance.bypass</code>{' '}
                are enforced immediately.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setSelectedMode('full')}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    selectedMode === 'full'
                      ? 'border-rose-500 bg-rose-50/70 ring-1 ring-rose-500/30 dark:bg-rose-950/30'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-slate-900 dark:text-white">
                    <Wrench className="h-4 w-4 text-rose-600" />
                    Full Maintenance Mode
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                    Blocks all protected ERP modules with HTTP 503 and displays the maintenance screen to non-bypass staff.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedMode('read_only')}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    selectedMode === 'read_only'
                      ? 'border-amber-500 bg-amber-50/70 ring-1 ring-amber-500/30 dark:bg-amber-950/30'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-slate-900 dark:text-white">
                    <Lock className="h-4 w-4 text-amber-600" />
                    Read-Only Maintenance Mode
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                    Allows permitted GET/read views while blocking all POST/PUT/PATCH/DELETE data modifications at the API layer.
                  </p>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-[11px] font-semibold uppercase text-slate-500">
                    Estimated Completion ({tz})
                  </label>
                  <Input
                    type="datetime-local"
                    value={enableEstEnd}
                    onChange={(e) => setEnableEstEnd(e.target.value)}
                    className="mt-1 h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold uppercase text-slate-500">Reason / Audit Note</label>
                  <Input
                    value={enableReason}
                    onChange={(e) => setEnableReason(e.target.value)}
                    placeholder="e.g. Database index optimization & backup"
                    className="mt-1 h-9 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-900/50">
                <label className="inline-flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={notifyOnEnable}
                    onChange={(e) => setNotifyOnEnable(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Notify staff on activation
                </label>
                {notifyOnEnable && (
                  <div className="flex flex-wrap items-center gap-3">
                    {(['in_app', 'email', 'whatsapp'] as const).map((ch) => {
                      const available = overview?.channels_available?.[ch] ?? ch === 'in_app';
                      return (
                        <label
                          key={ch}
                          className={`inline-flex items-center gap-1.5 ${!available ? 'opacity-50' : ''}`}
                        >
                          <input
                            type="checkbox"
                            disabled={!available}
                            checked={enableChannels.includes(ch)}
                            onChange={() => toggleChannel(enableChannels, setEnableChannels, ch)}
                          />
                          <span className="capitalize">{ch.replace('_', '-')}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {canEnable && (
                  <Button
                    type="button"
                    onClick={() => void handleEnable()}
                    disabled={busy}
                    className="h-9 gap-1.5 bg-rose-600 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {effective?.enabled ? `Switch to ${selectedMode === 'full' ? 'Full' : 'Read-Only'} Mode` : 'Enable Maintenance Mode'}
                  </Button>
                )}
                {canDisable && effective?.enabled && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleDisable()}
                    disabled={busy}
                    className="h-9 gap-1.5 border-emerald-300 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                  >
                    <Power className="h-3.5 w-3.5" />
                    Disable &amp; Restore Normal Mode
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Admin Bypass RBAC Card */}
          <Card className="border-slate-200/80 dark:border-slate-800">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-bold">
                <ShieldCheck className="h-4 w-4 text-indigo-600" />
                Authorized Bypass RBAC
              </CardTitle>
              <CardDescription className="text-xs">
                Only roles/users granted{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] dark:bg-slate-800">
                  system.maintenance.bypass
                </code>{' '}
                can operate during maintenance. Every bypass request is audited.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2">
                {(overview?.bypass_directory?.roles ?? []).map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900/50"
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{r.name}</span>
                    <Badge variant="secondary" className="text-[10px]">
                      {r.grant === 'super_admin_role' ? 'Super Admin' : 'Explicit Permission'}
                    </Badge>
                  </div>
                ))}
              </div>
              <Link
                to="/user-roles"
                className="inline-flex h-8 w-full items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Configure Role Permissions
              </Link>
              <div className="rounded-lg border border-slate-200/80 bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                <strong>CLI Emergency Recovery:</strong>
                <pre className="mt-1 overflow-x-auto font-mono text-[10px] text-slate-800 dark:text-slate-200">
                  php artisan system:maintenance:disable --force
                </pre>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Sub-tab 2: Schedule Maintenance */}
      {subTab === 'schedule' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card className="border-slate-200/80 dark:border-slate-800">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold">Schedule Planned Maintenance Window</CardTitle>
              <CardDescription className="text-xs">
                Overlapping schedules are prevented automatically. Middleware enforces active windows even if cron is delayed.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateSchedule} className="space-y-3">
                <div>
                  <label className="text-[11px] font-semibold uppercase text-slate-500">Title</label>
                  <Input value={schedTitle} onChange={(e) => setSchedTitle(e.target.value)} required className="mt-1 h-9 text-xs" />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-[11px] font-semibold uppercase text-slate-500">Mode</label>
                    <select
                      value={schedMode}
                      onChange={(e) => setSchedMode(e.target.value as 'full' | 'read_only')}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="full">Full Maintenance</option>
                      <option value="read_only">Read-Only Maintenance</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold uppercase text-slate-500">Timezone</label>
                    <select
                      value={schedTimezone}
                      onChange={(e) => setSchedTimezone(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      {TIMEZONES.map((z) => (
                        <option key={z} value={z}>{z}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-[11px] font-semibold uppercase text-slate-500">Start Date &amp; Time</label>
                    <Input
                      type="datetime-local"
                      value={schedStart}
                      onChange={(e) => setSchedStart(e.target.value)}
                      required
                      className="mt-1 h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold uppercase text-slate-500">End Date &amp; Time</label>
                    <Input
                      type="datetime-local"
                      value={schedEnd}
                      onChange={(e) => setSchedEnd(e.target.value)}
                      className="mt-1 h-9 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-semibold uppercase text-slate-500">Public Description</label>
                  <textarea
                    rows={3}
                    value={schedMessage}
                    onChange={(e) => setSchedMessage(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-[11px] font-semibold uppercase text-slate-500">Advance Notice (Minutes)</label>
                    <Input
                      type="number"
                      min={0}
                      max={1440}
                      value={schedAdvanceMins}
                      onChange={(e) => setSchedAdvanceMins(Number(e.target.value))}
                      className="mt-1 h-9 text-xs"
                    />
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="inline-flex items-center gap-2 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={schedAutoRestore}
                        onChange={(e) => setSchedAutoRestore(e.target.checked)}
                      />
                      Auto-restore normal mode at end time
                    </label>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-semibold text-slate-500">Notify via:</span>
                  {(['in_app', 'email', 'whatsapp'] as const).map((ch) => {
                    const available = overview?.channels_available?.[ch] ?? ch === 'in_app';
                    return (
                      <label key={ch} className={`inline-flex items-center gap-1.5 ${!available ? 'opacity-50' : ''}`}>
                        <input
                          type="checkbox"
                          disabled={!available}
                          checked={schedChannels.includes(ch)}
                          onChange={() => toggleChannel(schedChannels, setSchedChannels, ch)}
                        />
                        <span className="capitalize">{ch.replace('_', '-')}</span>
                      </label>
                    );
                  })}
                </div>
                {canSchedule && (
                  <Button type="submit" disabled={busy} className="h-9 gap-1.5 text-xs font-semibold">
                    <Calendar className="h-3.5 w-3.5" />
                    Schedule Maintenance Window
                  </Button>
                )}
              </form>
            </CardContent>
          </Card>

          <Card className="border-slate-200/80 dark:border-slate-800">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold">Planned &amp; Recent Maintenance Windows</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {(overview?.schedules?.length ?? 0) === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">No maintenance windows scheduled yet.</p>
              ) : (
                overview?.schedules.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl border border-slate-200/80 p-3 text-xs dark:border-slate-800"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900 dark:text-white">{s.title}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {formatDateTime(s.start_at, s.timezone)} → {formatDateTime(s.end_at, s.timezone)} ({s.timezone})
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {s.mode}
                        </Badge>
                        <Badge
                          variant={s.status === 'active' ? 'destructive' : 'secondary'}
                          className="text-[10px] capitalize"
                        >
                          {s.status}
                        </Badge>
                      </div>
                    </div>
                    {(s.status === 'scheduled' || s.status === 'active') && canSchedule && (
                      <div className="mt-2 flex justify-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleCancelSchedule(s.id)}
                          disabled={busy}
                          className="h-7 gap-1 text-[11px] text-rose-600 hover:bg-rose-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancel Window
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Sub-tab 3: Message & Branding */}
      {subTab === 'branding' && (
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-bold">Maintenance Page Message, Branding &amp; Support Contacts</CardTitle>
            <CardDescription className="text-xs">
              All messages are sanitized before public display. Never include secrets or internal server details.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveConfig} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="text-[11px] font-semibold uppercase text-slate-500">Page Title</label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 h-9 text-xs" />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase text-slate-500">Business Timezone</label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  {TIMEZONES.map((z) => (
                    <option key={z} value={z}>{z}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold uppercase text-slate-500">Public Maintenance Description</label>
                <textarea
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase text-slate-500">Support Email</label>
                <Input type="email" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} className="mt-1 h-9 text-xs" />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase text-slate-500">Support Phone</label>
                <Input value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} className="mt-1 h-9 text-xs" />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase text-slate-500">Support Portal URL</label>
                <Input value={supportUrl} onChange={(e) => setSupportUrl(e.target.value)} placeholder="https://..." className="mt-1 h-9 text-xs" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="text-[11px] font-semibold uppercase text-slate-500">Logo URL</label>
                  <Input value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="/logo.png" className="mt-1 h-9 text-xs" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold uppercase text-slate-500">Accent Color</label>
                  <Input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="mt-1 h-9 p-1" />
                </div>
              </div>
              <div className="sm:col-span-2 flex items-center justify-between pt-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <input type="checkbox" checked={autoRestore} onChange={(e) => setAutoRestore(e.target.checked)} />
                  Automatically restore normal mode when scheduled end passes
                </label>
                {canMessage && (
                  <Button type="submit" disabled={busy} className="h-9 gap-1.5 text-xs font-semibold">
                    <Save className="h-3.5 w-3.5" />
                    Save Branding &amp; Message
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Sub-tab 4: Maintenance History & Audit Logs */}
      {subTab === 'history' && canHistory && (
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-sm font-bold">
                  <Clock className="h-4 w-4 text-indigo-600" />
                  Maintenance Audit History
                </CardTitle>
                <CardDescription className="text-xs">
                  Tamper-logged activations, mode switches, schedules, emergency recoveries, and bypass access events.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={historyEventFilter}
                  onChange={(e) => {
                    setHistoryEventFilter(e.target.value);
                    setHistoryPage(1);
                  }}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="all">All Events</option>
                  <option value="maintenance_activated">Activated</option>
                  <option value="maintenance_disabled">Disabled</option>
                  <option value="mode_changed">Mode Changed</option>
                  <option value="schedule_created">Schedule Created</option>
                  <option value="schedule_cancelled">Schedule Cancelled</option>
                  <option value="emergency_recovery">Emergency Recovery</option>
                  <option value="bypass_access">Bypass Access</option>
                  <option value="unauthorized_access_blocked">Blocked Requests</option>
                </select>
                <Input
                  value={historySearch}
                  onChange={(e) => {
                    setHistorySearch(e.target.value);
                    setHistoryPage(1);
                  }}
                  placeholder="Search user, action, reason..."
                  className="h-8 w-48 text-xs"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <tr>
                  <th className="px-3 py-2">Timestamp</th>
                  <th className="px-3 py-2">Event</th>
                  <th className="px-3 py-2">Transition</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Administrator</th>
                  <th className="px-3 py-2">Reason</th>
                  <th className="px-3 py-2">IP / Request ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {historyRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                      No maintenance history records found.
                    </td>
                  </tr>
                ) : (
                  historyRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(row.created_at, tz)}</td>
                      <td className="px-3 py-2">
                        <Badge variant="outline" className="text-[10px]">
                          {row.event}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap font-mono text-[11px]">
                        {row.previous_mode || '—'} → {row.new_mode || '—'}
                      </td>
                      <td className="px-3 py-2">{row.action_performed}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{row.user_name || 'System'}</td>
                      <td className="px-3 py-2 text-slate-500">{row.reason || '—'}</td>
                      <td className="px-3 py-2 font-mono text-[10px] text-slate-400">
                        <div>{row.ip_address || '—'}</div>
                        <div className="truncate max-w-[110px]">{row.request_id || ''}</div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {historyLastPage > 1 && (
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                <span>Page {historyPage} of {historyLastPage}</span>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={historyPage <= 1}
                    onClick={() => setHistoryPage((p) => p - 1)}
                    className="h-7 px-2 text-xs"
                  >
                    Prev
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={historyPage >= historyLastPage}
                    onClick={() => setHistoryPage((p) => p + 1)}
                    className="h-7 px-2 text-xs"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
};
