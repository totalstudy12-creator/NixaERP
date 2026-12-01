import { create } from 'zustand';

export type MaintenanceModeType = 'normal' | 'full' | 'read_only';

export interface PublicMaintenanceStatus {
  enabled: boolean;
  mode: MaintenanceModeType;
  title: string;
  message: string;
  timezone: string;
  scheduled_start_at: string | null;
  estimated_completion_at: string | null;
  support_email: string | null;
  support_phone: string | null;
  support_url: string | null;
  logo_url: string | null;
  primary_color: string;
  retry_after_seconds: number | null;
}

interface MaintenanceStore {
  status: PublicMaintenanceStatus;
  loaded: boolean;
  loading: boolean;
  lastCheckedAt: number | null;
  fetchStatus: () => Promise<PublicMaintenanceStatus>;
  applyServerSignal: (code: string, payload?: any) => void;
}

const DEFAULT_STATUS: PublicMaintenanceStatus = {
  enabled: false,
  mode: 'normal',
  title: 'System Under Maintenance',
  message: 'We are currently performing scheduled maintenance to improve system performance and reliability.',
  timezone: 'Asia/Kolkata',
  scheduled_start_at: null,
  estimated_completion_at: null,
  support_email: null,
  support_phone: null,
  support_url: null,
  logo_url: null,
  primary_color: '#4f46e5',
  retry_after_seconds: null,
};

function resolveApiBase(): string {
  const envBase = (import.meta as any)?.env?.VITE_API_BASE;
  if (typeof envBase === 'string' && envBase.trim()) {
    return envBase.replace(/\/+$/, '');
  }
  return '/api';
}

export const useMaintenanceStore = create<MaintenanceStore>((set, get) => ({
  status: DEFAULT_STATUS,
  loaded: false,
  loading: false,
  lastCheckedAt: null,

  fetchStatus: async () => {
    if (get().loading) {
      return get().status;
    }
    set({ loading: true });
    try {
      const res = await fetch(`${resolveApiBase()}/maintenance/status`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!res.ok) {
        return get().status;
      }
      const json = await res.json();
      const next: PublicMaintenanceStatus = {
        ...DEFAULT_STATUS,
        ...(json?.data ?? {}),
      };
      set({
        status: next,
        loaded: true,
        lastCheckedAt: Date.now(),
      });
      return next;
    } catch {
      return get().status;
    } finally {
      set({ loading: false, loaded: true });
    }
  },

  applyServerSignal: (code: string, payload?: any) => {
    const current = get().status;
    if (code === 'SYSTEM_MAINTENANCE') {
      set({
        status: {
          ...current,
          enabled: true,
          mode: 'full',
          title: payload?.data?.title || current.title,
          estimated_completion_at: payload?.data?.estimated_completion ?? current.estimated_completion_at,
        },
        loaded: true,
        lastCheckedAt: Date.now(),
      });
    } else if (code === 'SYSTEM_READ_ONLY') {
      set({
        status: {
          ...current,
          enabled: true,
          mode: 'read_only',
          estimated_completion_at: payload?.data?.estimated_completion ?? current.estimated_completion_at,
        },
        loaded: true,
        lastCheckedAt: Date.now(),
      });
    }
  },
}));
