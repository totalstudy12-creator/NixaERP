// frontend/src/components/OfflineModal.tsx
import React, { useState, useEffect, useCallback } from 'react';
import { WifiOff, RefreshCw, CheckCircle2, AlertTriangle, X } from 'lucide-react';
import { apiClient } from '../api';
import { useNotification } from './NotificationContext';

export function OfflineModal() {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [isChecking, setIsChecking] = useState(false);
  const [wasOffline, setWasOffline] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const { showSuccess, showInfo } = useNotification();

  const verifyConnection = useCallback(async () => {
    setIsChecking(true);
    try {
      // Ping backend or public asset with cache-buster
      const response = await fetch(`/favicon.svg?_t=${Date.now()}`, {
        method: 'HEAD',
        cache: 'no-store',
      });
      if (response.ok || response.status < 500) {
        setIsOffline(false);
        setDismissed(false);
        if (wasOffline) {
          showSuccess('Connection Restored', 'You are back online.');
          setWasOffline(false);
        }
      } else {
        setIsOffline(true);
      }
    } catch {
      setIsOffline(true);
      setWasOffline(true);
    } finally {
      setIsChecking(false);
    }
  }, [wasOffline, showSuccess]);

  useEffect(() => {
    const handleOnline = () => {
      verifyConnection();
    };

    const handleOffline = () => {
      setIsOffline(true);
      setWasOffline(true);
      setDismissed(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Periodic check every 30 seconds if offline
    let interval: number | undefined;
    if (isOffline) {
      interval = window.setInterval(verifyConnection, 15000);
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (interval) clearInterval(interval);
    };
  }, [isOffline, verifyConnection]);

  if (!isOffline || dismissed) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/50 shadow-2xl shadow-black/40">
        {/* Header decoration */}
        <div className="bg-gradient-to-r from-amber-500 via-rose-500 to-amber-600 h-1.5 w-full" />

        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900">
                <WifiOff className="h-6 w-6 animate-pulse" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  No Internet Connection
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Offline mode detected
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors p-1 rounded-lg"
              title="Dismiss warning"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 p-3 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2 font-semibold mb-1">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>Offline Safety Notice</span>
            </div>
            Your device appears to have lost network connection. Cloud actions, transactions, and live syncing will pause until connection is restored.
          </div>

          <div className="mt-5 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
            >
              Continue Offline
            </button>
            <button
              type="button"
              onClick={verifyConnection}
              disabled={isChecking}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 text-xs font-semibold shadow-xs transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isChecking ? 'animate-spin' : ''}`} />
              {isChecking ? 'Checking Network…' : 'Retry Connection'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
