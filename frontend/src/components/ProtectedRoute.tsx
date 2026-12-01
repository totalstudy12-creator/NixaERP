import { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuthStore } from '../store/auth';
import { useMaintenanceStore } from '../store/maintenance';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const loadingUser = useAuthStore((s) => s.loadingUser);
  const hasBypass = useAuthStore((s) => s.hasPermission('system.maintenance.bypass'));
  const maintenance = useMaintenanceStore((s) => s.status);
  const maintenanceLoaded = useMaintenanceStore((s) => s.loaded);

  if (!isAuthenticated) {
    if (maintenanceLoaded && maintenance.enabled && maintenance.mode === 'full') {
      return <Navigate to="/maintenance" replace />;
    }
    return <Navigate to="/login" replace />;
  }

  if (loadingUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600" role="status">
        Loading your access...
      </div>
    );
  }

  if (maintenanceLoaded && maintenance.enabled && maintenance.mode === 'full' && !hasBypass) {
    return <Navigate to="/maintenance" replace />;
  }

  return <>{children}</>;
}
