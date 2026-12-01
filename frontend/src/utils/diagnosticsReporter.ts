import { API_BASE } from '../api';
import { useAuthStore } from '../store/auth';

const recentHashes = new Map<string, number>();
const DEDUP_WINDOW_MS = 60_000;
let installed = false;

export interface FrontendErrorPayload {
  message: string;
  error_type?: string;
  component?: string;
  route?: string;
  stack?: string;
}

export async function reportFrontendError(payload: FrontendErrorPayload): Promise<string | null> {
  try {
    const token = useAuthStore.getState().token;
    if (!token) return null;

    const msg = (payload.message || 'Unknown frontend error').slice(0, 1000);
    // Never loop on our own diagnostics endpoint
    if (msg.includes('diagnostics/frontend-error')) {
      return null;
    }

    const key = `${payload.error_type || 'err'}:${msg.slice(0, 120)}`;
    const now = Date.now();
    const lastSent = recentHashes.get(key);
    if (lastSent && now - lastSent < DEDUP_WINDOW_MS) {
      return null;
    }
    recentHashes.set(key, now);

    const res = await fetch(`${API_BASE}/diagnostics/frontend-error`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        message: msg,
        error_type: payload.error_type || 'FrontendRuntimeError',
        component: payload.component?.slice(0, 200),
        route: payload.route || (typeof window !== 'undefined' ? window.location.pathname : '/'),
        stack: payload.stack?.slice(0, 4000),
      }),
    });

    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    return json?.incident_id ?? null;
  } catch {
    return null;
  }
}

export function installGlobalDiagnosticsCapture(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('error', (event: ErrorEvent) => {
    const msg = event.message || 'Unhandled runtime script error';
    const isChunkLoad = /Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(msg);
    void reportFrontendError({
      message: msg,
      error_type: isChunkLoad ? 'ModuleLoadError' : 'WindowRuntimeError',
      stack: event.error?.stack,
    });
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : 'Unhandled promise rejection';
    void reportFrontendError({
      message: msg,
      error_type: 'UnhandledPromiseRejection',
      stack: reason instanceof Error ? reason.stack : undefined,
    });
  });
}
