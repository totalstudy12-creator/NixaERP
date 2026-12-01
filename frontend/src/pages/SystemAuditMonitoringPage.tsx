// frontend/src/pages/SystemAuditMonitoringPage.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, Shield, ShieldAlert, Server, Database, AlertTriangle,
  CheckCircle2, Clock, Cpu, HardDrive, RefreshCw, Search, Download,
  Eye, X, FileText, Layers, Copy, Check, ChevronRight, ChevronLeft,
  Trash2, Zap, MessageSquare, RotateCcw, Calendar, Filter,
} from 'lucide-react';

import { apiClient } from '../api';
import { useNotification } from '../components/NotificationContext';
import { usePermission } from '../hooks/usePermission';
import { PermissionDeniedPage } from './PermissionDeniedPage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ProductionDiagnosticsTab } from '../components/monitoring/ProductionDiagnosticsTab';

/* ============================================================================
 * TYPES
 * ========================================================================== */

type ActiveTab = 'overview' | 'audit' | 'api' | 'errors' | 'diagnostics' | 'security' | 'health' | 'integrity';

type DatePreset = '24h' | 'today' | 'yesterday' | '7d' | '30d' | 'custom';

function getPresetDates(preset: DatePreset): { from: string; to: string } {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const format = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  if (preset === 'today') {
    const todayStr = format(now);
    return { from: todayStr, to: todayStr };
  }
  if (preset === 'yesterday') {
    const y = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const yStr = format(y);
    return { from: yStr, to: yStr };
  }
  if (preset === '7d') {
    const d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    return { from: format(d), to: format(now) };
  }
  if (preset === '30d') {
    const d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    return { from: format(d), to: format(now) };
  }
  return { from: '', to: '' };
}

interface PaginationMeta {
  current_page: number;
  last_page: number;
  total: number;
}

const EMPTY_META: PaginationMeta = { current_page: 1, last_page: 1, total: 0 };

const TABS: Array<{ id: ActiveTab; label: string; icon: React.ElementType }> = [
  { id: 'overview',   label: 'Overview Dashboard',   icon: Activity },
  { id: 'audit',      label: 'Activity Audit',       icon: FileText },
  { id: 'api',        label: 'API Telemetry',        icon: Zap },
  { id: 'errors',      label: 'Errors & Exceptions',    icon: AlertTriangle },
  { id: 'diagnostics', label: 'Production Diagnostics', icon: ShieldAlert },
  { id: 'security',    label: 'Security Events',        icon: ShieldAlert },
  { id: 'health',     label: 'System Health',        icon: Server },
  { id: 'integrity',  label: 'Integrity & Retention', icon: Shield },
];

/* ============================================================================
 * HELPERS
 * ========================================================================== */

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  try {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatTimeOnly(value: string | null | undefined): string {
  if (!value) return '—';
  try {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '—';
  }
}

function coerceMeta(raw: any): PaginationMeta {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_META };
  return {
    current_page: Number(raw.current_page) || 1,
    last_page: Number(raw.last_page) || 1,
    total: Number(raw.total) || 0,
  };
}

/** CSV cell — guards against formula injection + Excel mangling. */
function escapeCsvCell(val: unknown): string {
  if (val == null) return '""';
  let str = String(val).trim();
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replace(/"/g, '""')}"`;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/* ============================================================================
 * BADGE HELPERS
 * ========================================================================== */

function StatusBadge({ status }: { status: string }) {
  const s = (status || '').toLowerCase();
  const map: Record<string, { cls: string; label: string }> = {
    success:      { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: 'Success' },
    healthy:      { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: 'Healthy' },
    resolved:     { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: 'Resolved' },
    acknowledged: { cls: 'bg-amber-50 text-amber-700 border-amber-200',       label: 'Acknowledged' },
    warning:      { cls: 'bg-amber-50 text-amber-700 border-amber-200',       label: 'Warning' },
    pending:      { cls: 'bg-slate-50 text-slate-700 border-slate-200',       label: 'Pending' },
    failed:       { cls: 'bg-rose-50 text-rose-700 border-rose-200',          label: 'Failed' },
    denied:       { cls: 'bg-rose-50 text-rose-700 border-rose-200',          label: 'Denied' },
    error:        { cls: 'bg-rose-50 text-rose-700 border-rose-200',          label: 'Error' },
    critical:     { cls: 'bg-rose-100 text-rose-800 border-rose-300',         label: 'Critical' },
  };
  const cfg = map[s] || { cls: 'bg-slate-50 text-slate-700 border-slate-200', label: status || '—' };
  return <Badge className={`${cfg.cls} font-semibold`}>{cfg.label}</Badge>;
}

function LatencyBadge({ ms }: { ms: number }) {
  const v = Number(ms) || 0;
  const cls =
    v > 500 ? 'text-rose-600' :
    v > 200 ? 'text-amber-600' :
    'text-emerald-600';
  return <span className={`font-mono text-xs font-semibold ${cls}`}>{v} ms</span>;
}

function MethodBadge({ method }: { method: string }) {
  const m = (method || 'GET').toUpperCase();
  const cls: Record<string, string> = {
    GET: 'bg-blue-50 text-blue-700',
    POST: 'bg-emerald-50 text-emerald-700',
    PUT: 'bg-amber-50 text-amber-700',
    PATCH: 'bg-violet-50 text-violet-700',
    DELETE: 'bg-rose-50 text-rose-700',
  };
  return (
    <span className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${cls[m] || 'bg-slate-100 text-slate-700'}`}>
      {m}
    </span>
  );
}

/* ============================================================================
 * MODAL SHELL
 * ========================================================================== */

function ModalShell({
  onClose,
  children,
  label,
}: {
  onClose: () => void;
  children: React.ReactNode;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setTimeout(() => ref.current?.querySelector<HTMLElement>('button, [href], input, textarea')?.focus(), 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl text-xs animate-in fade-in zoom-in-95"
      >
        {children}
      </div>
    </div>
  );
}

/* ============================================================================
 * PAGINATION BAR
 * ========================================================================== */

function PaginationBar({
  meta,
  onPage,
  suffix = 'records',
}: {
  meta: PaginationMeta;
  onPage: (page: number) => void;
  suffix?: string;
}) {
  const current = Math.max(1, meta.current_page);
  const last = Math.max(1, meta.last_page);
  return (
    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
      <span>
        Total: <strong className="text-slate-800">{meta.total.toLocaleString()}</strong> {suffix}
      </span>
      <div className="flex items-center gap-1">
        <Button
          variant="outline" size="sm"
          disabled={current <= 1}
          onClick={() => onPage(current - 1)}
          className="h-7 w-7 p-0"
          aria-label="Previous page"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </Button>
        <span className="px-2 font-mono">Page {current} / {last}</span>
        <Button
          variant="outline" size="sm"
          disabled={current >= last}
          onClick={() => onPage(current + 1)}
          className="h-7 w-7 p-0"
          aria-label="Next page"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

/* ============================================================================
 * SKELETON ROW
 * ========================================================================== */

function SkeletonRow({ cols }: { cols: number }) {
  return (
    <tr>
      <td colSpan={cols} className="py-3 px-3">
        <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
      </td>
    </tr>
  );
}

/* ============================================================================
 * MAIN COMPONENT
 * ========================================================================== */

export function SystemAuditMonitoringPage() {
  const { showSuccess, showError } = useNotification();
  const { can, isSuperAdmin } = usePermission();

  /* ---- Permissions & Capabilities ---- */
  const canViewMonitoring = isSuperAdmin || can('system.monitoring.view') || can('view health');
  const canViewAudit =
    isSuperAdmin ||
    can('system.audit.view') ||
    can('audit_logs.view') ||
    can('audit.view') ||
    can('view audit logs') ||
    can('view dashboard login activity') ||
    can('view admin login activity');
  const canViewDiagnostics = isSuperAdmin || can('debug.view') || can('debug.view_errors');
  const canViewPage = canViewMonitoring || canViewAudit || canViewDiagnostics;

  const canManage = isSuperAdmin || can('system.monitoring.manage');
  const canExport = isSuperAdmin || can('system.audit.export') || can('audit_logs.export') || can('audit.export');
  const canVerifyIntegrity = isSuperAdmin || can('system.audit.view') || can('system.monitoring.manage');

  const availableTabs = useMemo(() => {
    return TABS.filter((tab) => {
      if (tab.id === 'diagnostics') return canViewDiagnostics;
      if (tab.id === 'audit' || tab.id === 'security') return canViewAudit || canViewMonitoring;
      if (tab.id === 'integrity') return canVerifyIntegrity || canViewMonitoring;
      return canViewMonitoring;
    });
  }, [canViewAudit, canViewMonitoring, canVerifyIntegrity, canViewDiagnostics]);

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (canViewMonitoring) return 'overview';
    if (canViewAudit) return 'audit';
    return 'overview';
  });

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.some((t) => t.id === activeTab)) {
      setActiveTab(availableTabs[0].id);
    }
  }, [availableTabs, activeTab]);

  // Independent loading flags — current tab determines refresh-disable
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [loadingApi, setLoadingApi] = useState(false);
  const [loadingErrors, setLoadingErrors] = useState(false);
  const [loadingSecurity, setLoadingSecurity] = useState(false);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [exportingAudit, setExportingAudit] = useState(false);
  const [verifyingIntegrity, setVerifyingIntegrity] = useState(false);
  const [pruningTelemetry, setPruningTelemetry] = useState(false);
  const [resettingTelemetry, setResettingTelemetry] = useState(false);
  const [resettingFilters, setResettingFilters] = useState(false);

  // Date Filter State
  const [datePreset, setDatePreset] = useState<DatePreset>('24h');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Data
  const [overviewData, setOverviewData] = useState<any>(null);

  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditMeta, setAuditMeta] = useState<PaginationMeta>(EMPTY_META);
  const [auditFilters, setAuditFilters] = useState({ search: '', module: '', status: '', page: 1 });
  const [selectedAuditLog, setSelectedAuditLog] = useState<any | null>(null);

  const [apiRequests, setApiRequests] = useState<any[]>([]);
  const [apiMeta, setApiMeta] = useState<PaginationMeta>(EMPTY_META);
  const [apiAnalytics, setApiAnalytics] = useState<{ top_endpoints: any[]; slowest_endpoints: any[] }>({
    top_endpoints: [], slowest_endpoints: [],
  });
  const [apiFilters, setApiFilters] = useState({ search: '', method: '', status_code: '', page: 1 });

  const [systemErrors, setSystemErrors] = useState<any[]>([]);
  const [errorsMeta, setErrorsMeta] = useState<PaginationMeta>(EMPTY_META);
  const [errorFilters, setErrorFilters] = useState({ status: 'unresolved', search: '', page: 1 });
  const [selectedError, setSelectedError] = useState<any | null>(null);
  const [resolvingError, setResolvingError] = useState(false);
  const [resolutionNotes, setResolutionNotes] = useState('');

  const [securityEvents, setSecurityEvents] = useState<any[]>([]);
  const [secMeta, setSecMeta] = useState<PaginationMeta>(EMPTY_META);
  const [secPage, setSecPage] = useState(1);
  const [secSearch, setSecSearch] = useState('');
  const [secStatus, setSecStatus] = useState('');

  const [healthData, setHealthData] = useState<any>(null);

  const [integrityReport, setIntegrityReport] = useState<any>(null);
  const [retentionDays, setRetentionDays] = useState(30);

  const [copiedField, setCopiedField] = useState<string | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  /* ----- Loaders ----- */

  const loadOverview = useCallback(async (from = dateFrom, to = dateTo) => {
    setLoadingOverview(true);
    try {
      const params: any = {};
      if (from) params.from = from;
      if (to) params.to = to;
      const res = await apiClient.getMonitoringOverview(params);
      if (!mountedRef.current) return;
      if (res?.success) setOverviewData(res.data);
    } catch (err: any) {
      if (mountedRef.current) showError('Failed to load overview', err?.message || 'Server error');
    } finally {
      if (mountedRef.current) setLoadingOverview(false);
    }
  }, [dateFrom, dateTo, showError]);

  const loadAuditLogs = useCallback(async (page: number, from = dateFrom, to = dateTo, overrideFilters?: typeof auditFilters) => {
    setLoadingAudit(true);
    try {
      const filters = overrideFilters ?? auditFilters;
      const params: any = { page, per_page: 20 };
      const { search, module, status } = filters;
      if (search) params.search = search;
      if (module) params.module = module;
      if (status) params.status = status;
      if (from) params.from = from;
      if (to) params.to = to;

      const res: any = await apiClient.getAuditLogs(params);
      if (!mountedRef.current) return;

      if (res && Array.isArray(res.data) && res.meta) {
        setAuditLogs(res.data);
        setAuditMeta(coerceMeta(res.meta));
      } else if (Array.isArray(res)) {
        setAuditLogs(res);
        setAuditMeta({ current_page: page, last_page: 1, total: res.length });
      }
    } catch (err: any) {
      if (mountedRef.current) showError('Failed to load audit logs', err?.message || 'Server error');
    } finally {
      if (mountedRef.current) setLoadingAudit(false);
    }
  }, [auditFilters, dateFrom, dateTo, showError]);

  const loadApiRequests = useCallback(async (page: number, from = dateFrom, to = dateTo, overrideFilters?: typeof apiFilters) => {
    setLoadingApi(true);
    try {
      const filters = overrideFilters ?? apiFilters;
      const params: any = { page, per_page: 25 };
      const { search, method, status_code } = filters;
      if (search) params.search = search;
      if (method) params.method = method;
      if (status_code) params.status_code = status_code;
      if (from) params.from = from;
      if (to) params.to = to;

      const res = await apiClient.getMonitoringApiRequests(params);
      if (!mountedRef.current) return;
      if (res?.success) {
        setApiRequests(res.data || []);
        setApiMeta(coerceMeta(res.meta));
        if (res.analytics) {
          setApiAnalytics({
            top_endpoints: res.analytics.top_endpoints || [],
            slowest_endpoints: res.analytics.slowest_endpoints || [],
          });
        }
      }
    } catch (err: any) {
      if (mountedRef.current) showError('Failed to load API telemetry', err?.message || 'Server error');
    } finally {
      if (mountedRef.current) setLoadingApi(false);
    }
  }, [apiFilters, dateFrom, dateTo, showError]);

  const loadErrors = useCallback(async (page: number, from = dateFrom, to = dateTo, overrideFilters?: typeof errorFilters) => {
    setLoadingErrors(true);
    try {
      const filters = overrideFilters ?? errorFilters;
      const params: any = { page, per_page: 20 };
      const { status, search } = filters;
      if (status) params.status = status;
      if (search) params.search = search;
      if (from) params.from = from;
      if (to) params.to = to;

      const res = await apiClient.getMonitoringErrors(params);
      if (!mountedRef.current) return;
      if (res?.success) {
        setSystemErrors(res.data || []);
        setErrorsMeta(coerceMeta(res.meta));
      }
    } catch (err: any) {
      if (mountedRef.current) showError('Failed to load system errors', err?.message || 'Server error');
    } finally {
      if (mountedRef.current) setLoadingErrors(false);
    }
  }, [errorFilters, dateFrom, dateTo, showError]);

  const loadSecurityEvents = useCallback(async (page: number, from = dateFrom, to = dateTo, search = secSearch, status = secStatus) => {
    setLoadingSecurity(true);
    try {
      const params: any = { page, per_page: 20 };
      if (search) params.search = search;
      if (status) params.status = status;
      if (from) params.from = from;
      if (to) params.to = to;

      const res = await apiClient.getMonitoringSecurityEvents(params);
      if (!mountedRef.current) return;
      if (res?.success) {
        setSecurityEvents(res.data || []);
        setSecMeta(coerceMeta(res.meta));
      }
    } catch (err: any) {
      if (mountedRef.current) showError('Failed to load security events', err?.message || 'Server error');
    } finally {
      if (mountedRef.current) setLoadingSecurity(false);
    }
  }, [dateFrom, dateTo, secSearch, secStatus, showError]);

  const loadHealth = useCallback(async () => {
    setLoadingHealth(true);
    try {
      const res = await apiClient.getMonitoringHealth();
      if (!mountedRef.current) return;
      if (res?.success) setHealthData(res.data);
    } catch (err: any) {
      if (mountedRef.current) showError('Failed to load health status', err?.message || 'Server error');
    } finally {
      if (mountedRef.current) setLoadingHealth(false);
    }
  }, [showError]);

  /* ----- Tab switch (single fetch, uses persisted page) ----- */

  useEffect(() => {
    switch (activeTab) {
      case 'overview': if (canViewMonitoring) void loadOverview(); break;
      case 'audit':    if (canViewAudit || canViewMonitoring) void loadAuditLogs(auditFilters.page); break;
      case 'api':      if (canViewMonitoring) void loadApiRequests(apiFilters.page); break;
      case 'errors':   if (canViewMonitoring) void loadErrors(errorFilters.page); break;
      case 'security': if (canViewAudit || canViewMonitoring) void loadSecurityEvents(secPage); break;
      case 'health':   if (canViewMonitoring) void loadHealth(); break;
      // integrity: no auto-fetch
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, canViewMonitoring, canViewAudit]);

  /* ----- Date & Preset Handlers ----- */

  const handlePresetSelect = useCallback(
    (preset: DatePreset) => {
      setDatePreset(preset);
      if (preset === 'custom') return;
      const { from, to } = getPresetDates(preset);
      setDateFrom(from);
      setDateTo(to);
      switch (activeTab) {
        case 'overview': if (canViewMonitoring) void loadOverview(from, to); break;
        case 'audit':    if (canViewAudit || canViewMonitoring) void loadAuditLogs(1, from, to); break;
        case 'api':      if (canViewMonitoring) void loadApiRequests(1, from, to); break;
        case 'errors':   if (canViewMonitoring) void loadErrors(1, from, to); break;
        case 'security': if (canViewAudit || canViewMonitoring) void loadSecurityEvents(1, from, to); break;
      }
    },
    [activeTab, canViewMonitoring, canViewAudit, loadOverview, loadAuditLogs, loadApiRequests, loadErrors, loadSecurityEvents]
  );

  const handleCustomDateChange = useCallback(
    (from: string, to: string) => {
      setDatePreset('custom');
      setDateFrom(from);
      setDateTo(to);
      if ((from && to) || (!from && !to)) {
        switch (activeTab) {
          case 'overview': if (canViewMonitoring) void loadOverview(from, to); break;
          case 'audit':    if (canViewAudit || canViewMonitoring) void loadAuditLogs(1, from, to); break;
          case 'api':      if (canViewMonitoring) void loadApiRequests(1, from, to); break;
          case 'errors':   if (canViewMonitoring) void loadErrors(1, from, to); break;
          case 'security': if (canViewAudit || canViewMonitoring) void loadSecurityEvents(1, from, to); break;
        }
      }
    },
    [activeTab, canViewMonitoring, canViewAudit, loadOverview, loadAuditLogs, loadApiRequests, loadErrors, loadSecurityEvents]
  );

  /* ----- Working Reset Action ----- */

  const handleResetFilters = useCallback(() => {
    setResettingFilters(true);
    setDatePreset('24h');
    setDateFrom('');
    setDateTo('');
    const cleanAudit = { search: '', module: '', status: '', page: 1 };
    const cleanApi = { search: '', method: '', status_code: '', page: 1 };
    const cleanErrors = { status: 'unresolved', search: '', page: 1 };
    setAuditFilters(cleanAudit);
    setApiFilters(cleanApi);
    setErrorFilters(cleanErrors);
    setSecSearch('');
    setSecStatus('');
    setSecPage(1);

    // Immediately trigger reload with cleared filters
    switch (activeTab) {
      case 'overview': if (canViewMonitoring) void loadOverview('', ''); break;
      case 'audit':    if (canViewAudit || canViewMonitoring) void loadAuditLogs(1, '', '', cleanAudit); break;
      case 'api':      if (canViewMonitoring) void loadApiRequests(1, '', '', cleanApi); break;
      case 'errors':   if (canViewMonitoring) void loadErrors(1, '', '', cleanErrors); break;
      case 'security': if (canViewAudit || canViewMonitoring) void loadSecurityEvents(1, '', '', '', ''); break;
      case 'health':   if (canViewMonitoring) void loadHealth(); break;
    }

    setTimeout(() => {
      if (mountedRef.current) setResettingFilters(false);
    }, 400);

    showSuccess('Filters Reset', 'All date and filter parameters reset to default live state.');
  }, [activeTab, canViewMonitoring, canViewAudit, loadOverview, loadAuditLogs, loadApiRequests, loadErrors, loadSecurityEvents, loadHealth, showSuccess]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (datePreset !== '24h' || Boolean(dateFrom) || Boolean(dateTo)) count++;
    if (activeTab === 'audit') {
      if (auditFilters.search) count++;
      if (auditFilters.module) count++;
      if (auditFilters.status) count++;
    } else if (activeTab === 'api') {
      if (apiFilters.search) count++;
      if (apiFilters.method) count++;
      if (apiFilters.status_code) count++;
    } else if (activeTab === 'errors') {
      if (errorFilters.search) count++;
      if (errorFilters.status && errorFilters.status !== 'unresolved') count++;
    } else if (activeTab === 'security') {
      if (secSearch) count++;
      if (secStatus) count++;
    }
    return count;
  }, [datePreset, dateFrom, dateTo, activeTab, auditFilters, apiFilters, errorFilters, secSearch, secStatus]);

  /* ----- Pagination helpers (single source of truth) ----- */

  const goToAuditPage = useCallback((page: number) => {
    setAuditFilters((prev) => ({ ...prev, page }));
    void loadAuditLogs(page);
  }, [loadAuditLogs]);

  const applyAuditFilters = useCallback((patch: Partial<typeof auditFilters>) => {
    const next = { ...auditFilters, ...patch, page: 1 };
    setAuditFilters(next);
    void loadAuditLogs(1, dateFrom, dateTo, next);
  }, [auditFilters, dateFrom, dateTo, loadAuditLogs]);

  const goToApiPage = useCallback((page: number) => {
    setApiFilters((prev) => ({ ...prev, page }));
    void loadApiRequests(page);
  }, [loadApiRequests]);

  const applyApiFilters = useCallback((patch: Partial<typeof apiFilters>) => {
    const next = { ...apiFilters, ...patch, page: 1 };
    setApiFilters(next);
    void loadApiRequests(1, dateFrom, dateTo, next);
  }, [apiFilters, dateFrom, dateTo, loadApiRequests]);

  const goToErrorPage = useCallback((page: number) => {
    setErrorFilters((prev) => ({ ...prev, page }));
    void loadErrors(page);
  }, [loadErrors]);

  const applyErrorFilters = useCallback((patch: Partial<typeof errorFilters>) => {
    const next = { ...errorFilters, ...patch, page: 1 };
    setErrorFilters(next);
    void loadErrors(1, dateFrom, dateTo, next);
  }, [errorFilters, dateFrom, dateTo, loadErrors]);

  const goToSecPage = useCallback((page: number) => {
    setSecPage(page);
    void loadSecurityEvents(page);
  }, [loadSecurityEvents]);

  /* ----- Current tab loading ----- */

  const currentTabLoading = useMemo(() => {
    switch (activeTab) {
      case 'overview': return loadingOverview;
      case 'audit': return loadingAudit;
      case 'api': return loadingApi;
      case 'errors': return loadingErrors;
      case 'security': return loadingSecurity;
      case 'health': return loadingHealth;
      default: return false;
    }
  }, [activeTab, loadingOverview, loadingAudit, loadingApi, loadingErrors, loadingSecurity, loadingHealth]);

  const refreshCurrentTab = useCallback(() => {
    switch (activeTab) {
      case 'overview': return canViewMonitoring ? loadOverview() : Promise.resolve();
      case 'audit': return (canViewAudit || canViewMonitoring) ? loadAuditLogs(auditFilters.page) : Promise.resolve();
      case 'api': return canViewMonitoring ? loadApiRequests(apiFilters.page) : Promise.resolve();
      case 'errors': return canViewMonitoring ? loadErrors(errorFilters.page) : Promise.resolve();
      case 'security': return (canViewAudit || canViewMonitoring) ? loadSecurityEvents(secPage) : Promise.resolve();
      case 'health': return canViewMonitoring ? loadHealth() : Promise.resolve();
      default: return Promise.resolve();
    }
  }, [activeTab, canViewMonitoring, canViewAudit, auditFilters.page, apiFilters.page, errorFilters.page, secPage, loadOverview, loadAuditLogs, loadApiRequests, loadErrors, loadSecurityEvents, loadHealth]);

  /* ----- Error resolution ----- */

  useEffect(() => { setResolutionNotes(''); }, [selectedError?.id]);

  const handleUpdateErrorStatus = useCallback(async (status: 'acknowledged' | 'resolved') => {
    if (!canManage) {
      showError('Permission Denied', 'You need system.monitoring.manage permission to modify system error status.');
      return;
    }
    if (!selectedError) return;
    if (status === 'resolved' && !resolutionNotes.trim()) {
      showError('Resolution notes required', 'Please add notes before marking the error resolved.');
      return;
    }
    setResolvingError(true);
    try {
      const res = await apiClient.updateMonitoringErrorStatus(selectedError.id, status, resolutionNotes);
      if (res?.success) {
        showSuccess('Status updated', `Error marked as ${status}.`);
        setSelectedError(null);
        setResolutionNotes('');
        void loadErrors(errorFilters.page);
        void loadOverview();
      }
    } catch (err: any) {
      showError('Failed to update status', err?.message || 'Error occurred');
    } finally {
      setResolvingError(false);
    }
  }, [canManage, selectedError, resolutionNotes, errorFilters.page, loadErrors, loadOverview, showError, showSuccess]);

  /* ----- Integrity + retention ----- */

  const handleVerifyIntegrity = useCallback(async () => {
    if (!canVerifyIntegrity) {
      showError('Permission Denied', 'You need system.audit.view permission to verify ledger integrity.');
      return;
    }
    setVerifyingIntegrity(true);
    try {
      const res = await apiClient.verifyAuditIntegrity();
      if (res?.success) {
        setIntegrityReport(res.data);
        if (res.data?.status === 'verified') {
          showSuccess('Audit integrity verified', `All ${res.data.total_checked} records matched the hash chain.`);
        } else {
          showError('Integrity warning', `Detected ${res.data?.tampered_count ?? 0} altered record(s)!`);
        }
      }
    } catch (err: any) {
      showError('Integrity verification failed', err?.message || 'Error');
    } finally {
      setVerifyingIntegrity(false);
    }
  }, [canVerifyIntegrity, showError, showSuccess]);

  const handlePruneTelemetry = useCallback(async () => {
    if (!canManage) {
      showError('Permission Denied', 'You need system.monitoring.manage permission to execute retention cleanup.');
      return;
    }
    if (!window.confirm(`Prune API telemetry + resolved errors older than ${retentionDays} days? Business and security audit logs are excluded.`)) return;
    setPruningTelemetry(true);
    try {
      const res = await apiClient.pruneMonitoringTelemetry(retentionDays);
      if (res?.success) {
        showSuccess('Retention cleanup done', res.message || 'Telemetry pruned.');
        void loadOverview();
        // Refresh the currently-visible tab too
        if (activeTab === 'errors') void loadErrors(errorFilters.page);
        if (activeTab === 'api') void loadApiRequests(apiFilters.page);
      }
    } catch (err: any) {
      showError('Pruning failed', err?.message || 'Error');
    } finally {
      setPruningTelemetry(false);
    }
  }, [canManage, retentionDays, activeTab, errorFilters.page, apiFilters.page, loadOverview, loadErrors, loadApiRequests, showError, showSuccess]);

  const handleResetTelemetry = useCallback(async () => {
    if (!canManage) {
      showError('Permission Denied', 'You need system.monitoring.manage permission to reset telemetry.');
      return;
    }
    if (!window.confirm('WARNING: Are you sure you want to completely reset API request telemetry logs and resolved errors? This will wipe high-volume telemetry while preserving immutable business & audit records.')) {
      return;
    }
    setResettingTelemetry(true);
    try {
      const res = await apiClient.resetMonitoringTelemetry();
      if (res?.success) {
        showSuccess('Telemetry Reset Complete', res.message || 'API request logs and resolved errors cleared.');
        void loadOverview('', '');
        if (activeTab === 'api') void loadApiRequests(1, '', '');
        if (activeTab === 'errors') void loadErrors(1, '', '');
      }
    } catch (err: any) {
      showError('Reset failed', err?.message || 'Failed to execute telemetry reset.');
    } finally {
      if (mountedRef.current) setResettingTelemetry(false);
    }
  }, [canManage, activeTab, loadOverview, loadApiRequests, loadErrors, showError, showSuccess]);

  /* ----- Export ----- */

  const handleExportAudit = useCallback(async () => {
    if (!canExport) {
      showError('Permission Denied', 'You need system.audit.export permission to export audit logs.');
      return;
    }
    setExportingAudit(true);
    try {
      const exportParams: any = {};
      if (dateFrom) exportParams.from = dateFrom;
      if (dateTo) exportParams.to = dateTo;
      if (auditFilters.module) exportParams.module = auditFilters.module;
      if (auditFilters.status) exportParams.status = auditFilters.status;
      if (auditFilters.search) exportParams.search = auditFilters.search;

      // Preferred path — server-side streaming export
      try {
        const blob = await apiClient.exportAuditLogs(exportParams);
        downloadBlob(blob, `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`);
        showSuccess('Export complete', 'Audit logs exported.');
        return;
      } catch { /* fall through to client-side */ }

      // Fallback — use loaded state, or fetch fresh if empty
      let logs = auditLogs;
      if (logs.length === 0 || dateFrom || dateTo || auditFilters.search || auditFilters.module) {
        try {
          const res: any = await apiClient.getAuditLogs({ page: 1, per_page: 500, ...exportParams });
          logs = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
        } catch { /* */ }
      }
      if (logs.length === 0) {
        showError('Export failed', 'No audit logs available to export.');
        return;
      }

      const headers = ['Event ID','Timestamp','Module','Action','Status','User Name','User Email','Role','IP Address','HTTP Method','Route','Resource Type','Resource ID','Message'];
      const rows = logs.map((l: any) => [
        escapeCsvCell(l.event_id || l.id),
        escapeCsvCell(l.timestamp),
        escapeCsvCell(l.module),
        escapeCsvCell(l.action),
        escapeCsvCell(l.status),
        escapeCsvCell(l.user_name || l.user?.name),
        escapeCsvCell(l.user_email || l.user?.email),
        escapeCsvCell(l.user_role || l.user?.role),
        escapeCsvCell(l.ip_address),
        escapeCsvCell(l.http_method),
        escapeCsvCell(l.route_path),
        escapeCsvCell(l.resource_type),
        escapeCsvCell(l.resource_id),
        escapeCsvCell(l.message),
      ]);

      const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
      downloadBlob(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`);
      showSuccess('Export complete', 'Audit logs exported.');
    } catch (err: any) {
      showError('Export failed', err?.message || 'Could not export audit logs.');
    } finally {
      setExportingAudit(false);
    }
  }, [auditLogs, showError, showSuccess]);

  /* ----- Copy to clipboard ----- */

  const copyField = useCallback(async (field: string, value: string | null | undefined) => {
    if (!value) return;
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedField(field);
      setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 1500);
    } else {
      showError('Copy failed', 'Clipboard access was blocked.');
    }
  }, [showError]);

  /* ----- Chart maxValue memo ----- */

  const hourlyMaxValue = useMemo(() => {
    const trend = overviewData?.charts?.hourly_trend;
    if (!Array.isArray(trend) || trend.length === 0) return 10;
    return Math.max(...trend.map((h: any) => Number(h?.requests) || 1), 10);
  }, [overviewData]);

  /* ========================================================================
   * RENDER
   * ===================================================================== */

  if (!canViewPage) {
    return <PermissionDeniedPage />;
  }

  return (
    <div className="min-h-full bg-[#f8fafc] text-slate-800 p-3 sm:p-4 lg:p-6 mx-auto w-full max-w-[1900px]">
      {/* Header */}
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
            <Activity className="h-5 w-5 text-indigo-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              System Audit & Monitoring
            </h1>
            <p className="text-xs text-slate-500">
              Enterprise observability, user activity, API telemetry & backend health
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline" size="sm"
            onClick={() => void refreshCurrentTab()}
            disabled={currentTabLoading || activeTab === 'integrity'}
            className="h-9 gap-1.5 text-xs text-slate-700"
            aria-label="Refresh current view"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${currentTabLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>

          {canExport && (
            <Button
              variant="outline" size="sm"
              onClick={handleExportAudit}
              disabled={exportingAudit}
              className="h-9 gap-1.5 text-xs text-slate-700 hover:bg-slate-50"
              aria-label="Export audit logs as CSV"
            >
              <Download className={`h-3.5 w-3.5 text-slate-500 ${exportingAudit ? 'animate-bounce' : ''}`} />
              {exportingAudit ? 'Exporting…' : 'Export CSV'}
            </Button>
          )}

          {canManage && (
            <Button
              variant="outline" size="sm"
              onClick={handleResetTelemetry}
              disabled={resettingTelemetry}
              className="h-9 gap-1.5 text-xs text-rose-700 border-rose-200 hover:bg-rose-50 hover:text-rose-800"
              aria-label="Reset telemetry logs"
              title="Reset/purge API request telemetry and resolved error logs"
            >
              <Trash2 className={`h-3.5 w-3.5 text-rose-600 ${resettingTelemetry ? 'animate-spin' : ''}`} />
              {resettingTelemetry ? 'Resetting…' : 'Reset Logs'}
            </Button>
          )}
        </div>
      </div>

      {/* Date Filter & Operational Reset Bar */}
      <div className="mb-5 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Presets and Pickers */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mr-1">
              <Calendar className="h-4 w-4 text-indigo-500" />
              <span>Date Filter:</span>
            </div>

            {/* Quick Preset Buttons */}
            <div className="flex flex-wrap items-center rounded-lg bg-slate-100 p-0.5 text-xs">
              {(
                [
                  { id: '24h', label: 'Last 24h' },
                  { id: 'today', label: 'Today' },
                  { id: 'yesterday', label: 'Yesterday' },
                  { id: '7d', label: '7 Days' },
                  { id: '30d', label: '30 Days' },
                  { id: 'custom', label: 'Custom' },
                ] as const
              ).map((preset) => {
                const isActive = datePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handlePresetSelect(preset.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-all ${
                      isActive
                        ? 'bg-white text-indigo-700 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Date Inputs */}
            <div className="flex flex-wrap items-center gap-1.5 ml-1">
              <span className="text-[11px] text-slate-400">From</span>
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => handleCustomDateChange(e.target.value, dateTo)}
                className="h-8 w-34 text-xs font-mono bg-slate-50 border-slate-200"
                aria-label="From date"
              />
              <span className="text-[11px] text-slate-400">To</span>
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => handleCustomDateChange(dateFrom, e.target.value)}
                className="h-8 w-34 text-xs font-mono bg-slate-50 border-slate-200"
                aria-label="To date"
              />
            </div>
          </div>

          {/* Action Controls: Reset Button & Active Filters Badge */}
          <div className="flex items-center gap-2 self-end lg:self-auto">
            {activeFilterCount > 0 && (
              <Badge variant="outline" className="text-[11px] font-normal bg-indigo-50/70 text-indigo-700 border-indigo-200">
                <Filter className="mr-1 h-3 w-3 inline text-indigo-500" />
                {activeFilterCount} active {activeFilterCount === 1 ? 'filter' : 'filters'}
              </Badge>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={handleResetFilters}
              disabled={resettingFilters}
              className="h-8 gap-1.5 text-xs font-medium text-rose-700 border-rose-200 hover:bg-rose-50 hover:text-rose-800"
              title="Reset all filters and dates back to live defaults"
            >
              <RotateCcw className={`h-3.5 w-3.5 text-rose-600 ${resettingFilters ? 'animate-spin' : ''}`} />
              Reset Filters
            </Button>
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="mb-6 flex border-b border-slate-200 overflow-x-auto text-sm font-medium" role="tablist">
        {availableTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs sm:text-sm whitespace-nowrap transition-colors ${
                isActive
                  ? 'border-indigo-600 font-semibold text-indigo-600'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ------------------------------------------------------------------
       * TAB: OVERVIEW
       * -------------------------------------------------------------- */}
      {activeTab === 'overview' && (
        <div className="space-y-6" aria-live="polite">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: datePreset === '24h' && !dateFrom && !dateTo ? 'API Requests (24h)' : 'API Requests (Range)', value: overviewData?.kpis?.total_requests?.toLocaleString() ?? '—', sub: `${overviewData?.kpis?.successful_requests ?? 0} ok`, subCls: 'text-emerald-600' },
              { label: 'API Error Rate', value: `${overviewData?.kpis?.error_rate_percent ?? 0}%`, sub: `${overviewData?.kpis?.failed_requests ?? 0} failures`, subCls: 'text-rose-500' },
              { label: 'Avg Latency', value: `${overviewData?.kpis?.avg_duration_ms ?? 0} ms`, sub: `${overviewData?.kpis?.slow_requests ?? 0} slow (>500ms)`, subCls: 'text-amber-600' },
              { label: 'Security Events', value: overviewData?.kpis?.security_events ?? 0, sub: `${overviewData?.kpis?.failed_logins ?? 0} failed logins`, subCls: 'text-rose-500' },
              { label: 'Active Errors', value: overviewData?.kpis?.active_errors ?? 0, sub: `${overviewData?.kpis?.failed_jobs ?? 0} failed jobs`, subCls: 'text-slate-500' },
            ].map((k) => (
              <Card key={k.label} className="border-slate-200/80 shadow-xs">
                <CardContent className="p-4">
                  <span className="text-[11px] font-medium text-slate-500">{k.label}</span>
                  <p className="mt-1 text-xl font-bold text-slate-900">{k.value}</p>
                  <div className={`mt-1 text-[11px] ${k.subCls}`}>{k.sub}</div>
                </CardContent>
              </Card>
            ))}

            <Card className="border-slate-200/80 shadow-xs">
              <CardContent className="p-4">
                <span className="text-[11px] font-medium text-slate-500">Database Status</span>
                <div className="mt-1 flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${overviewData?.kpis?.database_status === 'healthy' ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                  <p className="text-base font-bold capitalize text-slate-900">{overviewData?.kpis?.database_status ?? 'Connected'}</p>
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  {overviewData?.system_health?.database?.version ?? '—'}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="border-slate-200/80 lg:col-span-2 shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center justify-between">
                  <span>{datePreset === '24h' && !dateFrom && !dateTo ? '24-Hour API Activity' : 'API Activity Trend'}</span>
                  <span className="text-xs font-normal text-slate-500">{datePreset === '24h' && !dateFrom && !dateTo ? 'Hourly telemetry' : 'Time-series telemetry'}</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-52 w-full pt-4">
                  {overviewData?.charts?.hourly_trend?.length > 0 ? (
                    <div className="flex h-full items-end gap-1.5 sm:gap-2">
                      {overviewData.charts.hourly_trend.map((item: any, idx: number) => {
                        const heightPct = Math.min(Math.round(((item.requests || 0) / hourlyMaxValue) * 100), 100);
                        const hasErrors = (item.errors || 0) > 0;
                        return (
                          <div key={idx} className="group relative flex-1 flex flex-col items-center h-full justify-end">
                            <div className="absolute -top-10 hidden group-hover:flex flex-col items-center z-10 bg-slate-900 text-white text-[10px] px-2 py-1 rounded shadow-lg whitespace-nowrap">
                              <span>{item.hour}: {item.requests} reqs</span>
                              {hasErrors && <span className="text-rose-400">{item.errors} errors</span>}
                            </div>
                            <div
                              style={{ height: `${Math.max(heightPct, 4)}%` }}
                              className={`w-full rounded-t transition-all ${hasErrors ? 'bg-amber-500' : 'bg-indigo-600'} group-hover:bg-indigo-700`}
                            />
                            <span className="text-[9px] text-slate-400 mt-1 truncate">
                              {idx % 4 === 0 ? item.hour : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-slate-400">
                      No request telemetry recorded in the past 24 hours.
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="border-slate-200/80 shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-slate-900">HTTP Status Distribution</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 pt-2">
                {overviewData?.charts?.status_distribution && Object.keys(overviewData.charts.status_distribution).length > 0 ? (
                  Object.entries(overviewData.charts.status_distribution).map(([cat, count]: [string, any]) => (
                    <div key={cat} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-slate-700">{cat}</span>
                        <span className="text-slate-500">{count} reqs</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            cat.includes('2xx') ? 'bg-emerald-500' :
                            cat.includes('4xx') ? 'bg-amber-500' :
                            cat.includes('5xx') ? 'bg-rose-500' : 'bg-indigo-500'
                          }`}
                          style={{ width: `${Math.min(Math.round((count / (overviewData?.kpis?.total_requests || 1)) * 100), 100)}%` }}
                        />
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-400 py-6 text-center">No HTTP telemetry available yet.</p>
                )}

                <div className="pt-4 border-t border-slate-100">
                  <h4 className="text-xs font-semibold text-slate-800 mb-2">Module Audit Volume (24h)</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {overviewData?.charts?.module_activity && Object.entries(overviewData.charts.module_activity).map(([mod, cnt]: [string, any]) => (
                      <span key={mod} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700">
                        <span className="capitalize">{mod}</span>
                        <span className="rounded-full bg-white px-1.5 text-[10px] text-slate-500 shadow-sm">{cnt}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------
       * TAB: AUDIT
       * -------------------------------------------------------------- */}
      {activeTab === 'audit' && (
        <Card className="border-slate-200/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-slate-100">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base font-semibold text-slate-900">ERP Activity Audit Trail</CardTitle>
                <p className="text-xs text-slate-500">Append-only business operations and security events with actor attribution</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-48 sm:w-60">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <Input
                    placeholder="Search action, user, IP…"
                    value={auditFilters.search}
                    onChange={(e) => setAuditFilters((p) => ({ ...p, search: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === 'Enter') applyAuditFilters({ search: auditFilters.search }); }}
                    className="h-8 pl-8 text-xs"
                    aria-label="Search audit logs"
                  />
                </div>
                <select
                  value={auditFilters.module}
                  onChange={(e) => applyAuditFilters({ module: e.target.value })}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                  aria-label="Filter by module"
                >
                  <option value="">All Modules</option>
                  <option value="sales">Sales</option>
                  <option value="purchases">Purchases</option>
                  <option value="inventory">Inventory</option>
                  <option value="crm">CRM</option>
                  <option value="finance">Finance</option>
                  <option value="security">Security</option>
                  <option value="system">System</option>
                </select>
                <Button
                  size="sm"
                  onClick={() => applyAuditFilters({ search: auditFilters.search })}
                  className="h-8 w-8 p-0 bg-slate-900 text-white hover:bg-slate-800 shrink-0"
                  aria-label="Apply filter"
                  title="Apply filter"
                >
                  <Filter className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <tr>
                    <th className="py-2.5 px-3">Timestamp</th>
                    <th className="py-2.5 px-3">Actor</th>
                    <th className="py-2.5 px-3">Module</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3">Target</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingAudit && auditLogs.length === 0 ? (
                    <SkeletonRow cols={7} />
                  ) : auditLogs.length === 0 ? (
                    <tr><td colSpan={7} className="py-8 text-center text-slate-400">No audit events matched your filters.</td></tr>
                  ) : auditLogs.map((log) => (
                    <tr key={log.id || log.event_id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{formatDateTime(log.timestamp)}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{log.user?.name || log.user_name || 'System / Guest'}</div>
                        <div className="text-[11px] text-slate-400">{log.user?.email || log.user_email || log.ip_address || '—'}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="inline-block uppercase tracking-wider text-[10px] font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                          {log.module}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">{log.action}</td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {log.resource_type ? `${log.resource_type} #${log.resource_id}` : log.message}
                      </td>
                      <td className="py-2.5 px-3"><StatusBadge status={log.status} /></td>
                      <td className="py-2.5 px-3 text-right">
                        <Button variant="ghost" size="sm" onClick={() => setSelectedAuditLog(log)}
                          className="h-7 px-2 text-xs text-indigo-600 hover:text-indigo-800" aria-label="View audit event details">
                          <Eye className="h-3.5 w-3.5 mr-1" />
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar meta={auditMeta} onPage={goToAuditPage} suffix="events" />
          </CardContent>
        </Card>
      )}

      {/* ------------------------------------------------------------------
       * TAB: API TELEMETRY
       * -------------------------------------------------------------- */}
      {activeTab === 'api' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card className="border-slate-200/80 shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Zap className="h-4 w-4 text-amber-500" /> Most Frequently Accessed
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Method</th>
                      <th className="py-2 px-3">Endpoint</th>
                      <th className="py-2 px-3 text-right">Requests</th>
                      <th className="py-2 px-3 text-right">Avg Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {apiAnalytics.top_endpoints.length === 0 ? (
                      <tr><td colSpan={4} className="py-6 text-center text-slate-400">No endpoint data yet.</td></tr>
                    ) : apiAnalytics.top_endpoints.map((item: any, i: number) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="py-2 px-3"><MethodBadge method={item.method} /></td>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-800 truncate max-w-[220px]">{item.endpoint}</td>
                        <td className="py-2 px-3 text-right font-medium text-slate-900">{item.count}</td>
                        <td className="py-2 px-3 text-right"><LatencyBadge ms={item.avg_duration} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            <Card className="border-slate-200/80 shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Clock className="h-4 w-4 text-rose-500" /> Slowest Endpoints
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Method</th>
                      <th className="py-2 px-3">Endpoint</th>
                      <th className="py-2 px-3 text-right">Max (ms)</th>
                      <th className="py-2 px-3 text-right">Avg Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {apiAnalytics.slowest_endpoints.length === 0 ? (
                      <tr><td colSpan={4} className="py-6 text-center text-slate-400">No slow endpoints recorded.</td></tr>
                    ) : apiAnalytics.slowest_endpoints.map((item: any, i: number) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="py-2 px-3"><MethodBadge method={item.method} /></td>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-800 truncate max-w-[220px]">{item.endpoint}</td>
                        <td className="py-2 px-3 text-right text-rose-600 font-mono">{item.max_duration}</td>
                        <td className="py-2 px-3 text-right"><LatencyBadge ms={item.avg_duration} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>

          <Card className="border-slate-200/80 shadow-xs">
            <CardHeader className="pb-3 border-b border-slate-100">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base font-semibold text-slate-900">Live API Telemetry Feed</CardTitle>
                  <p className="text-xs text-slate-500">Request execution duration, status codes, and correlation IDs</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    placeholder="Search endpoint / IP…"
                    value={apiFilters.search}
                    onChange={(e) => setApiFilters((p) => ({ ...p, search: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === 'Enter') applyApiFilters({ search: apiFilters.search }); }}
                    className="h-8 w-44 text-xs"
                    aria-label="Search API requests"
                  />
                  <select
                    value={apiFilters.method}
                    onChange={(e) => applyApiFilters({ method: e.target.value })}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                    aria-label="Filter by HTTP method"
                  >
                    <option value="">All Methods</option>
                    {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                  <select
                    value={apiFilters.status_code}
                    onChange={(e) => applyApiFilters({ status_code: e.target.value })}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                    aria-label="Filter by status code"
                  >
                    <option value="">All Codes</option>
                    {['200','201','400','401','403','404','422','500'].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    onClick={() => applyApiFilters({ search: apiFilters.search })}
                    className="h-8 w-8 p-0 bg-slate-900 text-white hover:bg-slate-800 shrink-0"
                    aria-label="Apply filter"
                    title="Apply filter"
                  >
                    <Filter className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-medium">
                    <tr>
                      <th className="py-2.5 px-3">Time</th>
                      <th className="py-2.5 px-3">Method</th>
                      <th className="py-2.5 px-3">Endpoint</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Latency</th>
                      <th className="py-2.5 px-3">Client IP</th>
                      <th className="py-2.5 px-3">Correlation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loadingApi && apiRequests.length === 0 ? (
                      <SkeletonRow cols={7} />
                    ) : apiRequests.length === 0 ? (
                      <tr><td colSpan={7} className="py-8 text-center text-slate-400">No API requests match your filter.</td></tr>
                    ) : apiRequests.map((req) => (
                      <tr key={req.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{formatTimeOnly(req.created_at)}</td>
                        <td className="py-2.5 px-3"><MethodBadge method={req.method} /></td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-900 max-w-xs truncate">/{req.endpoint}</td>
                        <td className="py-2.5 px-3">
                          <span className={`font-mono text-[11px] font-semibold ${
                            req.status_code < 300 ? 'text-emerald-600' :
                            req.status_code < 400 ? 'text-blue-600' :
                            req.status_code < 500 ? 'text-amber-600' : 'text-rose-600'
                          }`}>{req.status_code}</span>
                        </td>
                        <td className="py-2.5 px-3"><LatencyBadge ms={req.duration_ms} /></td>
                        <td className="py-2.5 px-3 text-slate-500 font-mono text-[11px]">{req.ip_address || '—'}</td>
                        <td className="py-2.5 px-3 text-slate-400 font-mono text-[10px] max-w-[120px] truncate">{req.request_id}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PaginationBar meta={apiMeta} onPage={goToApiPage} suffix="requests" />
            </CardContent>
          </Card>
        </div>
      )}

      {/* ------------------------------------------------------------------
       * TAB: ERRORS
       * -------------------------------------------------------------- */}
      {activeTab === 'errors' && (
        <Card className="border-slate-200/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-slate-100">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base font-semibold text-slate-900">Application Exceptions</CardTitle>
                <p className="text-xs text-slate-500">Deduplicated errors with scrubbed stack traces and resolution tracking</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  placeholder="Search message / class…"
                  value={errorFilters.search}
                  onChange={(e) => setErrorFilters((p) => ({ ...p, search: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === 'Enter') applyErrorFilters({ search: errorFilters.search }); }}
                  className="h-8 w-44 text-xs"
                  aria-label="Search errors"
                />
                <select
                  value={errorFilters.status}
                  onChange={(e) => applyErrorFilters({ status: e.target.value })}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                  aria-label="Filter by status"
                >
                  <option value="">All Statuses</option>
                  <option value="unresolved">Unresolved</option>
                  <option value="acknowledged">Acknowledged</option>
                  <option value="resolved">Resolved</option>
                </select>
                <Button
                  size="sm"
                  onClick={() => applyErrorFilters({ search: errorFilters.search })}
                  className="h-8 w-8 p-0 bg-slate-900 text-white hover:bg-slate-800 shrink-0"
                  aria-label="Apply filter"
                  title="Apply filter"
                >
                  <Filter className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-medium">
                  <tr>
                    <th className="py-2.5 px-3">Exception</th>
                    <th className="py-2.5 px-3">Message</th>
                    <th className="py-2.5 px-3">Location</th>
                    <th className="py-2.5 px-3 text-center">Count</th>
                    <th className="py-2.5 px-3">Last Seen</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingErrors && systemErrors.length === 0 ? (
                    <SkeletonRow cols={7} />
                  ) : systemErrors.length === 0 ? (
                    <tr><td colSpan={7} className="py-8 text-center text-slate-400">No errors match this status. System is operating smoothly.</td></tr>
                  ) : systemErrors.map((err) => (
                    <tr key={err.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-mono text-[11px] font-semibold text-rose-700 max-w-[180px] truncate">{err.exception_class}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 max-w-xs truncate">{err.message}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 max-w-[160px] truncate">{err.file}:{err.line}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-800">{err.occurrence_count}</span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{formatDateTime(err.last_seen_at)}</td>
                      <td className="py-2.5 px-3"><StatusBadge status={err.status} /></td>
                      <td className="py-2.5 px-3 text-right">
                        <Button variant="ghost" size="sm" onClick={() => setSelectedError(err)}
                          className="h-7 px-2 text-xs text-indigo-600 hover:text-indigo-800" aria-label="Inspect error">
                          Inspect
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar meta={errorsMeta} onPage={goToErrorPage} suffix="error groups" />
          </CardContent>
        </Card>
      )}

      {/* ------------------------------------------------------------------
       * TAB: SECURITY
       * -------------------------------------------------------------- */}
      {activeTab === 'security' && (
        <Card className="border-slate-200/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-slate-100">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <ShieldAlert className="h-5 w-5 text-rose-600" /> Security Incidents & Access Violations
                </CardTitle>
                <p className="text-xs text-slate-500">Auth anomalies, permission denials, brute-force attempts, sensitive credential changes</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-48 sm:w-60">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <Input
                    placeholder="Search event, user, IP…"
                    value={secSearch}
                    onChange={(e) => setSecSearch(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') void loadSecurityEvents(1, dateFrom, dateTo, secSearch, secStatus); }}
                    className="h-8 pl-8 text-xs"
                    aria-label="Search security events"
                  />
                </div>
                <select
                  value={secStatus}
                  onChange={(e) => {
                    setSecStatus(e.target.value);
                    void loadSecurityEvents(1, dateFrom, dateTo, secSearch, e.target.value);
                  }}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                  aria-label="Filter by status"
                >
                  <option value="">All Statuses</option>
                  <option value="denied">Denied</option>
                  <option value="warning">Warning</option>
                  <option value="success">Success</option>
                </select>
                <Button
                  size="sm"
                  onClick={() => void loadSecurityEvents(1, dateFrom, dateTo, secSearch, secStatus)}
                  className="h-8 w-8 p-0 bg-slate-900 text-white hover:bg-slate-800 shrink-0"
                  aria-label="Apply filter"
                  title="Apply filter"
                >
                  <Filter className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-medium">
                  <tr>
                    <th className="py-2.5 px-3">Time</th>
                    <th className="py-2.5 px-3">Event</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3">IP</th>
                    <th className="py-2.5 px-3">Actor</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingSecurity && securityEvents.length === 0 ? (
                    <SkeletonRow cols={6} />
                  ) : securityEvents.length === 0 ? (
                    <tr><td colSpan={6} className="py-8 text-center text-slate-400">No security violations recorded.</td></tr>
                  ) : securityEvents.map((event) => (
                    <tr key={event.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{formatDateTime(event.created_at || event.timestamp)}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] font-semibold text-slate-800">{event.action}</td>
                      <td className="py-2.5 px-3 text-slate-900 max-w-sm truncate">{event.message}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">{event.ip_address || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-700">{event.user_email || event.user_name || 'Anonymous'}</td>
                      <td className="py-2.5 px-3"><StatusBadge status={event.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar meta={secMeta} onPage={goToSecPage} suffix="security events" />
          </CardContent>
        </Card>
      )}

      {/* ------------------------------------------------------------------
       * TAB: HEALTH
       * -------------------------------------------------------------- */}
      {activeTab === 'diagnostics' && canViewDiagnostics && (
        <ProductionDiagnosticsTab />
      )}

      {activeTab === 'health' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Live Health Diagnostics</h3>
              <p className="text-xs text-slate-500">Real-time status of host infrastructure, database & services</p>
            </div>
            <Button size="sm" onClick={() => void loadHealth()} disabled={loadingHealth}
              className="h-8 bg-slate-900 text-white text-xs hover:bg-slate-800" aria-label="Run health check">
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loadingHealth ? 'animate-spin' : ''}`} />
              Run Diagnostic
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            <Card className="border-slate-200/80 shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center justify-between">
                  <span className="flex items-center gap-2"><Database className="h-4 w-4 text-indigo-600" />Database</span>
                  <StatusBadge status={healthData?.database?.status || 'healthy'} />
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 pt-2 text-xs">
                {[
                  ['Latency', healthData?.database?.latency_ms != null ? `${healthData.database.latency_ms} ms` : '—'],
                  ['Version', healthData?.database?.version ?? '—'],
                  ['Tables', healthData?.database?.total_tables ?? '—'],
                  ['Data Size', healthData?.database?.size_mb != null ? `${healthData.database.size_mb} MB` : '—'],
                  ['Driver', healthData?.database?.driver ?? 'mysql'],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between py-1 border-b border-slate-100 last:border-0">
                    <span className="text-slate-500">{label}:</span>
                    <span className="font-mono font-medium text-slate-900">{value}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="border-slate-200/80 shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center justify-between">
                  <span className="flex items-center gap-2"><Zap className="h-4 w-4 text-amber-500" />Cache</span>
                  <StatusBadge status={healthData?.cache?.status || 'healthy'} />
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 pt-2 text-xs">
                {[
                  ['Driver', (healthData?.cache?.driver ?? 'file').toUpperCase()],
                  ['Latency', healthData?.cache?.latency_ms != null ? `${healthData.cache.latency_ms} ms` : '—'],
                  ['Writable', 'Yes'],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between py-1 border-b border-slate-100 last:border-0">
                    <span className="text-slate-500">{label}:</span>
                    <span className="font-mono font-medium text-slate-900">{value}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="border-slate-200/80 shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center justify-between">
                  <span className="flex items-center gap-2"><Layers className="h-4 w-4 text-blue-600" />Queues</span>
                  <StatusBadge status={healthData?.queue?.status || 'healthy'} />
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 pt-2 text-xs">
                {[
                  ['Driver', (healthData?.queue?.driver ?? 'sync').toUpperCase()],
                  ['Pending Jobs', healthData?.queue?.pending_jobs ?? 0],
                  ['Failed Jobs', healthData?.queue?.failed_jobs ?? 0],
                ].map(([label, value], i) => (
                  <div key={label} className={`flex justify-between py-1 ${i < 2 ? 'border-b border-slate-100' : ''}`}>
                    <span className="text-slate-500">{label}:</span>
                    <span className={`font-semibold ${String(label).includes('Failed') && Number(value) > 0 ? 'text-rose-600' : 'text-slate-900'}`}>{value}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="border-slate-200/80 shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center justify-between">
                  <span className="flex items-center gap-2"><HardDrive className="h-4 w-4 text-slate-600" />Storage</span>
                  <StatusBadge status={healthData?.storage?.status || 'healthy'} />
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 pt-2 text-xs">
                {[
                  ['App Disk', healthData?.storage?.path ?? 'storage/app'],
                  ['Free Space', healthData?.storage?.free_mb ? `${healthData.storage.free_mb} MB` : 'Available'],
                  ['Write Permission', 'Writable'],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between py-1 border-b border-slate-100 last:border-0">
                    <span className="text-slate-500">{label}:</span>
                    <span className="font-mono font-medium text-slate-900">{value}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="border-slate-200/80 shadow-xs lg:col-span-2">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-purple-600" />Runtime & Platform
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-4 pt-2 text-xs sm:grid-cols-3">
                {[
                  ['PHP Version', healthData?.runtime?.php_version ?? '—'],
                  ['Memory Usage', healthData?.runtime?.memory_usage_mb != null ? `${healthData.runtime.memory_usage_mb} MB` : '—'],
                  ['Peak Memory', healthData?.runtime?.memory_peak_mb != null ? `${healthData.runtime.memory_peak_mb} MB` : '—'],
                  ['Memory Limit', healthData?.runtime?.memory_limit ?? '—'],
                  ['OS', healthData?.runtime?.os ?? '—'],
                  ['OPcache', healthData?.runtime?.opcache_enabled ? 'Enabled' : 'Disabled'],
                ].map(([label, value]) => (
                  <div key={label}>
                    <span className="text-slate-500">{label}</span>
                    <p className="font-mono font-semibold text-slate-900">{value}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------
       * TAB: INTEGRITY
       * -------------------------------------------------------------- */}
      {activeTab === 'integrity' && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Card className="border-slate-200/80 shadow-xs">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Shield className="h-5 w-5 text-indigo-600" /> Cryptographic Hash-Chain Verification
              </CardTitle>
              <p className="text-xs text-slate-500">Verify sequential SHA-256 HMAC hash links to detect database tampering</p>
            </CardHeader>
            <CardContent className="space-y-4 pt-4 text-xs">
              <p className="leading-relaxed text-slate-600">
                Every business and security event is stamped with a chained cryptographic signature from the previous
                record's hash + secret salt. Any modification or deletion breaks the chain.
              </p>
              {integrityReport && (
                <div className={`p-3 rounded-lg border ${
                  integrityReport.status === 'verified'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-rose-200 bg-rose-50 text-rose-900'
                }`}>
                  <div className="flex items-center gap-2 font-semibold">
                    {integrityReport.status === 'verified'
                      ? <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      : <AlertTriangle className="h-4 w-4 text-rose-600" />}
                    <span>
                      {integrityReport.status === 'verified' ? 'Chain integrity verified' : 'Integrity violation detected'}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1 text-[11px]">
                    <div>Total Records Checked: <strong>{integrityReport.total_checked}</strong></div>
                    <div>Altered Records: <strong>{integrityReport.tampered_count}</strong></div>
                    <div>Verified At: {formatDateTime(integrityReport.verified_at)}</div>
                  </div>
                </div>
              )}
              {canVerifyIntegrity ? (
                <Button onClick={handleVerifyIntegrity} disabled={verifyingIntegrity}
                  className="bg-indigo-600 text-white hover:bg-indigo-700 text-xs h-9">
                  {verifyingIntegrity ? 'Verifying hashes…' : 'Run Chain Check'}
                </Button>
              ) : (
                <div className="text-xs text-slate-500 italic">
                  Cryptographic verification requires <code>system.audit.view</code> permission.
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-slate-200/80 shadow-xs">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Trash2 className="h-5 w-5 text-slate-600" /> Telemetry Retention
              </CardTitle>
              <p className="text-xs text-slate-500">Purge aged high-volume API logs & resolved errors</p>
            </CardHeader>
            <CardContent className="space-y-4 pt-4 text-xs">
              <p className="leading-relaxed text-slate-600">
                <strong className="text-slate-900">Note:</strong> Financial, business, and security audit logs are
                append-only and strictly excluded from pruning.
              </p>
              <div>
                <label htmlFor="retention-days" className="block text-xs font-medium text-slate-700 mb-1">
                  Prune records older than:
                </label>
                <select
                  id="retention-days"
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value))}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800"
                >
                  {[7, 14, 30, 60, 90].map((d) => (
                    <option key={d} value={d}>{d} Days{d === 30 ? ' (Recommended)' : ''}</option>
                  ))}
                </select>
              </div>

              {canManage ? (
                <>
                  <Button variant="destructive" onClick={handlePruneTelemetry} disabled={pruningTelemetry}
                    className="text-xs h-9">
                    {pruningTelemetry ? 'Cleaning…' : 'Execute Retention Cleanup'}
                  </Button>

                  <div className="pt-4 mt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <div className="font-semibold text-slate-900">Immediate Telemetry Reset</div>
                      <div className="text-[11px] text-slate-500">Wipe all transient API request logs & resolved errors now</div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleResetTelemetry}
                      disabled={resettingTelemetry}
                      className="text-xs h-8 text-rose-700 border-rose-300 hover:bg-rose-50 hover:text-rose-800 gap-1.5 self-start sm:self-auto"
                    >
                      <RotateCcw className={`h-3.5 w-3.5 text-rose-600 ${resettingTelemetry ? 'animate-spin' : ''}`} />
                      {resettingTelemetry ? 'Resetting…' : 'Reset All Telemetry'}
                    </Button>
                  </div>
                </>
              ) : (
                <div className="text-xs text-slate-500 italic bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                  Retention cleanup and telemetry purging require administrative <code>system.monitoring.manage</code> permission.
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ------------------------------------------------------------------
       * MODAL: AUDIT LOG DETAILS
       * -------------------------------------------------------------- */}
      {selectedAuditLog && (
        <ModalShell onClose={() => setSelectedAuditLog(null)} label="Audit event details">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                Audit Event
                <span className="font-mono text-xs text-slate-500">
                  #{selectedAuditLog.event_id?.slice(0, 8) || selectedAuditLog.id || '—'}
                </span>
                {selectedAuditLog.event_id && (
                  <button
                    onClick={() => copyField('event', selectedAuditLog.event_id)}
                    className="text-slate-400 hover:text-indigo-600 transition"
                    aria-label="Copy event ID"
                  >
                    {copiedField === 'event' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                )}
              </h3>
              <p className="text-slate-500 font-mono text-[11px]">{selectedAuditLog.action}</p>
            </div>
            <button onClick={() => setSelectedAuditLog(null)} className="text-slate-400 hover:text-slate-600 p-1" aria-label="Close">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-lg mt-4">
            <div>
              <span className="text-slate-400 block">Actor:</span>
              <span className="font-semibold text-slate-800">
                {selectedAuditLog.user_name || selectedAuditLog.user?.name || 'System'}
              </span>
              <span className="text-slate-500 block text-[11px]">
                {selectedAuditLog.user_email || selectedAuditLog.user?.email || '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Role:</span>
              <span className="font-semibold text-slate-800">
                {selectedAuditLog.user_role || selectedAuditLog.user?.role || 'User'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">IP & Method:</span>
              <span className="font-mono text-slate-700">
                {selectedAuditLog.http_method || 'POST'} · {selectedAuditLog.ip_address || '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Correlation ID:</span>
              <div className="flex items-center gap-1">
                <span className="font-mono text-[10px] text-slate-600 break-all">
                  {selectedAuditLog.request_id || '—'}
                </span>
                {selectedAuditLog.request_id && (
                  <button
                    onClick={() => copyField('request', selectedAuditLog.request_id)}
                    className="text-slate-400 hover:text-indigo-600"
                    aria-label="Copy correlation ID"
                  >
                    {copiedField === 'request' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  </button>
                )}
              </div>
            </div>
          </div>

          {(selectedAuditLog.previous_values || selectedAuditLog.changed_values) && (
            <div className="space-y-2 mt-4">
              <h4 className="font-semibold text-slate-900">Attribute Changes</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="border border-slate-200 rounded-lg p-3 bg-rose-50/30">
                  <span className="text-[11px] font-bold text-rose-700 block mb-1">Previous Values</span>
                  <pre className="font-mono text-[11px] text-slate-700 overflow-x-auto whitespace-pre-wrap max-h-64">
                    {JSON.stringify(selectedAuditLog.previous_values || {}, null, 2)}
                  </pre>
                </div>
                <div className="border border-slate-200 rounded-lg p-3 bg-emerald-50/30">
                  <span className="text-[11px] font-bold text-emerald-700 block mb-1">Changed Values</span>
                  <pre className="font-mono text-[11px] text-slate-700 overflow-x-auto whitespace-pre-wrap max-h-64">
                    {JSON.stringify(selectedAuditLog.changed_values || {}, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}

          <div className="pt-3 mt-4 border-t border-slate-100 flex justify-end">
            <Button variant="outline" size="sm" onClick={() => setSelectedAuditLog(null)} className="text-xs">
              Close
            </Button>
          </div>
        </ModalShell>
      )}

      {/* ------------------------------------------------------------------
       * MODAL: ERROR DETAILS & RESOLUTION
       * -------------------------------------------------------------- */}
      {selectedError && (
        <ModalShell onClose={() => setSelectedError(null)} label="Error details">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-rose-700 font-mono">{selectedError.exception_class}</h3>
              <p className="text-slate-500 font-mono text-[11px]">{selectedError.file}:{selectedError.line}</p>
            </div>
            <button onClick={() => setSelectedError(null)} className="text-slate-400 hover:text-slate-600 p-1" aria-label="Close">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="bg-slate-50 p-3 rounded-lg space-y-1 mt-4">
            <div className="font-medium text-slate-900">{selectedError.message}</div>
            <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-4 pt-1">
              <span>Occurrences: <strong>{selectedError.occurrence_count}</strong></span>
              <span>First: {formatDateTime(selectedError.first_seen_at)}</span>
              <span>Last: {formatDateTime(selectedError.last_seen_at)}</span>
            </div>
          </div>

          {selectedError.stack_trace && (
            <div className="space-y-1 mt-4">
              <span className="font-semibold text-slate-800">Scrubbed Stack Trace</span>
              <pre className="max-h-48 overflow-y-auto p-3 bg-slate-950 text-slate-200 font-mono text-[10px] rounded-lg">
                {selectedError.stack_trace}
              </pre>
            </div>
          )}

          {canManage ? (
            <>
              <div className="space-y-2 pt-2 mt-4 border-t border-slate-100">
                <label htmlFor="resolution-notes" className="font-semibold text-slate-800 block">
                  Resolution Notes <span className="text-rose-500">*</span>
                  <span className="text-slate-400 font-normal text-[11px]"> (required for "Resolved")</span>
                </label>
                <textarea
                  id="resolution-notes"
                  rows={2}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="e.g. Fixed null reference in migration / updated validation rule…"
                  disabled={resolvingError}
                  className="w-full rounded-lg border border-slate-200 p-2 text-xs text-slate-900 outline-none disabled:bg-slate-50"
                />
              </div>

              <div className="pt-2 mt-4 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => handleUpdateErrorStatus('acknowledged')} disabled={resolvingError}
                    className="bg-amber-600 text-white hover:bg-amber-700 text-xs h-8">
                    Acknowledge
                  </Button>
                  <Button size="sm" onClick={() => handleUpdateErrorStatus('resolved')}
                    disabled={resolvingError || !resolutionNotes.trim()}
                    className="bg-emerald-600 text-white hover:bg-emerald-700 text-xs h-8 disabled:opacity-50">
                    Mark Resolved
                  </Button>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setSelectedError(null)} className="text-xs">Close</Button>
              </div>
            </>
          ) : (
            <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-500 italic">
                Error resolution requires <code>system.monitoring.manage</code> permission.
              </span>
              <Button variant="ghost" size="sm" onClick={() => setSelectedError(null)} className="text-xs">Close</Button>
            </div>
          )}
        </ModalShell>
      )}
    </div>
  );
}

export default SystemAuditMonitoringPage;