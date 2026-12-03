// src/components/biometric/DeviceWorkspaceView.tsx
import React, { useMemo, useState } from 'react';
import {
  FiActivity,
  FiAlertCircle,
  FiAlertTriangle,
  FiArrowLeft,
  FiCheck,
  FiCheckCircle,
  FiChevronLeft,
  FiChevronRight,
  FiClock,
  FiCopy,
  FiCpu,
  FiEye,
  FiEyeOff,
  FiHardDrive,
  FiLock,
  FiRefreshCw,
  FiSearch,
  FiShield,
  FiSliders,
  FiThermometer,
  FiTrash2,
  FiUploadCloud,
  FiUserCheck,
  FiUserPlus,
  FiWifi,
  FiXCircle,
  FiZap,
} from 'react-icons/fi';
import {
  BiometricDevice,
  BiometricPermissions,
  CommandsMeta,
  DeviceCommand,
  extractApiError,
  FingerprintEnrollment,
  FirmwareRelease,
  formatBytes,
  getCommandStatusBadge,
  getCommandTypeLabel,
  getSignalMeta,
  getTemperatureTone,
  isCommandActive,
  TrackedCommandState,
} from './types';

export type WorkspaceTab = 'telemetry' | 'fingerprints' | 'wifi' | 'ota' | 'commands';

export interface DeviceWorkspaceViewProps {
  device: BiometricDevice;
  permissions: BiometricPermissions;
  activeTab: WorkspaceTab;
  enrollments: FingerprintEnrollment[];
  loadingEnrollments: boolean;
  enrollmentsError: string | null;
  commands: DeviceCommand[];
  commandsMeta: CommandsMeta | null;
  loadingCommands: boolean;
  commandsError: string | null;
  commandStatusFilter: string;
  commandTypeFilter: string;
  firmwares: FirmwareRelease[];
  loadingFirmwares: boolean;
  firmwaresError: string | null;
  trackedCommand: TrackedCommandState | null;
  deletingDevice: boolean;
  backgroundSyncWarning: string | null;
  onBack: () => void;
  onTabChange: (tab: WorkspaceTab) => void;
  onRequestResetToken: () => void;
  onRequestRestart: () => void;
  onRequestDeleteDevice: () => void;
  onOpenEnrollModal: () => void;
  onRequestDeleteEnrollment: (enrollment: FingerprintEnrollment) => void;
  onReplaceEnrollment: (enrollment: FingerprintEnrollment) => void;
  onRequestClearAll: () => void;
  onReloadEnrollments: () => void;
  onCommitWifi: (ssid: string, password: string) => Promise<void>;
  onOpenUploadFirmware: () => void;
  onRequestDeployOta: (firmware: FirmwareRelease) => void;
  onReloadFirmwares: () => void;
  onCommandFilterChange: (status: string, type: string, page: number) => void;
  onOpenLiveTrackerModal: () => void;
  onDismissTrackedCommand: () => void;
}

export const DeviceWorkspaceView: React.FC<DeviceWorkspaceViewProps> = ({
  device,
  permissions,
  activeTab,
  enrollments,
  loadingEnrollments,
  enrollmentsError,
  commands,
  commandsMeta,
  loadingCommands,
  commandsError,
  commandStatusFilter,
  commandTypeFilter,
  firmwares,
  loadingFirmwares,
  firmwaresError,
  trackedCommand,
  deletingDevice,
  backgroundSyncWarning,
  onBack,
  onTabChange,
  onRequestResetToken,
  onRequestRestart,
  onRequestDeleteDevice,
  onOpenEnrollModal,
  onRequestDeleteEnrollment,
  onReplaceEnrollment,
  onRequestClearAll,
  onReloadEnrollments,
  onCommitWifi,
  onOpenUploadFirmware,
  onRequestDeployOta,
  onReloadFirmwares,
  onCommandFilterChange,
  onOpenLiveTrackerModal,
  onDismissTrackedCommand,
}) => {
  const [fpSearch, setFpSearch] = useState('');
  const [wifiForm, setWifiForm] = useState({ ssid: '', password: '', showPassword: false });
  const [wifiSubmitting, setWifiSubmitting] = useState(false);
  const [wifiError, setWifiError] = useState<string | null>(null);
  const [copiedHashId, setCopiedHashId] = useState<number | null>(null);

  const tabs = useMemo(
    () =>
      [
        { id: 'telemetry' as const, label: 'Hardware Telemetry', icon: FiActivity, allowed: true },
        {
          id: 'fingerprints' as const,
          label: `Fingerprints (${enrollments.length || device.enrolled_count || 0})`,
          icon: FiUserCheck,
          allowed: permissions.canFingerprint,
        },
        { id: 'wifi' as const, label: 'Wi-Fi Config', icon: FiWifi, allowed: permissions.canWifi },
        { id: 'ota' as const, label: 'OTA Firmware', icon: FiUploadCloud, allowed: permissions.canFirmware },
        { id: 'commands' as const, label: 'Command Audit', icon: FiSliders, allowed: permissions.canAudit },
      ].filter((t) => t.allowed),
    [permissions, enrollments.length, device.enrolled_count]
  );

  const filteredEnrollments = useMemo(() => {
    const q = fpSearch.trim().toLowerCase();
    if (!q) return enrollments;
    return enrollments.filter(
      (enr) =>
        enr.employee_name.toLowerCase().includes(q) ||
        enr.employee_code.toLowerCase().includes(q) ||
        enr.department.toLowerCase().includes(q) ||
        String(enr.finger_slot_id).includes(q)
    );
  }, [enrollments, fpSearch]);

  const sigMeta = getSignalMeta(device.signal, device.is_online);
  const tempTone = getTemperatureTone(device.temperature || 0);
  const capacity = device.sensor_capacity || 1000;
  const allocatedCount = enrollments.length || device.enrolled_count || 0;
  const capacityPct = Math.min(100, Math.round((allocatedCount / capacity) * 100));

  const handleWifiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWifiError(null);
    if (!wifiForm.ssid.trim()) {
      setWifiError('Wi-Fi SSID is required.');
      return;
    }
    if (wifiForm.password.length < 8) {
      setWifiError('Wi-Fi password must be at least 8 characters.');
      return;
    }
    setWifiSubmitting(true);
    try {
      await onCommitWifi(wifiForm.ssid.trim(), wifiForm.password);
      setWifiForm({ ssid: '', password: '', showPassword: false });
    } catch (err: any) {
      setWifiError(extractApiError(err, 'Could not queue Wi-Fi configuration command.').message);
    } finally {
      setWifiSubmitting(false);
    }
  };

  const handleCopySha = async (fw: FirmwareRelease) => {
    if (!navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(fw.sha256_hash);
      setCopiedHashId(fw.id);
      setTimeout(() => setCopiedHashId(null), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="space-y-5">
      {/* Device Banner & Tabs */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 transition shrink-0"
              title="Back to fleet inventory"
              aria-label="Back to fleet inventory"
            >
              <FiArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900 truncate">{device.name}</h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                    device.is_online
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      device.is_online ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                    }`}
                  />
                  {device.is_online ? 'Live Connected' : 'Offline'}
                </span>
                {typeof device.is_paired === 'boolean' && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                      device.is_paired
                        ? 'bg-slate-50 text-slate-700 border-slate-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    <FiLock className="h-3 w-3" />
                    {device.is_paired ? 'Token Paired' : 'Unpaired · Ready to Pair'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  <strong>Company:</strong> {device.company_name || '—'} (#{device.company_id})
                </span>
                <span>
                  <strong>Branch:</strong> {device.branch_name || device.branch || 'All Branches'}
                  {device.branch_id ? ` (#${device.branch_id})` : ''}
                </span>
                <span>
                  <strong>UID:</strong> <code className="font-mono text-slate-700">{device.device_uid}</code>
                </span>
                <span>
                  <strong>IP:</strong> <code className="font-mono text-slate-700">{device.ip_address || '—'}</code>
                </span>
                <span>
                  <strong>Firmware:</strong> {device.firmware_version}
                </span>
                <span>
                  <strong>Power:</strong> {device.power || 'External'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {permissions.canManage && (
              <>
                <button
                  type="button"
                  onClick={onRequestResetToken}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition"
                >
                  <FiLock className="h-3.5 w-3.5" />
                  Allow Re-Pair
                </button>
                <button
                  type="button"
                  onClick={onRequestRestart}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-100 transition"
                >
                  <FiZap className="h-3.5 w-3.5" />
                  Restart ESP32
                </button>
              </>
            )}
            {permissions.canDeleteDevice && (
              <button
                type="button"
                onClick={onRequestDeleteDevice}
                disabled={deletingDevice}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 transition"
              >
                <FiTrash2 className="h-3.5 w-3.5" />
                {deletingDevice ? 'Deleting...' : 'Delete Device'}
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 overflow-x-auto text-xs sm:text-sm font-semibold mt-5 -mb-5">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`flex items-center gap-2 border-b-2 px-4 py-3 whitespace-nowrap transition-colors ${
                  isActive
                    ? 'border-cyan-600 text-cyan-700 font-bold'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Silent Background Telemetry Warning */}
      {backgroundSyncWarning && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800 flex items-center justify-between gap-2">
          <span>Live telemetry refresh warning: {backgroundSyncWarning}</span>
        </div>
      )}

      {/* Real-Time Tracked Command Banner */}
      {trackedCommand && trackedCommand.deviceId === device.id && (
        <div
          className={`rounded-2xl border p-4 shadow-xs text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            trackedCommand.status === 'completed'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : isCommandActive(trackedCommand.status)
                ? 'bg-cyan-50 border-cyan-200 text-cyan-950'
                : 'bg-rose-50 border-rose-200 text-rose-950'
          }`}
        >
          <div className="flex items-start gap-3">
            {trackedCommand.status === 'completed' ? (
              <FiCheckCircle className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : isCommandActive(trackedCommand.status) ? (
              <FiRefreshCw className="h-5 w-5 text-cyan-600 animate-spin shrink-0 mt-0.5" />
            ) : (
              <FiXCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold">
                  {trackedCommand.commandType === 'enroll_fingerprint'
                    ? `Live Enrollment: ${trackedCommand.employeeName || 'Employee'} (${trackedCommand.fingerLabel || 'Finger'})`
                    : `${getCommandTypeLabel(trackedCommand.commandType)}`}
                </span>
                <span className="rounded-full bg-white/80 border border-current/15 px-2 py-0.5 font-mono text-[10px] uppercase font-bold">
                  {trackedCommand.status}
                </span>
                {trackedCommand.slotId && (
                  <span className="font-mono text-[11px]">Slot #{trackedCommand.slotId}</span>
                )}
              </div>
              <p className="text-[11px] opacity-90">
                {trackedCommand.status === 'pending' && 'Queued on server — awaiting ESP32 next command poll...'}
                {(trackedCommand.status === 'delivered' || trackedCommand.status === 'accepted') &&
                  'Received by ESP32 controller — preparing hardware action...'}
                {trackedCommand.status === 'running' &&
                  'Sensor active: 1 chirp = place finger · double chirp = lift finger · 1 chirp = place same finger again.'}
                {trackedCommand.status === 'completed' &&
                  `Confirmed by hardware${
                    trackedCommand.executionResult?.enrolled_count !== undefined
                      ? ` (Templates on sensor: ${trackedCommand.executionResult.enrolled_count})`
                      : ''
                  }.`}
                {!isCommandActive(trackedCommand.status) &&
                  trackedCommand.status !== 'completed' &&
                  (trackedCommand.errorDetails || `Execution ended with status "${trackedCommand.status}".`)}
              </p>
              {trackedCommand.lastPolledAt && (
                <p className="text-[10px] opacity-70 font-mono">
                  UUID: {trackedCommand.uuid.slice(0, 8)}... · Updated {trackedCommand.lastPolledAt}
                  {trackedCommand.pollError ? ` (${trackedCommand.pollError})` : ''}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {trackedCommand.commandType === 'enroll_fingerprint' && (
              <button
                type="button"
                onClick={onOpenLiveTrackerModal}
                className="rounded-xl bg-white/90 border border-slate-300 px-3 py-1.5 font-semibold text-slate-800 hover:bg-white transition"
              >
                View Live Progress
              </button>
            )}
            <button
              type="button"
              onClick={onDismissTrackedCommand}
              className="rounded-xl border border-current/20 px-2.5 py-1.5 font-semibold hover:bg-white/60 transition"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: TELEMETRY */}
      {activeTab === 'telemetry' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
              <div className="flex items-center justify-between text-slate-400 mb-1">
                <span className="text-[10px] font-bold uppercase">CPU Load</span>
                <FiCpu className="h-4 w-4 text-indigo-500" />
              </div>
              <div className="text-xl font-bold text-slate-900">{device.cpu}%</div>
              <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2 overflow-hidden">
                <div className="bg-indigo-600 h-full rounded-full" style={{ width: `${device.cpu}%` }} />
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
              <div className="flex items-center justify-between text-slate-400 mb-1">
                <span className="text-[10px] font-bold uppercase">RAM / Heap</span>
                <FiActivity className="h-4 w-4 text-cyan-500" />
              </div>
              <div className="text-xl font-bold text-slate-900">
                {device.free_heap > 1024 ? Math.round(device.free_heap / 1024) : device.free_heap} KB
              </div>
              <div className="text-[10px] text-slate-400 mt-1">Free Internal Heap</div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
              <div className="flex items-center justify-between text-slate-400 mb-1">
                <span className="text-[10px] font-bold uppercase">Flash Storage</span>
                <FiHardDrive className="h-4 w-4 text-emerald-500" />
              </div>
              <div className="text-xl font-bold text-slate-900">{device.flash}%</div>
              <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2 overflow-hidden">
                <div className="bg-emerald-600 h-full rounded-full" style={{ width: `${device.flash}%` }} />
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
              <div className="flex items-center justify-between text-slate-400 mb-1">
                <span className="text-[10px] font-bold uppercase">Temperature</span>
                <FiThermometer className="h-4 w-4 text-amber-500" />
              </div>
              <div className="text-xl font-bold text-slate-900">{device.temperature}°C</div>
              <div className={`text-[10px] mt-1 font-medium ${tempTone.className}`}>{tempTone.label}</div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
              <div className="flex items-center justify-between text-slate-400 mb-1">
                <span className="text-[10px] font-bold uppercase">Wi-Fi Signal</span>
                <FiWifi className={`h-4 w-4 ${sigMeta.toneClass}`} />
              </div>
              <div className="text-xl font-bold text-slate-900">{device.signal} dBm</div>
              <div className={`text-[10px] mt-1 font-medium ${sigMeta.toneClass}`}>{sigMeta.label}</div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
              <div className="flex items-center justify-between text-slate-400 mb-1">
                <span className="text-[10px] font-bold uppercase">Uptime</span>
                <FiClock className="h-4 w-4 text-slate-500" />
              </div>
              <div className="text-base font-bold text-slate-900 truncate">{device.uptime}</div>
              <div className="text-[10px] text-slate-400 mt-1">Restarts: {device.restart_count}</div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
            <h3 className="font-bold text-slate-900 text-sm mb-4">
              Hardware Specifications & Provisioning Profile
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 block mb-0.5 font-semibold">Microcontroller</span>
                <span className="font-bold text-slate-800">{device.model || 'ESP32-S3-N16R8'}</span>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 block mb-0.5 font-semibold">Biometric Sensor</span>
                <span className="font-bold text-slate-800">{device.sensor_model || 'R307S Optical UART'}</span>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 block mb-0.5 font-semibold">Sensor Utilization</span>
                <span className="font-bold text-slate-800">
                  {device.enrolled_count} / {capacity} ({capacityPct}%)
                </span>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 block mb-0.5 font-semibold">Last Restart Cause</span>
                <span className="font-bold text-slate-800">{device.last_restart_reason || 'Power On'}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: FINGERPRINT MANAGEMENT */}
      {activeTab === 'fingerprints' && permissions.canFingerprint && (
        <div className="space-y-4">
          <div className="flex items-start gap-3 bg-indigo-50 border border-indigo-200 p-4 rounded-2xl text-xs text-indigo-900">
            <FiShield className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-indigo-950">Hardware-Isolated Biometric Storage</h4>
              <p className="mt-0.5 text-indigo-800 leading-relaxed">
                Fingerprint images and mathematical templates never leave the R307S sensor flash memory.
                NixaERP stores only metadata (employee attribution, hardware slot index, finger label, and timestamp).
              </p>
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex-1 max-w-md space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900">
                  Allocated Templates: {allocatedCount} / {capacity}
                </span>
                <span className="font-mono text-slate-500">{capacityPct}% used</span>
              </div>
              <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                <div className="h-full bg-cyan-600 rounded-full transition-all" style={{ width: `${capacityPct}%` }} />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <FiSearch className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filter enrolled..."
                  value={fpSearch}
                  onChange={(e) => setFpSearch(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs outline-none focus:border-cyan-500"
                />
              </div>
              {permissions.canDeleteFp && (
                <button
                  type="button"
                  onClick={onRequestClearAll}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition"
                >
                  <FiTrash2 className="h-3.5 w-3.5" />
                  Wipe Sensor
                </button>
              )}
              {permissions.canEnroll && (
                <button
                  type="button"
                  onClick={onOpenEnrollModal}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-cyan-700 transition"
                >
                  <FiUserPlus className="h-3.5 w-3.5" />
                  Enroll Fingerprint
                </button>
              )}
            </div>
          </div>

          {enrollmentsError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-center justify-between">
              <span>{enrollmentsError}</span>
              <button type="button" onClick={onReloadEnrollments} className="font-bold underline">
                Retry
              </button>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200/80 bg-white overflow-x-auto shadow-xs">
            {loadingEnrollments ? (
              <div className="p-8 text-center text-xs text-slate-400">Loading sensor registrations...</div>
            ) : filteredEnrollments.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-400">
                <FiUserCheck className="mx-auto h-8 w-8 text-slate-300 mb-2" />
                {fpSearch.trim()
                  ? 'No enrolled templates match your search.'
                  : 'No employees currently enrolled on this device.'}
              </div>
            ) : (
              <table className="w-full text-left text-xs min-w-[640px]">
                <thead className="bg-slate-50/80 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Slot #</th>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Finger Label</th>
                    <th className="py-3 px-4">Enrolled</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEnrollments.map((enr) => (
                    <tr key={enr.id} className="hover:bg-slate-50/60 transition">
                      <td className="py-3 px-4 font-mono font-bold text-slate-800">#{enr.finger_slot_id}</td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-900 block">{enr.employee_name}</span>
                        <span className="text-[10px] text-slate-400 font-mono">{enr.employee_code}</span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{enr.department}</td>
                      <td className="py-3 px-4">
                        <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {enr.finger_label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                        {enr.enrolled_at ? new Date(enr.enrolled_at).toLocaleDateString() : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                            enr.status === 'enrolled'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {enr.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1">
                        {permissions.canEnroll && (
                          <button
                            type="button"
                            onClick={() => onReplaceEnrollment(enr)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-cyan-700 hover:bg-cyan-50 rounded-lg transition"
                            title="Re-enroll finger on sensor slot"
                          >
                            <FiRefreshCw className="h-3.5 w-3.5" />
                            Re-Enroll
                          </button>
                        )}
                        {permissions.canDeleteFp && (
                          <button
                            type="button"
                            onClick={() => onRequestDeleteEnrollment(enr)}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition align-middle"
                            title="Delete from physical sensor"
                            aria-label={`Delete fingerprint slot ${enr.finger_slot_id}`}
                          >
                            <FiTrash2 className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: WI-FI RECONFIGURATION */}
      {activeTab === 'wifi' && permissions.canWifi && (
        <div className="max-w-2xl space-y-5">
          <div className="bg-amber-50 border border-amber-200 p-4 rounded-2xl text-xs text-amber-900 flex items-start gap-3">
            <FiAlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-amber-950">Non-Volatile Automatic Rollback Safety</h4>
              <p className="mt-0.5 text-amber-800 leading-relaxed">
                When new Wi-Fi credentials are dispatched, the ESP32 verifies both association and backend
                reachability. If either fails, it automatically restores previous flash NVS credentials.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4">
            <h3 className="font-bold text-slate-900 text-sm">Configure Remote Wi-Fi Connection</h3>
            {wifiError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                <FiAlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{wifiError}</span>
              </div>
            )}
            <form onSubmit={handleWifiSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  New Wi-Fi SSID *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Office_WiFi"
                  value={wifiForm.ssid}
                  onChange={(e) => setWifiForm({ ...wifiForm, ssid: e.target.value })}
                  required
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Wi-Fi Password *
                </label>
                <div className="relative">
                  <input
                    type={wifiForm.showPassword ? 'text' : 'password'}
                    placeholder="Minimum 8 characters"
                    value={wifiForm.password}
                    onChange={(e) => setWifiForm({ ...wifiForm, password: e.target.value })}
                    required
                    minLength={8}
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 pr-10 outline-none focus:border-cyan-500"
                  />
                  <button
                    type="button"
                    onClick={() => setWifiForm({ ...wifiForm, showPassword: !wifiForm.showPassword })}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                    aria-label="Toggle password visibility"
                  >
                    {wifiForm.showPassword ? <FiEyeOff className="h-4 w-4" /> : <FiEye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={wifiSubmitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-cyan-700 disabled:opacity-50 transition"
              >
                <FiWifi className="h-4 w-4" />
                {wifiSubmitting ? 'Dispatching...' : 'Commit Wi-Fi Change'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 4: OTA FIRMWARE */}
      {activeTab === 'ota' && permissions.canFirmware && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Firmware Release Repository</h3>
              <p className="text-xs text-slate-500">
                Running firmware: <strong className="text-slate-800">{device.firmware_version}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenUploadFirmware}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition self-start sm:self-auto"
            >
              <FiUploadCloud className="h-4 w-4" />
              Upload Firmware (.bin)
            </button>
          </div>

          {firmwaresError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-center justify-between">
              <span>{firmwaresError}</span>
              <button type="button" onClick={onReloadFirmwares} className="font-bold underline">
                Retry
              </button>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200/80 bg-white overflow-x-auto shadow-xs">
            {loadingFirmwares ? (
              <div className="p-8 text-center text-xs text-slate-400">Loading firmware releases...</div>
            ) : firmwares.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-400">
                <FiUploadCloud className="mx-auto h-8 w-8 text-slate-300 mb-2" />
                No firmware releases uploaded yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs min-w-[640px]">
                <thead className="bg-slate-50/80 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Version</th>
                    <th className="py-3 px-4">Target Model</th>
                    <th className="py-3 px-4">Size</th>
                    <th className="py-3 px-4">SHA-256 Checksum</th>
                    <th className="py-3 px-4">Uploaded</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {firmwares.map((fw) => {
                    const isCurrent = device.firmware_version === fw.version;
                    return (
                      <tr key={fw.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-3 px-4 font-bold text-slate-900">
                          {fw.version}
                          {isCurrent && (
                            <span className="ml-2 rounded-md bg-emerald-50 text-emerald-700 text-[10px] px-1.5 py-0.5 border border-emerald-200">
                              Running
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 font-semibold">{fw.model}</td>
                        <td className="py-3 px-4 text-slate-500 font-mono">{formatBytes(fw.file_size)}</td>
                        <td className="py-3 px-4 font-mono text-[10px] text-slate-500">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate max-w-[180px]" title={fw.sha256_hash}>
                              {fw.sha256_hash}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopySha(fw)}
                              className="p-1 rounded hover:bg-slate-100 text-slate-500"
                              title="Copy SHA-256"
                            >
                              {copiedHashId === fw.id ? (
                                <FiCheck className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <FiCopy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-500">{new Date(fw.created_at).toLocaleDateString()}</td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onRequestDeployOta(fw)}
                            disabled={isCurrent}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-200 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-40 transition"
                          >
                            <FiZap className="h-3 w-3" />
                            {isCurrent ? 'Running' : 'Deploy OTA'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: COMMAND AUDIT LEDGER */}
      {activeTab === 'commands' && permissions.canAudit && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Remote Command Audit Ledger</h3>
              <p className="text-xs text-slate-500">
                Auditable log of instructions dispatched to {device.name}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={commandStatusFilter}
                onChange={(e) => onCommandFilterChange(e.target.value, commandTypeFilter, 1)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-cyan-500"
              >
                <option value="all">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="delivered">Delivered</option>
                <option value="running">Running</option>
                <option value="completed">Completed</option>
                <option value="failed">Failed</option>
                <option value="expired">Expired</option>
              </select>

              <select
                value={commandTypeFilter}
                onChange={(e) => onCommandFilterChange(commandStatusFilter, e.target.value, 1)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-cyan-500"
              >
                <option value="all">All Types</option>
                <option value="enroll_fingerprint">Enroll Fingerprint</option>
                <option value="delete_fingerprint">Delete Fingerprint</option>
                <option value="clear_all_fingerprints">Clear All Templates</option>
                <option value="configure_wifi">Wi-Fi Config</option>
                <option value="ota_update">OTA Firmware</option>
                <option value="restart">Restart</option>
              </select>

              <button
                type="button"
                onClick={() => onCommandFilterChange(commandStatusFilter, commandTypeFilter, commandsMeta?.current_page || 1)}
                disabled={loadingCommands}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FiRefreshCw className={`h-3 w-3 ${loadingCommands ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>
          </div>

          {commandsError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {commandsError}
            </div>
          )}

          <div className="rounded-2xl border border-slate-200/80 bg-white overflow-x-auto shadow-xs">
            {loadingCommands ? (
              <div className="p-8 text-center text-xs text-slate-400">Loading command ledger...</div>
            ) : commands.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-400">
                <FiSliders className="mx-auto h-8 w-8 text-slate-300 mb-2" />
                No matching commands in the audit log.
              </div>
            ) : (
              <table className="w-full text-left text-xs min-w-[700px]">
                <thead className="bg-slate-50/80 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Command UUID</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Actor</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Created</th>
                    <th className="py-3 px-4">Device ACK</th>
                    <th className="py-3 px-4">Outcome / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {commands.map((cmd) => (
                    <tr key={cmd.id} className="hover:bg-slate-50/60 transition">
                      <td className="py-3 px-4 font-mono text-[10px] text-slate-600" title={cmd.uuid}>
                        {cmd.uuid.slice(0, 8)}...
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800 text-[11px]">
                        {getCommandTypeLabel(cmd.command_type)}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{cmd.user?.name || 'System Auto'}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold border ${getCommandStatusBadge(
                            cmd.status
                          )}`}
                        >
                          {cmd.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                        {new Date(cmd.created_at).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                        {cmd.device_ack_at ? new Date(cmd.device_ack_at).toLocaleTimeString() : '—'}
                      </td>
                      <td
                        className="py-3 px-4 text-slate-600 max-w-xs truncate"
                        title={cmd.error_details || (cmd.execution_result ? JSON.stringify(cmd.execution_result) : '')}
                      >
                        {cmd.error_details ? (
                          <span className="text-rose-600 font-medium">{cmd.error_details}</span>
                        ) : cmd.execution_result ? (
                          <span className="text-slate-700 font-mono text-[10px]">
                            {JSON.stringify(cmd.execution_result)}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {commandsMeta && commandsMeta.last_page > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
                <span>
                  Page <strong>{commandsMeta.current_page}</strong> of <strong>{commandsMeta.last_page}</strong> ({commandsMeta.total} total)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={commandsMeta.current_page <= 1}
                    onClick={() => onCommandFilterChange(commandStatusFilter, commandTypeFilter, commandsMeta.current_page - 1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold hover:bg-slate-50 disabled:opacity-40"
                  >
                    <FiChevronLeft className="h-3.5 w-3.5" /> Prev
                  </button>
                  <button
                    type="button"
                    disabled={commandsMeta.current_page >= commandsMeta.last_page}
                    onClick={() => onCommandFilterChange(commandStatusFilter, commandTypeFilter, commandsMeta.current_page + 1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold hover:bg-slate-50 disabled:opacity-40"
                  >
                    Next <FiChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
