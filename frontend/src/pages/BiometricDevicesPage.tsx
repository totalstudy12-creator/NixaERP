// src/pages/BiometricDevicesPage.tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FiCheck,
  FiLock,
  FiPlus,
  FiRefreshCw,
  FiServer,
  FiSettings,
  FiShield,
} from 'react-icons/fi';
import { apiClient } from '../api';
import { useNotification } from '../components/NotificationContext';
import { usePermission } from '../hooks/usePermission';
import { useAuthStore } from '../store/auth';
import { PermissionDeniedPage } from './PermissionDeniedPage';
import { ConfirmActionModal } from '../components/biometric/ConfirmActionModal';
import { DeviceFleetView } from '../components/biometric/DeviceFleetView';
import { DeviceWorkspaceView, WorkspaceTab } from '../components/biometric/DeviceWorkspaceView';
import { EnrollmentModal } from '../components/biometric/EnrollmentModal';
import { RegisterDeviceModal } from '../components/biometric/RegisterDeviceModal';
import { UploadFirmwareModal } from '../components/biometric/UploadFirmwareModal';
import {
  BiometricDevice,
  BiometricPermissions,
  BranchOption,
  CommandsMeta,
  CompanyOption,
  DeviceCommand,
  EmployeeOption,
  extractApiError,
  FingerprintEnrollment,
  FirmwareRelease,
  isCommandActive,
  TrackedCommandState,
} from '../components/biometric/types';

interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'danger' | 'warning' | 'info';
  action: () => Promise<void>;
}

export function BiometricDevicesPage() {
  const { showSuccess, showError } = useNotification();
  const { canAny, isSuperAdmin } = usePermission();
  const authUser = useAuthStore((s) => s.user);

  const permissions = useMemo<BiometricPermissions>(() => {
    const canManage =
      isSuperAdmin ||
      canAny(['biometric.devices.manage', 'manage biometric devices', 'register biometric device']);
    const canDeleteDevice =
      isSuperAdmin ||
      canAny(['biometric.devices.delete', 'delete biometric device', 'biometric.devices.manage', 'manage biometric devices']);
    const canView =
      isSuperAdmin ||
      canAny(['biometric.devices.view', 'view biometric devices', 'view biometric scans']) ||
      canManage ||
      canDeleteDevice;
    return {
      canView,
      canManage,
      canDeleteDevice,
      canWifi: isSuperAdmin || canAny(['biometric.devices.network.manage']) || canManage,
      canFirmware: isSuperAdmin || canAny(['biometric.devices.firmware.update']) || canManage,
      canAudit: isSuperAdmin || canAny(['biometric.devices.audit.view', 'view biometric audit']) || canManage,
      canFingerprint: isSuperAdmin || canAny(['biometric.fingerprints.view']) || canView,
      canEnroll: isSuperAdmin || canAny(['biometric.fingerprints.enroll', 'start device enrollment']) || canManage,
      canDeleteFp: isSuperAdmin || canAny(['biometric.fingerprints.delete']) || canManage,
      canManageRoles:
        isSuperAdmin ||
        canAny(['users.view', 'roles.view', 'users.manage', 'roles.manage', 'manage users', 'manage roles']),
      isSuperAdmin,
    };
  }, [isSuperAdmin, canAny]);

  /* ---- Fleet State ---- */
  const [devices, setDevices] = useState<BiometricDevice[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(true);
  const [fleetError, setFleetError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCompany, setSelectedCompany] = useState<string>('all');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');

  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);

  /* ---- Active Workspace State ---- */
  const [activeDevice, setActiveDevice] = useState<BiometricDevice | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('telemetry');
  const [backgroundSyncWarning, setBackgroundSyncWarning] = useState<string | null>(null);

  const [enrollments, setEnrollments] = useState<FingerprintEnrollment[]>([]);
  const [loadingEnrollments, setLoadingEnrollments] = useState(false);
  const [enrollmentsError, setEnrollmentsError] = useState<string | null>(null);

  const [commands, setCommands] = useState<DeviceCommand[]>([]);
  const [commandsMeta, setCommandsMeta] = useState<CommandsMeta | null>(null);
  const [loadingCommands, setLoadingCommands] = useState(false);
  const [commandsError, setCommandsError] = useState<string | null>(null);
  const [commandStatusFilter, setCommandStatusFilter] = useState<string>('all');
  const [commandTypeFilter, setCommandTypeFilter] = useState<string>('all');
  const [commandPage, setCommandPage] = useState<number>(1);

  const [firmwares, setFirmwares] = useState<FirmwareRelease[]>([]);
  const [loadingFirmwares, setLoadingFirmwares] = useState(false);
  const [firmwaresError, setFirmwaresError] = useState<string | null>(null);

  /* ---- Modals & UI Overlays ---- */
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [showUploadFirmwareModal, setShowUploadFirmwareModal] = useState(false);
  const [showRbacPanel, setShowRbacPanel] = useState(false);
  const [enrollingSubmitting, setEnrollingSubmitting] = useState(false);
  const [deletingDeviceId, setDeletingDeviceId] = useState<number | null>(null);
  const [trackedCommand, setTrackedCommand] = useState<TrackedCommandState | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const terminalNotifiedRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim().toLowerCase()), 180);
    return () => clearTimeout(t);
  }, [searchInput]);

  /* ---- Data Loaders ---- */
  const loadDevices = useCallback(async (quiet = false) => {
    if (!permissions.canView) return;
    if (!quiet) setLoadingDevices(true);
    setFleetError(null);
    try {
      const res: any = await apiClient.getBiometricDevices();
      if (!isMountedRef.current) return;
      const list = Array.isArray(res) ? res : res?.data || [];
      setDevices(list);
    } catch (err: any) {
      if (!isMountedRef.current) return;
      const msg = extractApiError(err, 'Unable to load biometric devices.').message;
      setFleetError(msg);
      if (!quiet) showError('Load Failed', msg);
    } finally {
      if (isMountedRef.current && !quiet) setLoadingDevices(false);
    }
  }, [permissions.canView, showError]);

  const loadDeviceDetails = useCallback(async (deviceId: number, quiet = false) => {
    try {
      const res: any = await apiClient.getBiometricDeviceDetails(deviceId);
      if (!isMountedRef.current) return;
      if (res?.device) {
        setActiveDevice((prev) => (prev && prev.id === deviceId ? res.device : prev));
      }
      setBackgroundSyncWarning(null);
    } catch (err: any) {
      if (!isMountedRef.current) return;
      const msg = extractApiError(err, 'Failed to refresh device telemetry.').message;
      if (quiet) {
        setBackgroundSyncWarning(msg);
      } else {
        showError('Refresh Failed', msg);
      }
    }
  }, [showError]);

  const loadEnrollments = useCallback(async (deviceId: number) => {
    if (!permissions.canFingerprint) return;
    setLoadingEnrollments(true);
    setEnrollmentsError(null);
    try {
      const res: any = await apiClient.getDeviceEnrollments(deviceId);
      if (!isMountedRef.current) return;
      setEnrollments(res?.enrollments || []);
    } catch (err: any) {
      if (!isMountedRef.current) return;
      setEnrollmentsError(extractApiError(err, 'Failed to load enrolled fingerprints.').message);
    } finally {
      if (isMountedRef.current) setLoadingEnrollments(false);
    }
  }, [permissions.canFingerprint]);

  const loadCommands = useCallback(
    async (deviceId: number, status = commandStatusFilter, type = commandTypeFilter, page = commandPage) => {
      if (!permissions.canAudit) return;
      setLoadingCommands(true);
      setCommandsError(null);
      try {
        const res: any = await apiClient.getDeviceCommands(deviceId, {
          status,
          command_type: type,
          page,
          per_page: 20,
        });
        if (!isMountedRef.current) return;
        const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
        setCommands(list);
        if (typeof res?.current_page === 'number') {
          setCommandsMeta({
            current_page: res.current_page,
            last_page: res.last_page || 1,
            per_page: res.per_page || 20,
            total: res.total ?? list.length,
          });
        } else {
          setCommandsMeta(null);
        }
      } catch (err: any) {
        if (!isMountedRef.current) return;
        setCommandsError(extractApiError(err, 'Failed to load command ledger.').message);
      } finally {
        if (isMountedRef.current) setLoadingCommands(false);
      }
    },
    [permissions.canAudit, commandStatusFilter, commandTypeFilter, commandPage]
  );

  const loadFirmwares = useCallback(async () => {
    if (!permissions.canFirmware) return;
    setLoadingFirmwares(true);
    setFirmwaresError(null);
    try {
      const res: any = await apiClient.getBiometricFirmwares();
      if (!isMountedRef.current) return;
      setFirmwares(Array.isArray(res) ? res : []);
    } catch (err: any) {
      if (!isMountedRef.current) return;
      setFirmwaresError(extractApiError(err, 'Failed to load firmware releases.').message);
    } finally {
      if (isMountedRef.current) setLoadingFirmwares(false);
    }
  }, [permissions.canFirmware]);

  const loadLookups = useCallback(async () => {
    try {
      const tasks: Array<Promise<any>> = [
        apiClient.getCompanies(1, true).catch(() => null),
        apiClient.getBranches(1, true).catch(() => null),
        permissions.canEnroll || permissions.canManage
          ? apiClient.getEmployees().catch(() => null)
          : Promise.resolve(null),
      ];
      const [compRes, branchRes, empRes] = await Promise.all(tasks);
      if (!isMountedRef.current) return;

      if (compRes) {
        setCompanies(Array.isArray(compRes?.data) ? compRes.data : Array.isArray(compRes) ? compRes : []);
      }
      if (branchRes) {
        setBranches(Array.isArray(branchRes?.data) ? branchRes.data : Array.isArray(branchRes) ? branchRes : []);
      }
      if (empRes) {
        setEmployees(Array.isArray(empRes?.data) ? empRes.data : Array.isArray(empRes) ? empRes : []);
      }
    } catch {
      // Auxiliary lookups fail silently; critical UI handles empty lists gracefully
    }
  }, [permissions.canEnroll, permissions.canManage]);

  useEffect(() => {
    if (!permissions.canView) return;
    loadDevices();
    loadLookups();
    if (permissions.canFirmware) loadFirmwares();
  }, [permissions.canView, permissions.canFirmware, loadDevices, loadLookups, loadFirmwares]);

  /* ---- Tab Data Sync ---- */
  useEffect(() => {
    if (!activeDevice) return;
    if (activeTab === 'fingerprints') {
      if (permissions.canFingerprint) loadEnrollments(activeDevice.id);
      else setActiveTab('telemetry');
    } else if (activeTab === 'commands') {
      if (permissions.canAudit) loadCommands(activeDevice.id, commandStatusFilter, commandTypeFilter, commandPage);
      else setActiveTab('telemetry');
    } else if (activeTab === 'ota') {
      if (permissions.canFirmware) loadFirmwares();
      else setActiveTab('telemetry');
    } else if (activeTab === 'wifi' && !permissions.canWifi) {
      setActiveTab('telemetry');
    }
  }, [
    activeDevice?.id,
    activeTab,
    permissions.canFingerprint,
    permissions.canAudit,
    permissions.canFirmware,
    permissions.canWifi,
    commandStatusFilter,
    commandTypeFilter,
    commandPage,
    loadEnrollments,
    loadCommands,
    loadFirmwares,
  ]);

  /* ---- Visibility-Aware Live Telemetry Polling ---- */
  useEffect(() => {
    if (!activeDevice) return;
    const deviceId = activeDevice.id;

    const refresh = () => {
      if (document.visibilityState === 'visible') {
        loadDeviceDetails(deviceId, true);
      }
    };

    const interval = setInterval(refresh, 15000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadDeviceDetails(deviceId, true);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [activeDevice?.id, loadDeviceDetails]);

  /* ---- Real-Time Command Polling ---- */
  useEffect(() => {
    if (!trackedCommand || !isCommandActive(trackedCommand.status)) return;
    let cancelled = false;
    const { deviceId, uuid, employeeName = '' } = trackedCommand;

    const pollOnce = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const res: any = await apiClient.getDeviceCommandStatus(deviceId, uuid);
        if (cancelled || !isMountedRef.current) return;
        const cmd = res?.command || res;
        if (!cmd?.status) return;

        const nextStatus: DeviceCommand['status'] = cmd.status;
        setTrackedCommand((prev) =>
          prev && prev.uuid === uuid
            ? {
                ...prev,
                status: nextStatus,
                deviceAckAt: cmd.device_ack_at ?? prev.deviceAckAt,
                executionResult: cmd.execution_result ?? prev.executionResult,
                errorDetails: cmd.error_details ?? null,
                slotId: cmd.execution_result?.slot_id ?? prev.slotId,
                lastPolledAt: new Date().toLocaleTimeString(),
                pollError: null,
              }
            : prev
        );

        if (!isCommandActive(nextStatus) && terminalNotifiedRef.current !== uuid) {
          terminalNotifiedRef.current = uuid;
          if (nextStatus === 'completed') {
            const slotText = cmd.execution_result?.slot_id ? ` in slot #${cmd.execution_result.slot_id}` : '';
            showSuccess(
              cmd.command_type === 'enroll_fingerprint' ? 'Fingerprint Enrolled on Sensor' : 'Command Completed',
              employeeName ? `${employeeName}${slotText} confirmed by sensor.` : 'Hardware confirmed execution.'
            );
          } else {
            showError(
              cmd.command_type === 'enroll_fingerprint' ? 'Enrollment Failed on Sensor' : `Command ${nextStatus}`,
              cmd.error_details || `Device returned status "${nextStatus}".`
            );
          }
          if (permissions.canFingerprint) loadEnrollments(deviceId);
          loadDeviceDetails(deviceId, true);
          loadDevices(true);
          if (permissions.canAudit && activeTab === 'commands') {
            loadCommands(deviceId, commandStatusFilter, commandTypeFilter, commandPage);
          }
        }
      } catch (err: any) {
        if (cancelled || !isMountedRef.current) return;
        setTrackedCommand((prev) =>
          prev && prev.uuid === uuid
            ? {
                ...prev,
                pollError: extractApiError(err, 'Status poll interrupted').message,
                lastPolledAt: new Date().toLocaleTimeString(),
              }
            : prev
        );
      }
    };

    const initialTimer = setTimeout(pollOnce, 450);
    const interval = setInterval(pollOnce, 1500);
    return () => {
      cancelled = true;
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [
    trackedCommand?.deviceId,
    trackedCommand?.uuid,
    trackedCommand?.status,
    trackedCommand?.employeeName,
    permissions.canFingerprint,
    permissions.canAudit,
    activeTab,
    commandStatusFilter,
    commandTypeFilter,
    commandPage,
    loadEnrollments,
    loadDeviceDetails,
    loadDevices,
    loadCommands,
    showSuccess,
    showError,
  ]);

  /* ---- Helper to Begin Command Tracking ---- */
  const trackCommandResponse = useCallback(
    (
      device: BiometricDevice,
      commandType: string,
      res: any,
      extra?: Partial<TrackedCommandState>
    ) => {
      const uuid: string | undefined = res?.command_uuid || res?.command_id;
      if (!uuid) return;
      terminalNotifiedRef.current = null;
      setTrackedCommand({
        deviceId: device.id,
        deviceName: device.name,
        uuid,
        commandType,
        status: res?.status || 'pending',
        createdAt: new Date().toISOString(),
        lastPolledAt: new Date().toLocaleTimeString(),
        ...extra,
      });
    },
    []
  );

  /* ---- Filtered Lists ---- */
  const filterBranches = useMemo(() => {
    if (selectedCompany === 'all') return branches;
    return branches.filter((b) => String(b.company_id) === selectedCompany);
  }, [branches, selectedCompany]);

  const filteredDevices = useMemo(() => {
    return devices.filter((d) => {
      if (debouncedSearch) {
        const match =
          d.name.toLowerCase().includes(debouncedSearch) ||
          d.device_uid.toLowerCase().includes(debouncedSearch) ||
          (d.ip_address && d.ip_address.toLowerCase().includes(debouncedSearch));
        if (!match) return false;
      }
      if (selectedStatus === 'online' && !d.is_online) return false;
      if (selectedStatus === 'offline' && d.is_online) return false;
      if (selectedCompany !== 'all' && String(d.company_id) !== selectedCompany) return false;
      if (selectedBranch !== 'all' && String(d.branch_id ?? '') !== selectedBranch) return false;
      return true;
    });
  }, [devices, debouncedSearch, selectedStatus, selectedCompany, selectedBranch]);

  const eligibleEmployees = useMemo(() => {
    if (!activeDevice) return employees;
    return employees.filter((emp) => {
      if (emp.company_id && Number(emp.company_id) !== Number(activeDevice.company_id)) return false;
      if (activeDevice.branch_id && emp.branch_id && Number(emp.branch_id) !== Number(activeDevice.branch_id)) {
        return false;
      }
      return true;
    });
  }, [employees, activeDevice]);

  /* ---- Command Dispatchers ---- */
  const handleStartEnrollment = useCallback(
    async (employeeId: number, fingerLabel: string, slotIdRaw?: string): Promise<string | null> => {
      if (!activeDevice || !permissions.canEnroll) return 'Insufficient permission.';
      setEnrollingSubmitting(true);
      try {
        const payload: { employee_id: number; finger_label: string; slot_id?: number } = {
          employee_id: employeeId,
          finger_label: fingerLabel,
        };
        if (slotIdRaw) payload.slot_id = Number(slotIdRaw);

        const res: any = await apiClient.enrollDeviceFingerprint(activeDevice.id, payload);
        const emp = eligibleEmployees.find((e) => Number(e.id) === Number(employeeId));
        const empName = emp
          ? `${emp.first_name || ''} ${emp.last_name || ''}`.trim() || `Employee #${employeeId}`
          : `Employee #${employeeId}`;

        trackCommandResponse(activeDevice, 'enroll_fingerprint', res, {
          employeeId,
          employeeName: empName,
          fingerLabel,
          slotId: res?.slot_id ? Number(res.slot_id) : slotIdRaw ? Number(slotIdRaw) : undefined,
        });

        setShowEnrollModal(true);
        showSuccess('Enrollment Queued', res?.message || 'Waiting for ESP32 sensor pickup.');
        loadDeviceDetails(activeDevice.id, true);
        return null;
      } catch (err: any) {
        const msg = extractApiError(err, 'Failed to queue fingerprint enrollment.').message;
        showError('Enrollment Failed', msg);
        return msg;
      } finally {
        setEnrollingSubmitting(false);
      }
    },
    [activeDevice, permissions.canEnroll, eligibleEmployees, trackCommandResponse, showSuccess, showError, loadDeviceDetails]
  );

  const handleReplaceEnrollment = useCallback(
    async (enrollment: FingerprintEnrollment) => {
      if (!activeDevice || !permissions.canEnroll) return;
      try {
        const res: any = await apiClient.replaceDeviceEnrollment(activeDevice.id, enrollment.id);
        trackCommandResponse(activeDevice, 'enroll_fingerprint', res, {
          employeeId: enrollment.employee_id,
          employeeName: enrollment.employee_name,
          fingerLabel: enrollment.finger_label,
          slotId: enrollment.finger_slot_id,
        });
        setShowEnrollModal(true);
        showSuccess('Re-Enrollment Queued', res?.message || `Prompting sensor slot #${enrollment.finger_slot_id}.`);
      } catch (err: any) {
        showError('Re-Enrollment Failed', extractApiError(err, 'Could not dispatch re-enrollment.').message);
      }
    },
    [activeDevice, permissions.canEnroll, trackCommandResponse, showSuccess, showError]
  );

  const runConfirmAction = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.action();
      setConfirmState(null);
    } finally {
      if (isMountedRef.current) setConfirmBusy(false);
    }
  };

  const requestDeleteDevice = (device: BiometricDevice) => {
    if (!permissions.canDeleteDevice) return;
    setConfirmState({
      title: `Delete "${device.name}"?`,
      description:
        `Hardware UID: ${device.device_uid}\n\nDeleting this terminal revokes its device authentication token, deletes all ERP fingerprint mappings for this unit, and clears its pending command queue.`,
      confirmLabel: 'Delete Device',
      tone: 'danger',
      action: async () => {
        setDeletingDeviceId(device.id);
        try {
          const res: any = await apiClient.deleteDevice(device.id);
          showSuccess('Device Deleted', res?.message || `"${device.name}" removed.`);
          if (activeDevice?.id === device.id) setActiveDevice(null);
          if (trackedCommand?.deviceId === device.id) {
            setTrackedCommand(null);
            setShowEnrollModal(false);
          }
          setDevices((prev) => prev.filter((d) => d.id !== device.id));
          loadDevices(true);
        } catch (err: any) {
          showError('Delete Failed', extractApiError(err, 'Could not delete device.').message);
        } finally {
          if (isMountedRef.current) setDeletingDeviceId(null);
        }
      },
    });
  };

  if (!permissions.canView) {
    return <PermissionDeniedPage />;
  }

  return (
    <div className="min-h-full bg-[#f8fafc] p-4 sm:p-6 lg:p-8 max-w-[1700px] mx-auto text-slate-800 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-cyan-400 shadow-sm shrink-0">
            <FiServer className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Biometric Device Management
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              ESP32-S3 hardware fleet, live fingerprint enrollment, remote diagnostics & OTA firmware
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRbacPanel((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold shadow-xs transition ${
              showRbacPanel
                ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <FiShield className="h-3.5 w-3.5 text-indigo-600" />
            Access & Auth
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeDevice) {
                loadDeviceDetails(activeDevice.id);
                if (activeTab === 'fingerprints') loadEnrollments(activeDevice.id);
                if (activeTab === 'commands') loadCommands(activeDevice.id);
              } else {
                loadDevices();
              }
            }}
            disabled={loadingDevices}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition"
          >
            <FiRefreshCw className={`h-3.5 w-3.5 ${loadingDevices ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {permissions.canManage && (
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-cyan-700 transition"
            >
              <FiPlus className="h-4 w-4" />
              Register Device
            </button>
          )}
        </div>
      </div>

      {/* RBAC & Device Auth Matrix Drawer */}
      {showRbacPanel && (
        <div className="rounded-2xl border border-indigo-200/80 bg-white p-4 shadow-xs text-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-900 flex items-center gap-1.5">
                <FiShield className="h-4 w-4 text-indigo-600" />
                Biometric RBAC & Device Authentication Matrix
              </h3>
              <p className="text-slate-500 mt-0.5">
                Signed in as <strong>{authUser?.name || 'User'}</strong> · Role:{' '}
                <span className="font-semibold text-indigo-700">
                  {permissions.isSuperAdmin
                    ? 'Super Admin (Full Access)'
                    : authUser?.role_names?.length
                      ? authUser.role_names.join(', ')
                      : authUser?.roles?.map((r) => r.name).join(', ') || 'Scoped User'}
                </span>
              </p>
            </div>
            {permissions.canManageRoles && (
              <Link
                to="/user-role-management"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100 transition self-start sm:self-auto"
              >
                <FiSettings className="h-3.5 w-3.5" />
                Manage Roles & Permissions
              </Link>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { label: 'View Devices', perm: 'biometric.devices.view', granted: permissions.canView },
              { label: 'Register & Restart', perm: 'biometric.devices.manage', granted: permissions.canManage },
              { label: 'Delete Devices', perm: 'biometric.devices.delete', granted: permissions.canDeleteDevice },
              { label: 'View Prints', perm: 'biometric.fingerprints.view', granted: permissions.canFingerprint },
              { label: 'Enroll Prints', perm: 'biometric.fingerprints.enroll', granted: permissions.canEnroll },
              { label: 'Delete Prints', perm: 'biometric.fingerprints.delete', granted: permissions.canDeleteFp },
              { label: 'Wi-Fi Config', perm: 'biometric.devices.network.manage', granted: permissions.canWifi },
              { label: 'OTA Firmware', perm: 'biometric.devices.firmware.update', granted: permissions.canFirmware },
              { label: 'Command Audit', perm: 'biometric.devices.audit.view', granted: permissions.canAudit },
            ].map((item) => (
              <span
                key={item.perm}
                title={item.perm}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold border ${
                  item.granted
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-50 text-slate-400 border-slate-200'
                }`}
              >
                {item.granted ? <FiCheck className="h-3 w-3" /> : <FiLock className="h-3 w-3" />}
                {item.label}
              </span>
            ))}
          </div>

          <p className="text-[11px] text-slate-500">
            Terminals authenticate via one-time <code className="font-mono text-slate-700">PROVISIONING_KEY</code> pairing
            exchanged for a SHA-256 hashed per-device Bearer token scoped to Company & Branch.
          </p>
        </div>
      )}

      {/* Workspace 1: Fleet Inventory OR Workspace 2: Active Device */}
      {!activeDevice ? (
        <DeviceFleetView
          devices={devices}
          filteredDevices={filteredDevices}
          loading={loadingDevices}
          loadError={fleetError}
          search={searchInput}
          selectedCompany={selectedCompany}
          selectedBranch={selectedBranch}
          selectedStatus={selectedStatus}
          companies={companies}
          filterBranches={filterBranches}
          canManage={permissions.canManage}
          canDeleteDevice={permissions.canDeleteDevice}
          deletingDeviceId={deletingDeviceId}
          onSearchChange={setSearchInput}
          onCompanyChange={(val) => {
            setSelectedCompany(val);
            setSelectedBranch('all');
          }}
          onBranchChange={setSelectedBranch}
          onStatusChange={setSelectedStatus}
          onResetFilters={() => {
            setSearchInput('');
            setSelectedCompany('all');
            setSelectedBranch('all');
            setSelectedStatus('all');
          }}
          onRetryLoad={() => loadDevices()}
          onOpenRegister={() => setShowAddModal(true)}
          onOpenDevice={(device) => {
            setActiveDevice(device);
            setActiveTab('telemetry');
            setBackgroundSyncWarning(null);
            setCommandPage(1);
          }}
          onRequestDelete={requestDeleteDevice}
        />
      ) : (
        <DeviceWorkspaceView
          device={activeDevice}
          permissions={permissions}
          activeTab={activeTab}
          enrollments={enrollments}
          loadingEnrollments={loadingEnrollments}
          enrollmentsError={enrollmentsError}
          commands={commands}
          commandsMeta={commandsMeta}
          loadingCommands={loadingCommands}
          commandsError={commandsError}
          commandStatusFilter={commandStatusFilter}
          commandTypeFilter={commandTypeFilter}
          firmwares={firmwares}
          loadingFirmwares={loadingFirmwares}
          firmwaresError={firmwaresError}
          trackedCommand={trackedCommand}
          deletingDevice={deletingDeviceId === activeDevice.id}
          backgroundSyncWarning={backgroundSyncWarning}
          onBack={() => {
            setActiveDevice(null);
            loadDevices(true);
          }}
          onTabChange={(tab) => {
            setActiveTab(tab);
            if (tab === 'commands') setCommandPage(1);
          }}
          onRequestResetToken={() => {
            const dev = activeDevice;
            setConfirmState({
              title: `Allow Re-Pair for "${dev.name}"?`,
              description:
                'This clears the stored Bearer token hash so the flashed ESP32-S3 can re-register cleanly on its next boot.',
              confirmLabel: 'Unpair Token',
              tone: 'warning',
              action: async () => {
                try {
                  const res: any = await apiClient.resetDeviceToken(dev.id);
                  showSuccess('Device Unpaired', res?.message || 'Hardware can now re-pair.');
                  loadDeviceDetails(dev.id);
                  loadDevices(true);
                } catch (err: any) {
                  showError('Unpair Failed', extractApiError(err, 'Failed to reset device token.').message);
                }
              },
            });
          }}
          onRequestRestart={() => {
            const dev = activeDevice;
            setConfirmState({
              title: `Restart "${dev.name}"?`,
              description: 'Sends a remote reboot command picked up on the device next poll.',
              confirmLabel: 'Send Restart',
              tone: 'warning',
              action: async () => {
                try {
                  const res: any = await apiClient.restartDevice(dev.id);
                  trackCommandResponse(dev, 'restart', res);
                  showSuccess('Restart Dispatched', res?.message || 'Restart queued.');
                  loadDeviceDetails(dev.id, true);
                } catch (err: any) {
                  showError('Restart Failed', extractApiError(err, 'Could not queue restart.').message);
                }
              },
            });
          }}
          onRequestDeleteDevice={() => requestDeleteDevice(activeDevice)}
          onOpenEnrollModal={() => {
            if (
              trackedCommand &&
              (!isCommandActive(trackedCommand.status) || trackedCommand.commandType !== 'enroll_fingerprint')
            ) {
              setTrackedCommand(null);
            }
            setShowEnrollModal(true);
          }}
          onRequestDeleteEnrollment={(enr) => {
            const dev = activeDevice;
            setConfirmState({
              title: `Delete Fingerprint Slot #${enr.finger_slot_id}?`,
              description: `Employee: ${enr.employee_name} (${enr.finger_label})\n\nThis removes the template from the physical R307S sensor and ERP record.`,
              confirmLabel: 'Delete Fingerprint',
              tone: 'danger',
              action: async () => {
                try {
                  const res: any = await apiClient.deleteDeviceEnrollment(dev.id, enr.id);
                  trackCommandResponse(dev, 'delete_fingerprint', res, {
                    slotId: enr.finger_slot_id,
                    employeeName: enr.employee_name,
                  });
                  showSuccess('Deletion Queued', res?.message || 'Slot deletion dispatched.');
                  loadEnrollments(dev.id);
                } catch (err: any) {
                  showError('Delete Failed', extractApiError(err, 'Could not delete fingerprint.').message);
                }
              },
            });
          }}
          onReplaceEnrollment={handleReplaceEnrollment}
          onRequestClearAll={() => {
            const dev = activeDevice;
            setConfirmState({
              title: `Wipe All Sensor Fingerprints on "${dev.name}"?`,
              description:
                'DANGER: This commands the physical R307S sensor to erase EVERY stored template (`emptyDatabase()`) and clears all ERP fingerprint assignments for this terminal. This cannot be undone.',
              confirmLabel: 'Wipe All Fingerprints',
              tone: 'danger',
              action: async () => {
                try {
                  const res: any = await apiClient.clearDeviceFingerprints(dev.id);
                  trackCommandResponse(dev, 'clear_all_fingerprints', res);
                  showSuccess('Wipe Dispatched', res?.message || 'Clear command queued.');
                  loadEnrollments(dev.id);
                  loadDeviceDetails(dev.id, true);
                } catch (err: any) {
                  showError('Wipe Failed', extractApiError(err, 'Could not wipe sensor.').message);
                }
              },
            });
          }}
          onReloadEnrollments={() => loadEnrollments(activeDevice.id)}
          onCommitWifi={async (ssid, password) => {
            const res: any = await apiClient.configureDeviceWifi(activeDevice.id, { ssid, password });
            trackCommandResponse(activeDevice, 'configure_wifi', res);
            showSuccess('Wi-Fi Command Queued', res?.message || 'Hardware rollback protection enabled.');
            loadDeviceDetails(activeDevice.id, true);
          }}
          onOpenUploadFirmware={() => setShowUploadFirmwareModal(true)}
          onRequestDeployOta={(fw) => {
            const dev = activeDevice;
            setConfirmState({
              title: `Deploy OTA Firmware v${fw.version}?`,
              description: `Target: ${dev.name}\nSHA-256: ${fw.sha256_hash.slice(0, 20)}...\n\nThe ESP32-S3 will download, verify checksum, flash the partition, and reboot automatically.`,
              confirmLabel: 'Deploy OTA Update',
              tone: 'info',
              action: async () => {
                try {
                  const res: any = await apiClient.triggerDeviceOta(dev.id, fw.id);
                  trackCommandResponse(dev, 'ota_update', res);
                  showSuccess('OTA Dispatched', res?.message || 'Device notified to download firmware.');
                  loadDeviceDetails(dev.id, true);
                } catch (err: any) {
                  showError('OTA Failed', extractApiError(err, 'Could not dispatch OTA command.').message);
                }
              },
            });
          }}
          onReloadFirmwares={loadFirmwares}
          onCommandFilterChange={(status, type, page) => {
            setCommandStatusFilter(status);
            setCommandTypeFilter(type);
            setCommandPage(page);
          }}
          onOpenLiveTrackerModal={() => setShowEnrollModal(true)}
          onDismissTrackedCommand={() => setTrackedCommand(null)}
        />
      )}

      {/* Modals */}
      <RegisterDeviceModal
        open={showAddModal}
        companies={companies}
        branches={branches}
        defaultCompanyId={authUser?.company_id ? String(authUser.company_id) : ''}
        defaultBranchId={authUser?.branch_id ? String(authUser.branch_id) : ''}
        onClose={() => setShowAddModal(false)}
        onSuccess={(title, body) => {
          showSuccess(title, body);
          loadDevices();
        }}
      />

      <EnrollmentModal
        open={showEnrollModal}
        device={activeDevice}
        eligibleEmployees={eligibleEmployees}
        trackedCommand={trackedCommand}
        enrollingSubmitting={enrollingSubmitting}
        onStartEnrollment={handleStartEnrollment}
        onResetTracker={() => setTrackedCommand(null)}
        onClose={() => setShowEnrollModal(false)}
      />

      <UploadFirmwareModal
        open={showUploadFirmwareModal}
        onClose={() => setShowUploadFirmwareModal(false)}
        onSuccess={() => {
          showSuccess('Firmware Uploaded', 'Registered with SHA-256 verification checksum.');
          loadFirmwares();
        }}
      />

      <ConfirmActionModal
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        tone={confirmState?.tone || 'danger'}
        busy={confirmBusy}
        onConfirm={runConfirmAction}
        onCancel={() => !confirmBusy && setConfirmState(null)}
      />
    </div>
  );
}
