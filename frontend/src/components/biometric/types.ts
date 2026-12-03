// src/components/biometric/types.ts
export interface BiometricDevice {
  id: number;
  device_uid: string;
  name: string;
  model: string;
  sensor_model: string;
  sensor_capacity: number;
  enrolled_count: number;
  company_id: number;
  company_name: string;
  branch_id?: number | null;
  branch?: string;
  branch_name?: string;
  ip_address?: string | null;
  status: 'online' | 'offline';
  is_online: boolean;
  is_paired?: boolean;
  firmware_version: string;
  last_sync_at?: string | null;
  lastSync: string;
  last_sync_human?: string;
  wifi: string;
  signal: number;
  power: string;
  cpu: number;
  memory: number;
  flash: number;
  free_heap: number;
  temperature: number;
  uptime: string;
  restart_count: number;
  last_restart_reason: string;
}

export type CommandStatus =
  | 'pending'
  | 'delivered'
  | 'accepted'
  | 'running'
  | 'completed'
  | 'failed'
  | 'expired'
  | 'cancelled';

export interface DeviceCommand {
  id: number;
  uuid: string;
  command_type: string;
  payload: Record<string, any> | null;
  status: CommandStatus;
  device_ack_at?: string | null;
  execution_result?: Record<string, any> | null;
  error_details?: string | null;
  created_at: string;
  expires_at?: string | null;
  completed_at?: string | null;
  user?: { id: number; name: string; email: string } | null;
}

export interface CommandsMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export interface TrackedCommandState {
  deviceId: number;
  deviceName: string;
  uuid: string;
  commandType: string;
  employeeId?: number;
  employeeName?: string;
  fingerLabel?: string;
  slotId?: number;
  status: CommandStatus;
  createdAt?: string;
  deviceAckAt?: string | null;
  executionResult?: Record<string, any> | null;
  errorDetails?: string | null;
  lastPolledAt?: string;
  pollError?: string | null;
}

export interface FingerprintEnrollment {
  id: number;
  finger_slot_id: number;
  finger_label: string;
  status: string;
  enrolled_at?: string | null;
  last_verified_at?: string | null;
  employee_id: number;
  employee_name: string;
  employee_code: string;
  department: string;
}

export interface FirmwareRelease {
  id: number;
  version: string;
  model: string;
  chip_family: string;
  file_size: number;
  sha256_hash: string;
  release_notes?: string | null;
  is_active: boolean;
  uploaded_by: string;
  created_at: string;
}

export interface CompanyOption {
  id: number;
  name: string;
  code?: string;
}

export interface BranchOption {
  id: number;
  name: string;
  company_id: number;
  code?: string;
}

export interface EmployeeOption {
  id: number;
  first_name?: string;
  last_name?: string;
  employee_code?: string;
  company_id?: number;
  branch_id?: number;
}

export interface BiometricPermissions {
  canView: boolean;
  canManage: boolean;
  canDeleteDevice: boolean;
  canWifi: boolean;
  canFirmware: boolean;
  canAudit: boolean;
  canFingerprint: boolean;
  canEnroll: boolean;
  canDeleteFp: boolean;
  canManageRoles: boolean;
  isSuperAdmin: boolean;
}

export const isCommandActive = (status?: string | null): boolean =>
  status === 'pending' || status === 'delivered' || status === 'accepted' || status === 'running';

export function extractApiError(err: any, fallback = 'An unexpected error occurred.'): {
  message: string;
  fields: string[];
  status?: number;
} {
  const fields: string[] = [];
  if (err?.validationErrors && typeof err.validationErrors === 'object') {
    Object.values(err.validationErrors).forEach((val: any) => {
      if (Array.isArray(val)) {
        val.forEach((m) => m && fields.push(String(m)));
      } else if (val) {
        fields.push(String(val));
      }
    });
  }
  const baseMessage = err?.backendMessage || err?.message || fallback;
  const message = fields.length > 0 && !fields.includes(baseMessage) ? fields[0] : baseMessage;
  return { message, fields, status: err?.status };
}

export function getSignalMeta(rssi: number, isOnline: boolean): {
  label: string;
  bars: number;
  toneClass: string;
} {
  if (!isOnline || rssi === 0) {
    return { label: 'Disconnected', bars: 0, toneClass: 'text-slate-400' };
  }
  if (rssi >= -55) return { label: 'Excellent', bars: 4, toneClass: 'text-emerald-600' };
  if (rssi >= -67) return { label: 'Good', bars: 3, toneClass: 'text-cyan-600' };
  if (rssi >= -78) return { label: 'Fair', bars: 2, toneClass: 'text-amber-600' };
  return { label: 'Weak', bars: 1, toneClass: 'text-rose-600' };
}

export function getTemperatureTone(tempC: number): { label: string; className: string } {
  if (tempC >= 75) return { label: 'High Thermal Load', className: 'text-rose-600' };
  if (tempC >= 60) return { label: 'Warm', className: 'text-amber-600' };
  return { label: 'Normal', className: 'text-emerald-600' };
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getCommandTypeLabel(commandType: string): string {
  const labels: Record<string, string> = {
    enroll_fingerprint: 'Enroll Fingerprint',
    delete_fingerprint: 'Delete Fingerprint',
    clear_all_fingerprints: 'Clear All Templates',
    configure_wifi: 'Wi-Fi Update',
    ota_update: 'OTA Firmware Update',
    restart: 'Remote Restart',
  };
  return labels[commandType] || commandType.replace(/_/g, ' ');
}

export function getCommandStatusBadge(status: string): string {
  switch (status) {
    case 'completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'failed':
    case 'expired':
    case 'cancelled':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'running':
      return 'bg-cyan-50 text-cyan-700 border-cyan-200';
    case 'delivered':
    case 'accepted':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    default:
      return 'bg-amber-50 text-amber-700 border-amber-200';
  }
}
