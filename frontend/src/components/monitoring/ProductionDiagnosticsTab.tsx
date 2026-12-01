import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bug,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Power,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import apiClient from '../../api';
import { useAuthStore } from '../../store/auth';
import { useNotification } from '../NotificationContext';

export const ProductionDiagnosticsTab: React.FC = () => {
  const { showSuccess, showError } = useNotification();
  const can = useAuthStore((s) => s.hasAnyPermission);
  const isSuperAdmin = useAuthStore((s) => s.isSuperAdmin());

  const canEnable = isSuperAdmin && can(['debug.enable']);
  const canDisable = isSuperAdmin && can(['debug.disable']);
  const canManageSettings = isSuperAdmin && can(['debug.manage_settings']);
  const canViewEvents = can(['debug.view_errors', 'debug.view']);
  const canViewDetails = can(['debug.view_details', 'debug.view_errors']);
  const canResolve = can(['debug.resolve_incidents']);
  const canExport = can(['debug.export_logs', 'debug.view']);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);

  // Controls
  const [customMinutes, setCustomMinutes] = useState<string>('15');
  const [reason, setReason] = useState('');
  const [showConfirmModal, setShowConfirmModal] = useState<{ duration: number | null } | null>(null);

  // Events Log Viewer
  const [events, setEvents] = useState<any[]>([]);
  const [eventsPage, setEventsPage] = useState(1);
  const [eventsLastPage, setEventsLastPage] = useState(1);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIncident, setSelectedIncident] = useState<any>(null);
  const [relatedEvents, setRelatedEvents] = useState<any[]>([]);
  const [resolutionNotes, setResolutionNotes] = useState('');

  // Settings
  const [slowReqMs, setSlowReqMs] = useState(1000);
  const [slowQueryMs, setSlowQueryMs] = useState(300);
  const [captureSlowQueries, setCaptureSlowQueries] = useState(true);
  const [captureFrontendErrors, setCaptureFrontendErrors] = useState(true);
  const [captureValidation, setCaptureValidation] = useState(false);
  const [retentionDays, setRetentionDays] = useState(30);

  const loadStatusAndHealth = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, hRes]: any[] = await Promise.all([
        apiClient.getDiagnosticsStatus(),
        apiClient.getDiagnosticsHealth(),
      ]);
      const data = ovRes?.data;
      setOverview(data);
      setHealth(hRes?.data);
      if (data?.state) {
        setSlowReqMs(data.state.slow_request_threshold_ms ?? 1000);
        setSlowQueryMs(data.state.slow_query_threshold_ms ?? 300);
        setCaptureSlowQueries(Boolean(data.state.capture_slow_queries));
        setCaptureFrontendErrors(Boolean(data.state.capture_frontend_errors));
        setCaptureValidation(Boolean(data.state.capture_validation_failures));
        setRetentionDays(data.state.log_retention_days ?? 30);
      }
    } catch (err: unknown) {
      showError('Diagnostics Load Error', err instanceof Error ? err.message : 'Unable to load diagnostics status.');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  const loadEvents = useCallback(async () => {
    if (!canViewEvents) return;
    try {
      const res: any = await apiClient.getDiagnosticsEvents({
        page: eventsPage,
        per_page: 20,
        category: categoryFilter,
        severity: severityFilter,
        status: statusFilter,
        search: searchQuery.trim() || undefined,
      });
      setEvents(res?.data ?? []);
      setEventsLastPage(res?.meta?.last_page ?? 1);
    } catch {
      // Non-fatal
    }
  }, [canViewEvents, eventsPage, categoryFilter, severityFilter, statusFilter, searchQuery]);

  useEffect(() => {
    void loadStatusAndHealth();
  }, [loadStatusAndHealth]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const confirmEnable = async () => {
    if (!showConfirmModal) return;
    setBusy(true);
    try {
      const dur = showConfirmModal.duration;
      if (dur !== null && dur > 0) {
        await apiClient.temporaryEnableDiagnostics(dur, reason.trim() || `Temporary diagnostics (${dur} min)`);
        showSuccess('Diagnostics Enabled', `Production Diagnostics Mode enabled for ${dur} minutes.`);
      } else {
        await apiClient.enableDiagnostics({ reason: reason.trim() || 'Manual diagnostics activation' });
        showSuccess('Diagnostics Enabled', 'Production Diagnostics Mode is now ON (APP_DEBUG remains false).');
      }
      setShowConfirmModal(null);
      setReason('');
      await Promise.all([loadStatusAndHealth(), loadEvents()]);
    } catch (err: unknown) {
      showError('Enable Failed', err instanceof Error ? err.message : 'Unable to enable diagnostics.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    setBusy(true);
    try {
      await apiClient.disableDiagnostics('Manual disable from Diagnostics Control Panel');
      showSuccess('Diagnostics Disabled', 'Production Diagnostics Mode turned OFF.');
      await Promise.all([loadStatusAndHealth(), loadEvents()]);
    } catch (err: unknown) {
      showError('Disable Failed', err instanceof Error ? err.message : 'Unable to disable diagnostics.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiClient.updateDiagnosticsSettings({
        slow_request_threshold_ms: slowReqMs,
        slow_query_threshold_ms: slowQueryMs,
        capture_slow_queries: captureSlowQueries,
        capture_frontend_errors: captureFrontendErrors,
        capture_validation_failures: captureValidation,
        log_retention_days: retentionDays,
      });
      showSuccess('Saved', 'Diagnostic thresholds and retention settings updated.');
      await loadStatusAndHealth();
    } catch (err: unknown) {
      showError('Save Failed', err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleInspectIncident = async (id: number) => {
    if (!canViewDetails) return;
    try {
      const res: any = await apiClient.getDiagnosticsEventDetail(id);
      setSelectedIncident(res?.data ?? null);
      setRelatedEvents(res?.related ?? []);
      setResolutionNotes(res?.data?.resolution_notes || '');
    } catch (err: unknown) {
      showError('Load Error', err instanceof Error ? err.message : 'Unable to load incident details.');
    }
  };

  const handleResolve = async (id: number, targetStatus: 'reviewed' | 'resolved') => {
    try {
      await apiClient.resolveDiagnosticsEvent(id, { status: targetStatus, resolution_notes: resolutionNotes });
      showSuccess('Updated', `Incident marked as ${targetStatus}.`);
      setSelectedIncident(null);
      await loadEvents();
    } catch (err: unknown) {
      showError('Update Failed', err instanceof Error ? err.message : 'Unable to update incident.');
    }
  };

  const handleReopen = async (id: number) => {
    try {
      await apiClient.reopenDiagnosticsEvent(id);
      showSuccess('Reopened', 'Incident reopened.');
      setSelectedIncident(null);
      await loadEvents();
    } catch (err: unknown) {
      showError('Reopen Failed', err instanceof Error ? err.message : 'Unable to reopen incident.');
    }
  };

  const handleExport = async () => {
    try {
      const blob = await apiClient.exportDiagnosticsEvents();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'nixaerp_diagnostics_events.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      showError('Export Failed', err instanceof Error ? err.message : 'Unable to export diagnostics.');
    }
  };

  const st = overview?.state;
  const metrics = overview?.metrics;

  return (
    <div className="space-y-5">
      {/* Critical Security Warning if Production APP_DEBUG=true */}
      {st?.production_debug_misconfiguration && (
        <div className="flex items-start gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900">
          <ShieldAlert className="h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="font-bold">CRITICAL SECURITY CONFIGURATION WARNING</p>
            <p className="mt-0.5">
              <code>APP_ENV=production</code> is running with <code>APP_DEBUG=true</code>. Set <code>APP_DEBUG=false</code> in <code>backend/.env</code> and run <code>php artisan config:cache</code> immediately.
            </p>
          </div>
        </div>
      )}

      {/* Control Panel Card */}
      <Card className="border-slate-200/80 dark:border-slate-800">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl text-white ${st?.is_enabled ? 'bg-amber-600' : 'bg-slate-700'}`}>
                <Bug className="h-5 w-5" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base font-bold">Production Diagnostics Mode</CardTitle>
                  <Badge variant="outline" className={st?.is_enabled ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-slate-200 bg-slate-100 text-slate-700'}>
                    {st?.is_enabled ? 'DIAGNOSTICS ON' : 'DIAGNOSTICS OFF'}
                  </Badge>
                  <Badge variant="outline" className={st?.app_debug ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}>
                    ENV: {st?.app_env || 'production'} · APP_DEBUG: {st?.app_debug ? 'true' : 'false'}
                  </Badge>
                </div>
                <CardDescription className="text-xs">
                  Captures sanitized traces, slow requests, slow queries (without bindings), and frontend crashes without ever enabling public Laravel APP_DEBUG.
                </CardDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => void loadStatusAndHealth()} disabled={loading} className="h-8 gap-1.5 text-xs">
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              {st?.is_enabled && canDisable && (
                <Button type="button" size="sm" onClick={() => void handleDisable()} disabled={busy} className="h-8 gap-1.5 bg-emerald-600 text-xs text-white hover:bg-emerald-700">
                  <Power className="h-3.5 w-3.5" />
                  Turn Diagnostics OFF
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
              <p className="text-[10px] font-semibold uppercase text-slate-500">Diagnostic Events</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{metrics?.total_events ?? 0}</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 text-xs">
              <p className="text-[10px] font-semibold uppercase text-amber-800">Error Count</p>
              <p className="mt-1 text-xl font-bold text-amber-800">{metrics?.error_count ?? 0}</p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 text-xs">
              <p className="text-[10px] font-semibold uppercase text-rose-700">Critical Errors</p>
              <p className="mt-1 text-xl font-bold text-rose-700">{metrics?.critical_count ?? 0}</p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
              <p className="text-[10px] font-semibold uppercase text-slate-500">Auto-Expiration</p>
              <p className="mt-1 text-xs font-semibold text-slate-800">
                {st?.expires_at ? new Date(st.expires_at).toLocaleString() : st?.is_enabled ? 'Manual OFF' : 'Inactive'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
              <p className="text-[10px] font-semibold uppercase text-slate-500">Last Enabled By</p>
              <p className="mt-1 truncate text-xs font-semibold text-slate-800">{st?.last_enabled_by?.name || '—'}</p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
              <p className="text-[10px] font-semibold uppercase text-slate-500">Last Disabled By</p>
              <p className="mt-1 truncate text-xs font-semibold text-slate-800">{st?.last_disabled_by?.name || '—'}</p>
            </div>
          </div>

          {canEnable && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">Activation Controls (Server-Enforced Expiration)</span>
                <span className="text-[11px] text-slate-500">Last changed: {st?.last_changed_at ? new Date(st.last_changed_at).toLocaleString() : 'Never'}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {[5, 15, 30, 60].map((mins) => (
                  <Button
                    key={mins}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => setShowConfirmModal({ duration: mins })}
                    className="h-8 gap-1 text-xs"
                  >
                    <Clock className="h-3 w-3" /> Enable {mins}m
                  </Button>
                ))}
                <div className="flex items-center gap-1.5">
                  <Input
                    type="number"
                    min={1}
                    max={1440}
                    value={customMinutes}
                    onChange={(e) => setCustomMinutes(e.target.value)}
                    className="h-8 w-20 text-xs"
                    placeholder="min"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => setShowConfirmModal({ duration: Number(customMinutes) || 15 })}
                    className="h-8 text-xs"
                  >
                    Custom Enable
                  </Button>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => setShowConfirmModal({ duration: null })}
                  className="h-8 bg-amber-600 text-xs text-white hover:bg-amber-700"
                >
                  Enable Indefinitely
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Threshold Settings & Production Health */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {canManageSettings && (
          <Card className="border-slate-200/80">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-bold">
                <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
                Performance &amp; Capture Thresholds
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveThresholds} className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="font-semibold text-slate-600">Slow API (ms)</label>
                    <Input type="number" min={100} value={slowReqMs} onChange={(e) => setSlowReqMs(Number(e.target.value))} className="mt-1 h-8 text-xs" />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600">Slow SQL (ms)</label>
                    <Input type="number" min={50} value={slowQueryMs} onChange={(e) => setSlowQueryMs(Number(e.target.value))} className="mt-1 h-8 text-xs" />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600">Retention (days)</label>
                    <Input type="number" min={7} value={retentionDays} onChange={(e) => setRetentionDays(Number(e.target.value))} className="mt-1 h-8 text-xs" />
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 pt-1">
                  <label className="inline-flex items-center gap-1.5 font-medium">
                    <input type="checkbox" checked={captureSlowQueries} onChange={(e) => setCaptureSlowQueries(e.target.checked)} />
                    Slow SQL (no bindings)
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-medium">
                    <input type="checkbox" checked={captureFrontendErrors} onChange={(e) => setCaptureFrontendErrors(e.target.checked)} />
                    Frontend Crashes
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-medium">
                    <input type="checkbox" checked={captureValidation} onChange={(e) => setCaptureValidation(e.target.checked)} />
                    422 Validations
                  </label>
                </div>
                <Button type="submit" size="sm" disabled={busy} className="h-8 text-xs">
                  Save Thresholds
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        <Card className="border-slate-200/80">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-bold">
              <Activity className="h-4 w-4 text-emerald-600" />
              Production Configuration Health
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2 text-xs">
            {health?.checks &&
              Object.entries(health.checks).map(([k, v]: [string, any]) => (
                <div key={k} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
                  <span className="capitalize font-medium text-slate-700">{k.replace(/_/g, ' ')}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      v.status === 'critical'
                        ? 'bg-rose-100 text-rose-700'
                        : v.status === 'warning'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {v.status || (v.cached ? 'cached' : 'ok')}
                  </span>
                </div>
              ))}
          </CardContent>
        </Card>
      </div>

      {/* Diagnostic Log Viewer */}
      {canViewEvents && (
        <Card className="border-slate-200/80">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm font-bold">Diagnostic Incident &amp; Error Log Viewer</CardTitle>
                <CardDescription className="text-xs">
                  Sanitized exceptions, API errors, slow requests/queries, and frontend crashes.
                </CardDescription>
              </div>
              {canExport && (
                <Button type="button" variant="outline" size="sm" onClick={() => void handleExport()} className="h-8 gap-1.5 text-xs">
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </Button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Input
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setEventsPage(1);
                }}
                placeholder="Search INC-..., endpoint, message..."
                className="h-8 w-56 text-xs"
              />
              <select value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setEventsPage(1); }} className="h-8 rounded-lg border border-slate-200 px-2 text-xs">
                <option value="all">All Categories</option>
                <option value="backend_exception">Backend Exceptions</option>
                <option value="api_error">API Errors</option>
                <option value="frontend_error">Frontend Errors</option>
                <option value="slow_request">Slow Requests</option>
                <option value="slow_query">Slow Queries</option>
                <option value="queue_failure">Queue Failures</option>
                <option value="validation_error">Validation Errors</option>
              </select>
              <select value={severityFilter} onChange={(e) => { setSeverityFilter(e.target.value); setEventsPage(1); }} className="h-8 rounded-lg border border-slate-200 px-2 text-xs">
                <option value="all">All Severities</option>
                <option value="critical">Critical</option>
                <option value="error">Error</option>
                <option value="warning">Warning</option>
                <option value="info">Info</option>
              </select>
              <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setEventsPage(1); }} className="h-8 rounded-lg border border-slate-200 px-2 text-xs">
                <option value="all">All Statuses</option>
                <option value="open">Open</option>
                <option value="reviewed">Reviewed</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Incident ID</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Severity</th>
                  <th className="px-3 py-2">Module / Endpoint</th>
                  <th className="px-3 py-2">Message</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                      No diagnostic events found.
                    </td>
                  </tr>
                ) : (
                  events.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50/50">
                      <td className="px-3 py-2 font-mono font-semibold text-indigo-700 whitespace-nowrap">{ev.incident_id}</td>
                      <td className="px-3 py-2"><Badge variant="outline" className="text-[10px]">{ev.category}</Badge></td>
                      <td className="px-3 py-2">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${ev.severity === 'critical' ? 'bg-rose-100 text-rose-700' : ev.severity === 'error' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
                          {ev.severity}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-semibold">{ev.module}</div>
                        <div className="font-mono text-[10px] text-slate-500">{ev.http_method} {ev.endpoint}</div>
                      </td>
                      <td className="px-3 py-2 max-w-xs truncate">{ev.message}</td>
                      <td className="px-3 py-2 capitalize">{ev.status}</td>
                      <td className="px-3 py-2 text-right">
                        {canViewDetails && (
                          <Button type="button" variant="ghost" size="sm" onClick={() => void handleInspectIncident(ev.id)} className="h-7 gap-1 text-xs">
                            <Eye className="h-3.5 w-3.5" /> Inspect
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            {eventsLastPage > 1 && (
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                <span>Page {eventsPage} of {eventsLastPage}</span>
                <div className="flex gap-1.5">
                  <Button type="button" variant="outline" size="sm" disabled={eventsPage <= 1} onClick={() => setEventsPage((p) => p - 1)} className="h-7 px-2 text-xs">Prev</Button>
                  <Button type="button" variant="outline" size="sm" disabled={eventsPage >= eventsLastPage} onClick={() => setEventsPage((p) => p + 1)} className="h-7 px-2 text-xs">Next</Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Confirmation Modal for Enabling Production Diagnostics */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">Confirm Production Diagnostics Activation</h3>
                <p className="mt-1 text-xs text-slate-600">
                  Enabling diagnostics captures operational metadata (sanitized traces, slow requests, slow SQL templates). Sensitive credentials are redacted, and <code>APP_DEBUG</code> remains <code>false</code>.
                </p>
              </div>
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase text-slate-500">Reason / Ticket Reference</label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Investigating slow invoice save" className="mt-1 h-8 text-xs" />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowConfirmModal(null)}>Cancel</Button>
              <Button type="button" size="sm" disabled={busy} onClick={() => void confirmEnable()} className="bg-amber-600 text-white hover:bg-amber-700">
                {busy ? 'Enabling...' : showConfirmModal.duration ? `Enable for ${showConfirmModal.duration}m` : 'Enable Diagnostics'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Incident Detail Modal */}
      {selectedIncident && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <p className="font-mono text-sm font-bold text-indigo-700">{selectedIncident.incident_id}</p>
                <p className="text-slate-500">{selectedIncident.exception_class || selectedIncident.category} · {new Date(selectedIncident.created_at).toLocaleString()}</p>
              </div>
              <button type="button" onClick={() => setSelectedIncident(null)} className="text-slate-400 hover:text-slate-700 text-lg">&times;</button>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 font-medium text-slate-800">{selectedIncident.message}</div>
            {selectedIncident.sanitized_trace && (
              <div>
                <p className="font-semibold text-slate-600 mb-1">Sanitized Diagnostic Trace</p>
                <pre className="max-h-48 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] text-slate-100">{selectedIncident.sanitized_trace}</pre>
              </div>
            )}
            {relatedEvents.length > 0 && (
              <div>
                <p className="font-semibold text-slate-600 mb-1">Related Events ({relatedEvents.length})</p>
                <div className="space-y-1">
                  {relatedEvents.map((r) => (
                    <div key={r.id} className="flex justify-between rounded bg-slate-50 px-2.5 py-1.5">
                      <span className="font-mono">{r.incident_id}</span>
                      <span className="truncate max-w-xs">{r.message}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {canResolve && (
              <div className="space-y-2 border-t pt-3">
                <label className="font-semibold text-slate-600">Resolution Notes</label>
                <textarea rows={2} value={resolutionNotes} onChange={(e) => setResolutionNotes(e.target.value)} className="w-full rounded-lg border p-2 text-xs" />
                <div className="flex justify-end gap-2">
                  {selectedIncident.status === 'resolved' ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => void handleReopen(selectedIncident.id)}>Reopen</Button>
                  ) : (
                    <>
                      <Button type="button" variant="outline" size="sm" onClick={() => void handleResolve(selectedIncident.id, 'reviewed')}>Mark Reviewed</Button>
                      <Button type="button" size="sm" onClick={() => void handleResolve(selectedIncident.id, 'resolved')} className="bg-emerald-600 text-white hover:bg-emerald-700">
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Resolve
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
