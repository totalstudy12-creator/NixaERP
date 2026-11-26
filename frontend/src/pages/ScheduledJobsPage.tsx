// frontend/src/pages/ScheduledJobsPage.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock, Server, Play, RefreshCw, AlertTriangle, CheckCircle2,
  XCircle, Pause, RotateCw, Trash2, Copy, Check, Terminal,
  ExternalLink, Layers, Info, Filter, Search, Calendar, ChevronRight,
  Shield, AlertOctagon, HelpCircle, HardDrive, Cpu, Database
} from 'lucide-react';

import { apiClient } from '../api';
import { useNotification } from '../components/NotificationContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

/* ============================================================================
 * TYPES
 * ========================================================================== */

type ActiveTab = 'jobs' | 'history' | 'queues' | 'cpanel';

interface ScheduledJob {
  key: string;
  name: string;
  command: string;
  expression: string;
  human_frequency: string;
  timezone: string;
  without_overlapping: boolean;
  on_one_server: boolean;
  next_run_at: string | null;
  is_enabled: boolean;
  last_run_at: string | null;
  last_status: 'success' | 'failed' | 'running' | 'never_run';
  last_duration_ms: number | null;
  consecutive_failures: number;
  description: string;
  is_executable: boolean;
}

interface ExecutionRecord {
  id: number;
  job_key: string;
  job_name: string;
  command_signature: string | null;
  run_type: 'scheduled' | 'manual' | 'queued';
  status: 'running' | 'success' | 'failed';
  exit_code: number | null;
  duration_ms: number | null;
  output_log: string | null;
  error_message: string | null;
  started_at: string;
  completed_at: string | null;
  user?: { id: number; name: string; email: string } | null;
}

interface FailedQueueJob {
  id: number;
  uuid: string;
  connection: string;
  queue: string;
  display_name: string;
  exception_summary: string;
  exception_full: string;
  failed_at: string;
}

interface CpanelGuideData {
  server_environment: {
    php_version: string;
    php_binary: string;
    base_path: string;
    artisan_path: string;
    os: string;
    memory_limit: string;
    max_execution_time: string;
    timezone: string;
    queue_driver: string;
  };
  commands: {
    schedule_cron: string;
    queue_cron: string;
    manual_test: string;
    queue_work_daemon: string;
  };
  cpanel_steps: Array<{
    step: number;
    title: string;
    instruction: string;
  }>;
  troubleshooting: string[];
}

interface OverviewData {
  heartbeat: {
    status: 'healthy' | 'degraded' | 'offline';
    status_label: string;
    last_heartbeat_at: string | null;
    age_seconds: number | null;
    age_human: string;
    is_alive: boolean;
  };
  jobs_count: {
    total: number;
    enabled: number;
    disabled: number;
  };
  executions_24h: {
    total: number;
    success: number;
    failed: number;
    running: number;
  };
  queues: {
    pending_jobs: number;
    failed_jobs: number;
    queue_breakdown: Array<{ queue: string; count: number }>;
    queue_driver: string;
  };
}

/* ============================================================================
 * MAIN COMPONENT
 * ========================================================================== */

export interface ScheduledJobsPageProps {
  embedded?: boolean;
}

export const ScheduledJobsPage: React.FC<ScheduledJobsPageProps> = ({ embedded = false }) => {
  const { showSuccess, showError, showInfo } = useNotification();

  // Active view state
  const [activeTab, setActiveTab] = useState<ActiveTab>('jobs');
  const [autoRefreshInterval, setAutoRefreshInterval] = useState<number>(30); // seconds
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [actionLoadingKey, setActionLoadingKey] = useState<string | null>(null);

  // Data states
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [jobs, setJobs] = useState<ScheduledJob[]>([]);
  const [history, setHistory] = useState<ExecutionRecord[]>([]);
  const [historyPagination, setHistoryPagination] = useState({ current_page: 1, last_page: 1, total: 0 });
  const [failedJobs, setFailedJobs] = useState<FailedQueueJob[]>([]);
  const [failedJobsPagination, setFailedJobsPagination] = useState({ current_page: 1, last_page: 1, total: 0 });
  const [cpanelGuide, setCpanelGuide] = useState<CpanelGuideData | null>(null);

  // Filters & search
  const [jobSearch, setJobSearch] = useState<string>('');
  const [historyFilters, setHistoryFilters] = useState({
    job_key: '',
    status: '',
    run_type: '',
    date_from: '',
    date_to: '',
  });

  // Modal states
  const [selectedLog, setSelectedLog] = useState<ExecutionRecord | null>(null);
  const [selectedFailedJob, setSelectedFailedJob] = useState<FailedQueueJob | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Copy helper
  const copyToClipboard = (text: string, keyId: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(keyId);
    showSuccess('Copied to clipboard!');
    setTimeout(() => setCopiedKey(null), 2500);
  };

  /* --------------------------------------------------------------------------
   * API Loaders
   * ------------------------------------------------------------------------ */

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiClient.getScheduledJobsOverview();
      if (res?.success && res.data) {
        setOverview(res.data);
      }
    } catch (err: any) {
      console.error('Failed to load scheduler overview', err);
    }
  }, []);

  const loadJobs = useCallback(async () => {
    try {
      const res = await apiClient.getScheduledJobs();
      if (res?.success && Array.isArray(res.data)) {
        setJobs(res.data);
      }
    } catch (err: any) {
      console.error('Failed to load scheduled jobs', err);
      showError('Failed to load scheduled jobs list');
    }
  }, [showError]);

  const loadHistory = useCallback(async (page: number = 1) => {
    try {
      const params = {
        page,
        ...historyFilters,
      };
      const res = await apiClient.getScheduledJobsHistory(params);
      if (res?.success) {
        setHistory(res.data || []);
        if (res.pagination) {
          setHistoryPagination(res.pagination);
        }
      }
    } catch (err: any) {
      console.error('Failed to load execution history', err);
    }
  }, [historyFilters]);

  const loadQueues = useCallback(async (page: number = 1) => {
    try {
      const [qMetrics, failedRes] = await Promise.all([
        apiClient.getQueueMetrics(),
        apiClient.getFailedQueueJobs({ page }),
      ]);

      if (overview && qMetrics?.data) {
        setOverview(prev => prev ? { ...prev, queues: qMetrics.data } : null);
      }

      if (failedRes?.success) {
        setFailedJobs(failedRes.data || []);
        if (failedRes.pagination) {
          setFailedJobsPagination(failedRes.pagination);
        }
      }
    } catch (err: any) {
      console.error('Failed to load queue workers data', err);
    }
  }, [overview]);

  const loadCpanelGuide = useCallback(async () => {
    try {
      const res = await apiClient.getCpanelGuide();
      if (res?.success && res.data) {
        setCpanelGuide(res.data);
      }
    } catch (err: any) {
      console.error('Failed to load cPanel guide', err);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setIsLoading(true);
    await Promise.all([
      loadOverview(),
      loadJobs(),
      loadHistory(historyPagination.current_page),
      loadQueues(failedJobsPagination.current_page),
      loadCpanelGuide(),
    ]);
    setIsLoading(false);
  }, [loadOverview, loadJobs, loadHistory, loadQueues, loadCpanelGuide, historyPagination.current_page, failedJobsPagination.current_page]);

  // Initial load
  useEffect(() => {
    refreshAll();
  }, []);

  // Polling timer
  useEffect(() => {
    if (autoRefreshInterval <= 0) return;
    const timer = setInterval(() => {
      loadOverview();
      if (activeTab === 'jobs') loadJobs();
      if (activeTab === 'history') loadHistory(historyPagination.current_page);
      if (activeTab === 'queues') loadQueues(failedJobsPagination.current_page);
    }, autoRefreshInterval * 1000);

    return () => clearInterval(timer);
  }, [autoRefreshInterval, activeTab, loadOverview, loadJobs, loadHistory, loadQueues, historyPagination.current_page, failedJobsPagination.current_page]);

  /* --------------------------------------------------------------------------
   * Actions
   * ------------------------------------------------------------------------ */

  const handleExecuteJob = async (jobKey: string) => {
    if (actionLoadingKey) return;
    setActionLoadingKey(jobKey);

    try {
      const res = await apiClient.executeScheduledJob(jobKey);
      if (res?.success) {
        showSuccess(res.message || `Job [${jobKey}] executed successfully!`);
      } else {
        showError(res?.message || `Execution of [${jobKey}] failed.`);
      }
      await Promise.all([loadOverview(), loadJobs(), loadHistory(1)]);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Execution error';
      showError(`Failed to execute: ${msg}`);
    } finally {
      setActionLoadingKey(null);
    }
  };

  const handleToggleJob = async (jobKey: string, currentStatus: boolean) => {
    setActionLoadingKey(`toggle-${jobKey}`);
    try {
      const newStatus = !currentStatus;
      const res = await apiClient.toggleScheduledJob(jobKey, newStatus);
      if (res?.success) {
        showSuccess(`Job [${jobKey}] ${newStatus ? 'enabled' : 'disabled'}.`);
        setJobs(prev => prev.map(j => j.key === jobKey ? { ...j, is_enabled: newStatus } : j));
        loadOverview();
      }
    } catch (err: any) {
      showError('Failed to toggle job status');
    } finally {
      setActionLoadingKey(null);
    }
  };

  const handleRetryFailedQueueJob = async (id: number | string) => {
    setActionLoadingKey(`retry-${id}`);
    try {
      const res = await apiClient.retryFailedQueueJob(id);
      showSuccess(res.message || `Retried failed job [${id}]`);
      await loadQueues(failedJobsPagination.current_page);
      loadOverview();
    } catch (err: any) {
      showError('Failed to retry job');
    } finally {
      setActionLoadingKey(null);
    }
  };

  const handleDeleteFailedQueueJob = async (id: number | string) => {
    if (!window.confirm(`Are you sure you want to delete failed job #${id}?`)) return;
    setActionLoadingKey(`del-${id}`);
    try {
      const res = await apiClient.forgetFailedQueueJob(id);
      showSuccess(res.message || `Deleted failed job [${id}]`);
      await loadQueues(failedJobsPagination.current_page);
      loadOverview();
    } catch (err: any) {
      showError('Failed to delete job');
    } finally {
      setActionLoadingKey(null);
    }
  };

  const handleFlushFailedQueueJobs = async () => {
    if (!window.confirm('Are you sure you want to FLUSH ALL failed queue jobs? This cannot be undone.')) return;
    setActionLoadingKey('flush-all');
    try {
      const res = await apiClient.flushFailedQueueJobs();
      showSuccess(res.message || 'Flushed all failed queue jobs.');
      await loadQueues(1);
      loadOverview();
    } catch (err: any) {
      showError('Failed to flush queue jobs');
    } finally {
      setActionLoadingKey(null);
    }
  };

  // Filtered jobs list
  const filteredJobs = useMemo(() => {
    if (!jobSearch.trim()) return jobs;
    const term = jobSearch.toLowerCase();
    return jobs.filter(
      j => j.name.toLowerCase().includes(term) ||
           j.key.toLowerCase().includes(term) ||
           j.command.toLowerCase().includes(term) ||
           j.human_frequency.toLowerCase().includes(term)
    );
  }, [jobs, jobSearch]);

  /* --------------------------------------------------------------------------
   * Render Helper Badges
   * ------------------------------------------------------------------------ */

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'success':
        return <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300">Success</Badge>;
      case 'failed':
        return <Badge className="bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300">Failed</Badge>;
      case 'running':
        return <Badge className="bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 animate-pulse">Running</Badge>;
      default:
        return <Badge variant="outline" className="text-gray-500">Never Ran</Badge>;
    }
  };

  const renderHeartbeatBadge = () => {
    const hb = overview?.heartbeat;
    if (!hb) return <Badge variant="outline">Checking...</Badge>;

    if (hb.status === 'healthy') {
      return (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300 text-xs font-semibold shadow-xs">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
          <span>Scheduler Active & Healthy</span>
          <span className="text-emerald-600 dark:text-emerald-400 font-normal">({hb.age_human})</span>
        </div>
      );
    }

    if (hb.status === 'degraded') {
      return (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300 text-xs font-semibold shadow-xs">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-500 animate-bounce" />
          <span>Scheduler Delayed</span>
          <span className="text-amber-600 dark:text-amber-400 font-normal">({hb.age_human})</span>
        </div>
      );
    }

    return (
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300 text-xs font-semibold shadow-xs">
        <XCircle className="h-3.5 w-3.5 text-rose-500" />
        <span>Scheduler Offline / Cron Inactive</span>
        <span className="text-rose-600 dark:text-rose-400 font-normal">(Last: {hb.age_human})</span>
      </div>
    );
  };

  return (
    <div className={`space-y-6 ${embedded ? 'p-0 max-w-none' : 'p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto'}`}>
      {/* ------------------------------------------------------------------ */}
      {/* Header Banner */}
      {/* ------------------------------------------------------------------ */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-200 dark:border-gray-800">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 dark:bg-blue-950/50 rounded-xl border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400">
              <Clock className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 tracking-tight">
                Scheduled Jobs & Background Tasks
              </h1>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Live Laravel scheduler telemetry, automated maintenance tasks, queue worker health & cPanel cron setup
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {renderHeartbeatBadge()}

          <div className="flex items-center gap-1.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-1 text-xs">
            <span className="px-2 text-gray-500">Auto-refresh:</span>
            {[0, 15, 30, 60].map(sec => (
              <button
                key={sec}
                onClick={() => setAutoRefreshInterval(sec)}
                className={`px-2 py-1 rounded-md transition-colors ${
                  autoRefreshInterval === sec
                    ? 'bg-white dark:bg-gray-700 text-blue-600 dark:text-blue-400 font-semibold shadow-xs'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900'
                }`}
              >
                {sec === 0 ? 'Off' : `${sec}s`}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={refreshAll}
            disabled={isLoading}
            className="flex items-center gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>

          <Button
            size="sm"
            onClick={() => handleExecuteJob('schedule:run')}
            disabled={actionLoadingKey === 'schedule:run'}
            className="bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 shadow-xs"
          >
            {actionLoadingKey === 'schedule:run' ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
            Run Scheduler Now
          </Button>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Top KPI Cards */}
      {/* ------------------------------------------------------------------ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Scheduler Alive Heartbeat */}
        <Card className="border border-gray-200 dark:border-gray-800 shadow-xs">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Scheduler Status
            </CardTitle>
            <Server className={`h-4 w-4 ${overview?.heartbeat.status === 'healthy' ? 'text-emerald-500' : overview?.heartbeat.status === 'degraded' ? 'text-amber-500' : 'text-rose-500'}`} />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full ${overview?.heartbeat.status === 'healthy' ? 'bg-emerald-500' : overview?.heartbeat.status === 'degraded' ? 'bg-amber-500' : 'bg-rose-500'}`}></span>
              {overview?.heartbeat.status === 'healthy' ? 'Healthy' : overview?.heartbeat.status === 'degraded' ? 'Delayed' : 'Offline'}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Last Heartbeat: <span className="font-medium text-gray-700 dark:text-gray-300">{overview?.heartbeat.age_human || 'Never'}</span>
            </p>
          </CardContent>
        </Card>

        {/* Card 2: Registered Tasks */}
        <Card className="border border-gray-200 dark:border-gray-800 shadow-xs">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Scheduled Tasks
            </CardTitle>
            <Layers className="h-4 w-4 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-gray-900 dark:text-gray-100">
              {overview?.jobs_count.total || jobs.length} Registered
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              <span className="text-emerald-600 font-semibold">{overview?.jobs_count.enabled ?? jobs.filter(j => j.is_enabled).length} Enabled</span> · <span className="text-gray-400">{overview?.jobs_count.disabled ?? jobs.filter(j => !j.is_enabled).length} Disabled</span>
            </p>
          </CardContent>
        </Card>

        {/* Card 3: 24h Execution History */}
        <Card className="border border-gray-200 dark:border-gray-800 shadow-xs">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Executions (24h)
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-gray-900 dark:text-gray-100">
              {overview?.executions_24h.total || 0} Runs
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              <span className="text-emerald-600 font-semibold">{overview?.executions_24h.success || 0} Succeeded</span>
              {overview?.executions_24h.failed ? (
                <span className="text-rose-600 font-semibold ml-1.5">· {overview.executions_24h.failed} Failed</span>
              ) : null}
            </p>
          </CardContent>
        </Card>

        {/* Card 4: Queue Workers & Backlog */}
        <Card className="border border-gray-200 dark:border-gray-800 shadow-xs">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Queue Backlog
            </CardTitle>
            <Database className="h-4 w-4 text-purple-500" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-gray-900 dark:text-gray-100 flex items-center justify-between">
              <span>{overview?.queues.pending_jobs || 0} Pending</span>
              {overview?.queues.failed_jobs ? (
                <Badge className="bg-rose-100 text-rose-800 border-rose-300">
                  {overview.queues.failed_jobs} Failed
                </Badge>
              ) : (
                <Badge variant="outline" className="text-emerald-600">0 Failed</Badge>
              )}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Driver: <span className="font-mono text-gray-700 dark:text-gray-300 uppercase">{overview?.queues.queue_driver || 'Database'}</span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Navigation Tabs */}
      {/* ------------------------------------------------------------------ */}
      <div className="border-b border-gray-200 dark:border-gray-800">
        <nav className="flex space-x-6">
          <button
            onClick={() => setActiveTab('jobs')}
            className={`py-3 px-1 border-b-2 font-medium text-sm flex items-center gap-2 transition-colors ${
              activeTab === 'jobs'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            <Clock className="h-4 w-4" />
            Scheduled Tasks
            <Badge variant="secondary" className="ml-1 text-xs">
              {jobs.length}
            </Badge>
          </button>

          <button
            onClick={() => { setActiveTab('history'); loadHistory(1); }}
            className={`py-3 px-1 border-b-2 font-medium text-sm flex items-center gap-2 transition-colors ${
              activeTab === 'history'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            <Terminal className="h-4 w-4" />
            Execution Logs & History
          </button>

          <button
            onClick={() => { setActiveTab('queues'); loadQueues(1); }}
            className={`py-3 px-1 border-b-2 font-medium text-sm flex items-center gap-2 transition-colors ${
              activeTab === 'queues'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            <Database className="h-4 w-4" />
            Queue Workers & Failed Jobs
            {overview?.queues.failed_jobs ? (
              <Badge className="bg-rose-500 text-white ml-1 text-xs px-1.5 py-0.2">
                {overview.queues.failed_jobs}
              </Badge>
            ) : null}
          </button>

          <button
            onClick={() => { setActiveTab('cpanel'); loadCpanelGuide(); }}
            className={`py-3 px-1 border-b-2 font-medium text-sm flex items-center gap-2 transition-colors ${
              activeTab === 'cpanel'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            <Server className="h-4 w-4" />
            cPanel Production Setup Guide
            <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 text-xs ml-1">
              Required on Hosting
            </Badge>
          </button>
        </nav>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* TAB 1: Scheduled Tasks Catalog */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === 'jobs' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Search tasks by name or command..."
                value={jobSearch}
                onChange={e => setJobSearch(e.target.value)}
                className="pl-9 text-sm"
              />
            </div>
            <div className="text-xs text-gray-500 flex items-center gap-2">
              <Info className="h-3.5 w-3.5 text-blue-500" />
              Tasks execute automatically via cron when scheduler is running on host.
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 dark:bg-gray-800/60 border-b border-gray-200 dark:border-gray-800 text-xs text-gray-500 uppercase tracking-wider font-semibold">
                <tr>
                  <th className="px-4 py-3">Task & Command</th>
                  <th className="px-4 py-3">Schedule / Cron</th>
                  <th className="px-4 py-3">Next Due</th>
                  <th className="px-4 py-3">Last Run & Duration</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-center">Active</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filteredJobs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-gray-400">
                      No scheduled tasks found matching your search.
                    </td>
                  </tr>
                ) : (
                  filteredJobs.map(job => (
                    <tr key={job.key} className="hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-gray-900 dark:text-gray-100">
                          {job.name}
                        </div>
                        <div className="font-mono text-xs text-gray-500 dark:text-gray-400 truncate max-w-sm mt-0.5">
                          {job.command}
                        </div>
                        <div className="text-xs text-gray-400 mt-1 line-clamp-1">
                          {job.description}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-medium text-gray-800 dark:text-gray-200">
                          {job.human_frequency}
                        </div>
                        <div className="font-mono text-xs text-gray-400">
                          {job.expression} ({job.timezone})
                        </div>
                        <div className="flex items-center gap-1.5 mt-1 text-[11px] text-gray-400">
                          {job.without_overlapping && (
                            <span className="inline-flex items-center gap-0.5 text-blue-600 dark:text-blue-400 font-medium">
                              🔒 Overlap Guard
                            </span>
                          )}
                          {job.on_one_server && (
                            <span className="inline-flex items-center gap-0.5 text-purple-600 dark:text-purple-400 font-medium">
                              ☁️ Single Server
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {job.next_run_at ? (
                          <div>
                            <span className="text-xs text-gray-800 dark:text-gray-200 font-medium">
                              {new Date(job.next_run_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                            <div className="text-[11px] text-gray-400">
                              {new Date(job.next_run_at).toLocaleDateString()}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {job.last_run_at ? (
                          <div>
                            <span className="text-xs text-gray-700 dark:text-gray-300 font-medium">
                              {new Date(job.last_run_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                            </span>
                            <div className="text-[11px] text-gray-400">
                              {job.last_duration_ms != null ? `${job.last_duration_ms} ms` : '—'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">Never ran</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {renderStatusBadge(job.last_status)}
                      </td>

                      <td className="px-4 py-3.5 text-center whitespace-nowrap">
                        <button
                          onClick={() => handleToggleJob(job.key, job.is_enabled)}
                          disabled={actionLoadingKey === `toggle-${job.key}`}
                          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                            job.is_enabled ? 'bg-blue-600' : 'bg-gray-200 dark:bg-gray-700'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                              job.is_enabled ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        {job.is_executable ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleExecuteJob(job.key)}
                            disabled={actionLoadingKey === job.key}
                            className="text-xs h-7 px-2.5 flex items-center gap-1 text-blue-600 hover:text-blue-700"
                          >
                            {actionLoadingKey === job.key ? (
                              <RefreshCw className="h-3 w-3 animate-spin" />
                            ) : (
                              <Play className="h-3 w-3 fill-current" />
                            )}
                            Run Now
                          </Button>
                        ) : (
                          <span className="text-xs text-gray-400">Auto-only</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 2: Execution Logs & History */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-200 dark:border-gray-700 text-xs">
            <div className="flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-gray-500" />
              <span className="font-semibold text-gray-600 dark:text-gray-300">Filter By:</span>
            </div>

            <select
              value={historyFilters.status}
              onChange={e => setHistoryFilters(prev => ({ ...prev, status: e.target.value }))}
              className="bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-2.5 py-1 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="success">Success</option>
              <option value="failed">Failed</option>
              <option value="running">Running</option>
            </select>

            <select
              value={historyFilters.run_type}
              onChange={e => setHistoryFilters(prev => ({ ...prev, run_type: e.target.value }))}
              className="bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-2.5 py-1 text-xs"
            >
              <option value="">All Run Types</option>
              <option value="scheduled">Scheduled (Cron)</option>
              <option value="manual">Manual (Admin)</option>
            </select>

            <Input
              type="date"
              value={historyFilters.date_from}
              onChange={e => setHistoryFilters(prev => ({ ...prev, date_from: e.target.value }))}
              className="w-36 h-7 text-xs"
            />
            <span className="text-gray-400">to</span>
            <Input
              type="date"
              value={historyFilters.date_to}
              onChange={e => setHistoryFilters(prev => ({ ...prev, date_to: e.target.value }))}
              className="w-36 h-7 text-xs"
            />

            <Button
              variant="outline"
              size="sm"
              onClick={() => loadHistory(1)}
              className="h-7 px-2.5 text-xs ml-auto"
            >
              Apply Filter
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setHistoryFilters({ job_key: '', status: '', run_type: '', date_from: '', date_to: '' });
                loadHistory(1);
              }}
              className="h-7 px-2 text-xs text-gray-500 hover:text-gray-900"
            >
              Reset
            </Button>
          </div>

          {/* History Table */}
          <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 dark:bg-gray-800/60 border-b border-gray-200 dark:border-gray-800 text-xs text-gray-500 uppercase tracking-wider font-semibold">
                <tr>
                  <th className="px-4 py-3">Execution ID</th>
                  <th className="px-4 py-3">Task Name</th>
                  <th className="px-4 py-3">Run Type</th>
                  <th className="px-4 py-3">Started At</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Log Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-gray-400">
                      No execution logs found.
                    </td>
                  </tr>
                ) : (
                  history.map(item => (
                    <tr key={item.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition-colors">
                      <td className="px-4 py-3 font-mono text-xs text-gray-500">
                        #{item.id}
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-semibold text-gray-900 dark:text-gray-100">
                          {item.job_name}
                        </div>
                        <div className="font-mono text-xs text-gray-400 truncate max-w-xs">
                          {item.command_signature || item.job_key}
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant="outline" className={`capitalize text-xs ${item.run_type === 'manual' ? 'border-purple-300 text-purple-700 dark:text-purple-300' : 'border-gray-300'}`}>
                          {item.run_type}
                        </Badge>
                        {item.user && (
                          <div className="text-[11px] text-gray-400 mt-0.5">
                            by {item.user.name}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap text-xs text-gray-700 dark:text-gray-300">
                        {new Date(item.started_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'medium' })}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap text-xs text-gray-600 dark:text-gray-400 font-mono">
                        {item.duration_ms != null ? `${item.duration_ms} ms` : '—'}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        {renderStatusBadge(item.status)}
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedLog(item)}
                          className="text-xs h-7 px-2 text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950"
                        >
                          View Output
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {historyPagination.last_page > 1 && (
            <div className="flex justify-between items-center px-2 text-xs text-gray-500">
              <div>
                Showing Page {historyPagination.current_page} of {historyPagination.last_page} ({historyPagination.total} total runs)
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={historyPagination.current_page <= 1}
                  onClick={() => loadHistory(historyPagination.current_page - 1)}
                  className="h-7 text-xs"
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={historyPagination.current_page >= historyPagination.last_page}
                  onClick={() => loadHistory(historyPagination.current_page + 1)}
                  className="h-7 text-xs"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 3: Queue Workers & Failed Jobs */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === 'queues' && (
        <div className="space-y-6">
          {/* Queue Overview Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="border border-gray-200 dark:border-gray-800 shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-semibold text-gray-500 uppercase">
                  Pending Jobs in Queue
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                  {overview?.queues.pending_jobs ?? 0}
                </div>
                <p className="text-xs text-gray-400 mt-1">Queued awaiting worker dispatch</p>
              </CardContent>
            </Card>

            <Card className="border border-gray-200 dark:border-gray-800 shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-semibold text-gray-500 uppercase">
                  Failed Jobs
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-rose-600">
                  {overview?.queues.failed_jobs ?? 0}
                </div>
                <p className="text-xs text-gray-400 mt-1">Jobs that threw unhandled exceptions</p>
              </CardContent>
            </Card>

            <Card className="border border-gray-200 dark:border-gray-800 shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-semibold text-gray-500 uppercase">
                  Active Queues
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {overview?.queues.queue_breakdown && overview.queues.queue_breakdown.length > 0 ? (
                    overview.queues.queue_breakdown.map(q => (
                      <Badge key={q.queue} variant="outline" className="text-xs font-mono">
                        {q.queue}: {q.count}
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="outline" className="text-xs text-gray-400">
                      default: 0
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-gray-400 mt-2">Driver: {overview?.queues.queue_driver}</p>
              </CardContent>
            </Card>
          </div>

          {/* Failed Jobs Section */}
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                  Failed Queue Jobs
                </h3>
                <p className="text-xs text-gray-500">
                  Inspect failed jobs, retry execution, or flush resolved errors
                </p>
              </div>

              {failedJobs.length > 0 && (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleRetryFailedQueueJob('all')}
                    disabled={actionLoadingKey === 'retry-all'}
                    className="text-xs text-emerald-600 border-emerald-300 hover:bg-emerald-50"
                  >
                    <RotateCw className="h-3.5 w-3.5 mr-1" />
                    Retry All
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={handleFlushFailedQueueJobs}
                    disabled={actionLoadingKey === 'flush-all'}
                    className="text-xs"
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                    Flush All
                  </Button>
                </div>
              )}
            </div>

            <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-xs">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 dark:bg-gray-800/60 border-b border-gray-200 dark:border-gray-800 text-xs text-gray-500 uppercase tracking-wider font-semibold">
                  <tr>
                    <th className="px-4 py-3">UUID / Job</th>
                    <th className="px-4 py-3">Queue</th>
                    <th className="px-4 py-3">Failed At</th>
                    <th className="px-4 py-3">Exception Summary</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {failedJobs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center py-12 text-gray-400">
                        <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2 opacity-80" />
                        No failed queue jobs! All queues are clean and operating smoothly.
                      </td>
                    </tr>
                  ) : (
                    failedJobs.map(job => (
                      <tr key={job.uuid} className="hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-gray-900 dark:text-gray-100">
                            {job.display_name}
                          </div>
                          <div className="font-mono text-xs text-gray-400">
                            {job.uuid}
                          </div>
                        </td>

                        <td className="px-4 py-3 font-mono text-xs text-gray-600 dark:text-gray-400">
                          {job.queue}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap text-xs text-gray-500">
                          {new Date(job.failed_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'medium' })}
                        </td>

                        <td className="px-4 py-3">
                          <div className="text-xs text-rose-600 dark:text-rose-400 line-clamp-2 font-mono">
                            {job.exception_summary}
                          </div>
                        </td>

                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setSelectedFailedJob(job)}
                              className="text-xs h-7 px-2 text-gray-600 hover:text-gray-900"
                            >
                              Stack Trace
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleRetryFailedQueueJob(job.uuid)}
                              disabled={actionLoadingKey === `retry-${job.uuid}`}
                              className="text-xs h-7 px-2 text-emerald-600 border-emerald-300 hover:bg-emerald-50"
                            >
                              <RotateCw className="h-3 w-3 mr-1" />
                              Retry
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteFailedQueueJob(job.id)}
                              disabled={actionLoadingKey === `del-${job.id}`}
                              className="text-xs h-7 px-2 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 4: cPanel & Server Configuration Guide */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === 'cpanel' && (
        <div className="space-y-6">
          {/* Hosting Notice */}
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <p className="font-semibold text-sm">cPanel Production Scheduler Configuration</p>
              <p>
                Laravel scheduled tasks do not execute automatically on production servers unless a system Cron Job is registered in your cPanel dashboard.
                Follow the verified steps below to ensure automated backups, attendance sync, overdue invoice notifications, and background queue workers run 24/7.
              </p>
            </div>
          </div>

          {/* Master Cron Command Box */}
          <Card className="border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center justify-between">
                <span>1. Primary Laravel Scheduler Cron Command (Run Every Minute)</span>
                <Badge className="bg-blue-600 text-white text-xs">Required</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-gray-600 dark:text-gray-400">
                Copy and paste this exact command into the cPanel "Cron Jobs" interface. It dynamically calls Laravel's scheduler once every minute, which triggers all due background jobs:
              </p>
              <div className="flex items-center gap-2 bg-gray-900 text-gray-100 p-3 rounded-lg font-mono text-xs border border-gray-800">
                <span className="text-emerald-400 select-none">$</span>
                <span className="flex-1 overflow-x-auto whitespace-pre">
                  {cpanelGuide?.commands.schedule_cron || `* * * * * /usr/local/bin/php ${cpanelGuide?.server_environment.artisan_path || '/home/username/public_html/artisan'} schedule:run >> /dev/null 2>&1`}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => copyToClipboard(cpanelGuide?.commands.schedule_cron || '', 'sched-cron')}
                  className="h-7 text-xs bg-gray-800 hover:bg-gray-700 text-white shrink-0"
                >
                  {copiedKey === 'sched-cron' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Queue Worker Cron Box */}
          <Card className="border border-purple-200 dark:border-purple-900 bg-purple-50/40 dark:bg-purple-950/20 shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center justify-between">
                <span>2. Background Queue Worker Cron Command (For Shared cPanel Hosting)</span>
                <Badge className="bg-purple-600 text-white text-xs">Recommended</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-gray-600 dark:text-gray-400">
                If your host does not permit long-running background supervisor daemons, use this cron job running every minute with the <code className="bg-purple-100 dark:bg-purple-950 text-purple-800 px-1 py-0.5 rounded">--stop-when-empty</code> flag to safely process accumulated jobs:
              </p>
              <div className="flex items-center gap-2 bg-gray-900 text-gray-100 p-3 rounded-lg font-mono text-xs border border-gray-800">
                <span className="text-purple-400 select-none">$</span>
                <span className="flex-1 overflow-x-auto whitespace-pre">
                  {cpanelGuide?.commands.queue_cron || `* * * * * /usr/local/bin/php ${cpanelGuide?.server_environment.artisan_path || '/home/username/public_html/artisan'} queue:work --stop-when-empty --tries=3 --timeout=60 >> /dev/null 2>&1`}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => copyToClipboard(cpanelGuide?.commands.queue_cron || '', 'queue-cron')}
                  className="h-7 text-xs bg-gray-800 hover:bg-gray-700 text-white shrink-0"
                >
                  {copiedKey === 'queue-cron' ? <Check className="h-3.5 w-3.5 text-purple-400" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Step-by-Step Instructions */}
          <div className="border border-gray-200 dark:border-gray-800 rounded-xl bg-white dark:bg-gray-900 p-5 space-y-4">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Step-by-Step cPanel Configuration
            </h3>

            <div className="space-y-3">
              {cpanelGuide?.cpanel_steps.map(step => (
                <div key={step.step} className="flex items-start gap-3 p-3 rounded-lg bg-gray-50 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-800">
                  <div className="flex items-center justify-center h-6 w-6 rounded-full bg-blue-600 text-white text-xs font-bold shrink-0 mt-0.5">
                    {step.step}
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-gray-900 dark:text-gray-100">
                      {step.title}
                    </h4>
                    <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                      {step.instruction}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Server Environment Specs */}
          <Card className="border border-gray-200 dark:border-gray-800 shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                Detected Server Environment Details
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs font-mono">
                <div className="p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700">
                  <span className="text-gray-400 block font-sans">PHP Version:</span>
                  <span className="font-semibold text-gray-800 dark:text-gray-200">{cpanelGuide?.server_environment.php_version}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700">
                  <span className="text-gray-400 block font-sans">Timezone:</span>
                  <span className="font-semibold text-gray-800 dark:text-gray-200">{cpanelGuide?.server_environment.timezone}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700">
                  <span className="text-gray-400 block font-sans">Memory Limit:</span>
                  <span className="font-semibold text-gray-800 dark:text-gray-200">{cpanelGuide?.server_environment.memory_limit}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700">
                  <span className="text-gray-400 block font-sans">Queue Connection:</span>
                  <span className="font-semibold text-gray-800 dark:text-gray-200 uppercase">{cpanelGuide?.server_environment.queue_driver}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Troubleshooting Checklist */}
          <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 space-y-2">
            <h4 className="text-xs font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider flex items-center gap-1.5">
              <HelpCircle className="h-4 w-4 text-blue-500" />
              Troubleshooting & Host Environment Checklist
            </h4>
            <ul className="text-xs text-gray-600 dark:text-gray-400 space-y-1 list-disc list-inside">
              {cpanelGuide?.troubleshooting.map((tip, idx) => (
                <li key={idx}>{tip}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* Modal: Execution Log STDOUT Output */}
      {/* ------------------------------------------------------------------ */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-800">
              <div className="flex items-center gap-2">
                <Terminal className="h-5 w-5 text-blue-500" />
                <div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                    Execution Log #{selectedLog.id} — {selectedLog.job_name}
                  </h3>
                  <div className="text-xs text-gray-400 flex items-center gap-2 mt-0.5">
                    <span>Started: {new Date(selectedLog.started_at).toLocaleString()}</span>
                    <span>· Duration: {selectedLog.duration_ms ?? 0} ms</span>
                    <span>· Status: {selectedLog.status}</span>
                  </div>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedLog(null)}
                className="h-8 w-8 p-0"
              >
                ✕
              </Button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 font-mono text-xs space-y-3 bg-gray-950 text-gray-200">
              {selectedLog.error_message && (
                <div className="p-3 bg-rose-950/60 border border-rose-800 text-rose-300 rounded-lg whitespace-pre-wrap">
                  <div className="font-bold mb-1 flex items-center gap-1.5 text-rose-400">
                    <AlertTriangle className="h-4 w-4" />
                    Exception / Fatal Error:
                  </div>
                  {selectedLog.error_message}
                </div>
              )}

              <div className="whitespace-pre-wrap leading-relaxed">
                {selectedLog.output_log || (
                  <span className="text-gray-500 italic">No console stdout was emitted by this task.</span>
                )}
              </div>
            </div>

            <div className="p-3 bg-gray-50 dark:bg-gray-800 border-t border-gray-200 dark:border-gray-800 flex justify-between items-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => copyToClipboard(selectedLog.output_log || selectedLog.error_message || '', 'modal-log')}
                className="text-xs flex items-center gap-1.5"
              >
                {copiedKey === 'modal-log' ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                Copy Output
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSelectedLog(null)}
                className="text-xs"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* Modal: Failed Queue Job Stack Trace */}
      {/* ------------------------------------------------------------------ */}
      {selectedFailedJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-800">
              <div className="flex items-center gap-2">
                <AlertOctagon className="h-5 w-5 text-rose-500" />
                <div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                    Failed Queue Job: {selectedFailedJob.display_name}
                  </h3>
                  <div className="text-xs text-gray-400 font-mono mt-0.5">
                    UUID: {selectedFailedJob.uuid} · Queue: {selectedFailedJob.queue}
                  </div>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedFailedJob(null)}
                className="h-8 w-8 p-0"
              >
                ✕
              </Button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 font-mono text-xs bg-gray-950 text-rose-200 whitespace-pre-wrap leading-relaxed">
              {selectedFailedJob.exception_full}
            </div>

            <div className="p-3 bg-gray-50 dark:bg-gray-800 border-t border-gray-200 dark:border-gray-800 flex justify-between items-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => copyToClipboard(selectedFailedJob.exception_full, 'failed-trace')}
                className="text-xs flex items-center gap-1.5"
              >
                {copiedKey === 'failed-trace' ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                Copy Stack Trace
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSelectedFailedJob(null)}
                className="text-xs"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ScheduledJobsPage;
