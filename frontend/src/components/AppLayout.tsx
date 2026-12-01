// src/components/AppLayout.tsx
import { useState, useEffect, Suspense, lazy } from 'react';
import { Outlet, useLocation, Link } from 'react-router-dom';
import clsx from 'clsx';
import { Navbar } from './Navbar';
import { Sidebar } from './Sidebar';
import { OfflineModal } from './OfflineModal';
import { useMaintenanceStore } from '../store/maintenance';
import { useAuthStore } from '../store/auth';
import { Lock, ShieldAlert, Wrench } from 'lucide-react';

const FloatingVoiceAgent = lazy(() =>
  import('./FloatingVoiceAgent').then((m) => ({ default: m.FloatingVoiceAgent }))
);

function MaintenanceStatusBanner() {
  const maintenance = useMaintenanceStore((s) => s.status);
  const hasBypass = useAuthStore((s) => s.hasPermission('system.maintenance.bypass'));
  const canManage = useAuthStore((s) =>
    s.hasAnyPermission(['system.maintenance.view', 'system.maintenance.manage'])
  );

  if (!maintenance.enabled || maintenance.mode === 'normal') {
    return null;
  }

  if (maintenance.mode === 'full' && hasBypass) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300/70 bg-amber-50 px-4 py-2 text-xs text-amber-950">
        <div className="flex items-center gap-2 font-medium">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            <strong>Full Maintenance Mode Active</strong> — You are accessing the ERP via authorized administrator bypass.
          </span>
        </div>
        {canManage && (
          <Link
            to="/settings?tab=maintenance"
            className="inline-flex items-center gap-1 rounded-lg bg-amber-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800"
          >
            <Wrench className="h-3 w-3" />
            Manage Maintenance
          </Link>
        )}
      </div>
    );
  }

  if (maintenance.mode === 'read_only') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200 bg-indigo-50 px-4 py-2 text-xs text-indigo-950">
        <div className="flex items-center gap-2 font-medium">
          <Lock className="h-4 w-4 shrink-0 text-indigo-600" />
          <span>
            <strong>Read-Only Maintenance Mode</strong> — Viewing is permitted; creating, editing, and deleting records is temporarily disabled
            {hasBypass ? ' for standard staff (your bypass is active).' : '.'}
          </span>
        </div>
        {canManage && (
          <Link
            to="/settings?tab=maintenance"
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-600"
          >
            <Wrench className="h-3 w-3" />
            Manage
          </Link>
        )}
      </div>
    );
  }

  return null;
}

export function AppLayout() {
  const location = useLocation();
  const isAiAssistantPage = location.pathname.startsWith('/ai-assistant');
  const [sidebarOpen, setSidebarOpen] = useState(
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false
  );

  useEffect(() => {
    const handleResize = () => {
      setSidebarOpen(window.innerWidth >= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 antialiased flex flex-col">
      {/* Fixed Top Navigation Header */}
      <Navbar onMenuClick={() => setSidebarOpen((open) => !open)} />

      {/* Main Content + Sidebar Layout Wrapper */}
      <div className="flex flex-1 relative pt-16 min-h-screen">
        {/* Responsive RBAC Navigation Sidebar */}
        <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

        {/* Dynamic Content + Footer Column */}
        <div
          className={clsx(
            'flex flex-1 flex-col transition-all duration-300 min-w-0 w-full',
            sidebarOpen ? 'md:pl-72' : 'md:pl-0'
          )}
        >
          <main className="flex-1 w-full min-w-0">
            <MaintenanceStatusBanner />
            <Suspense
              fallback={
                <div className="flex min-h-[400px] items-center justify-center">
                  <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </main>

          {/* Redesigned Modern Footer */}
          <footer className="mt-auto border-t border-slate-200/90 bg-white/90 backdrop-blur-md px-4 py-3.5 text-xs text-slate-600 sm:px-8">
            <div className="mx-auto flex max-w-[2400px] 2xl:max-w-[2800px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-center sm:text-left">
              <div className="flex items-center justify-center sm:justify-start gap-2">
                <span className="font-bold text-slate-800">RaptorERP</span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-600">Enterprise Operating System © 2026</span>
              </div>

              <div className="flex items-center justify-center sm:justify-end gap-4 text-[11px] text-slate-500">
                <div className="flex items-center gap-1.5">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                  </span>
                  <span className="font-medium text-emerald-700">API Online</span>
                </div>
                <span className="text-slate-300">|</span>
                <Link to="/system/audit-monitoring" className="hover:text-indigo-600 transition">
                  Telemetry & Health
                </Link>
                <span className="text-slate-300">|</span>
                <Link to="/settings" className="hover:text-indigo-600 transition">
                  Settings
                </Link>
                <span className="text-slate-300">|</span>
                <span className="font-mono text-slate-400">v2.4.0</span>
              </div>
            </div>
          </footer>
        </div>
      </div>

      {/* Global No-Internet Detection Modal */}
      <OfflineModal />

      {!isAiAssistantPage && (
        <Suspense fallback={null}>
          <FloatingVoiceAgent />
        </Suspense>
      )}
    </div>
  );
}

export default AppLayout;
