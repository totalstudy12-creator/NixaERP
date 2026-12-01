import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Clock,
  LogIn,
  LogOut,
  Mail,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ExternalLink,
  Wrench,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '../store/auth';
import { useMaintenanceStore } from '../store/maintenance';
import apiClient from '../api';

function formatInTimezone(iso: string | null, tz: string): string {
  if (!iso) return 'Not specified';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: tz || 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return '00:00:00';
  const totalSec = Math.floor(msRemaining / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const hms = [hours, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
  return days > 0 ? `${days}d ${hms}` : hms;
}

export const MaintenancePage: React.FC = () => {
  const navigate = useNavigate();
  const status = useMaintenanceStore((s) => s.status);
  const loaded = useMaintenanceStore((s) => s.loaded);
  const loading = useMaintenanceStore((s) => s.loading);
  const fetchStatus = useMaintenanceStore((s) => s.fetchStatus);

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const hasBypass = useAuthStore((s) => s.hasPermission('system.maintenance.bypass'));
  const logout = useAuthStore((s) => s.logout);

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  // Live countdown ticker when estimated completion is known
  useEffect(() => {
    if (!status.estimated_completion_at) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [status.estimated_completion_at]);

  // If maintenance is no longer blocking (or user has bypass), allow returning cleanly without loop
  useEffect(() => {
    if (!loaded) return;
    if (!status.enabled || status.mode === 'normal' || (isAuthenticated && hasBypass)) {
      navigate('/dashboard', { replace: true });
    }
  }, [loaded, status.enabled, status.mode, isAuthenticated, hasBypass, navigate]);

  const remainingMs = useMemo(() => {
    if (!status.estimated_completion_at) return null;
    const target = Date.parse(status.estimated_completion_at);
    if (Number.isNaN(target)) return null;
    return Math.max(0, target - nowMs);
  }, [status.estimated_completion_at, nowMs]);

  const accentColor = status.primary_color || '#4f46e5';

  const handleRetry = async () => {
    const next = await fetchStatus();
    if (!next.enabled || next.mode === 'normal') {
      navigate('/dashboard', { replace: true });
    }
  };

  const handleLogout = async () => {
    try {
      await apiClient.logout();
    } catch {
      // Ignore network errors on sign out
    } finally {
      logout();
      navigate('/login', { replace: true });
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-slate-50 px-4 py-10 dark:bg-slate-950">
      {/* Subtle branded background glow */}
      <div
        className="pointer-events-none absolute -top-32 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full opacity-15 blur-3xl"
        style={{ backgroundColor: accentColor }}
      />

      <div className="relative w-full max-w-xl rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-10">
        {/* Branding Header */}
        <div className="flex flex-col items-center text-center">
          {status.logo_url ? (
            <img
              src={status.logo_url}
              alt="NixaERP"
              className="mb-4 h-12 w-auto max-w-[180px] object-contain"
            />
          ) : (
            <div
              className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-md"
              style={{ backgroundColor: accentColor }}
            >
              <Wrench className="h-7 w-7" />
            </div>
          )}

          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
            <ShieldAlert className="h-3.5 w-3.5" />
            {status.mode === 'read_only' ? 'Read-Only Maintenance Mode' : 'Scheduled System Maintenance'}
          </span>

          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            {status.title || 'System Under Maintenance'}
          </h1>

          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {status.message ||
              'We are currently performing scheduled maintenance to improve system performance and reliability. Please try again after the scheduled maintenance period.'}
          </p>
        </div>

        {/* Countdown & Schedule Info */}
        <div className="mt-7 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40 sm:grid-cols-2">
          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Started / Scheduled
              </p>
              <p className="mt-0.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                {formatInTimezone(status.scheduled_start_at, status.timezone)}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Expected Completion
              </p>
              <p className="mt-0.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                {formatInTimezone(status.estimated_completion_at, status.timezone)}
              </p>
            </div>
          </div>

          {remainingMs !== null && (
            <div className="sm:col-span-2 mt-1 flex items-center justify-between rounded-xl border border-indigo-200/70 bg-white px-4 py-2.5 dark:border-indigo-900/50 dark:bg-slate-900">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Estimated Time Remaining
              </span>
              <span className="font-mono text-base font-bold text-indigo-600 dark:text-indigo-400">
                {formatCountdown(remainingMs)}
              </span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-center">
          <Button
            type="button"
            onClick={() => void handleRetry()}
            disabled={loading}
            className="h-10 gap-2 text-xs font-semibold sm:min-w-[160px]"
            style={{ backgroundColor: accentColor }}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Checking Status...' : 'Retry / Refresh'}
          </Button>

          {!isAuthenticated ? (
            <Link
              to="/login"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <LogIn className="h-4 w-4" />
              Administrator Sign In
            </Link>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleLogout()}
              className="h-10 gap-2 text-xs font-semibold"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          )}
        </div>

        {/* Support Contacts */}
        {(status.support_email || status.support_phone || status.support_url) && (
          <div className="mt-7 border-t border-slate-200/80 pt-5 text-center dark:border-slate-800">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Need Urgent Assistance?
            </p>
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-4 text-xs text-slate-600 dark:text-slate-300">
              {status.support_email && (
                <a
                  href={`mailto:${status.support_email}`}
                  className="inline-flex items-center gap-1.5 hover:text-indigo-600"
                >
                  <Mail className="h-3.5 w-3.5" />
                  {status.support_email}
                </a>
              )}
              {status.support_phone && (
                <a
                  href={`tel:${status.support_phone}`}
                  className="inline-flex items-center gap-1.5 hover:text-indigo-600"
                >
                  <Phone className="h-3.5 w-3.5" />
                  {status.support_phone}
                </a>
              )}
              {status.support_url && (
                <a
                  href={status.support_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-indigo-600"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Support Portal
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default MaintenancePage;
