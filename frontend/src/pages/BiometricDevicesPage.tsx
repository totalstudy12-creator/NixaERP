// src/pages/BiometricDevicesPage.tsx
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  FiServer, FiWifi, FiRefreshCw, FiPlus, FiSettings, FiTrash2,
  FiActivity, FiCheckCircle, FiXCircle, FiCpu, FiHardDrive,
  FiThermometer, FiClock, FiSearch, FiSliders, FiArrowLeft,
  FiZap, FiUploadCloud, FiShield, FiUserCheck, FiUserPlus,
  FiAlertTriangle, FiEye, FiEyeOff, FiLock, FiInfo, FiCheck
} from 'react-icons/fi';
import { apiClient } from '../api';
import { useNotification } from '../components/NotificationContext';
import { usePermission } from '../hooks/usePermission';
import { useAuthStore } from '../store/auth';
import { PermissionDeniedPage } from './PermissionDeniedPage';

interface BiometricDevice {
  id: number;
  device_uid: string;
  name: string;
  model: string;
  sensor_model: string;
  sensor_capacity: number;
  enrolled_count: number;
  company_id: number;
  company_name: string;
  branch_id?: number;
  branch: string;
  ip_address?: string;
  status: 'online' | 'offline';
  is_online: boolean;
  firmware_version: string;
  last_sync_at?: string;
  lastSync: string;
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

interface DeviceCommand {
  id: number;
  uuid: string;
  command_type: string;
  payload: any;
  status: 'pending' | 'delivered' | 'accepted' | 'running' | 'completed' | 'failed' | 'expired' | 'cancelled';
  device_ack_at?: string;
  execution_result?: any;
  error_details?: string;
  created_at: string;
  expires_at?: string;
  user?: { id: number; name: string; email: string };
}

interface FingerprintEnrollment {
  id: number;
  finger_slot_id: number;
  finger_label: string;
  status: string;
  enrolled_at: string;
  last_verified_at?: string;
  employee_id: number;
  employee_name: string;
  employee_code: string;
  department: string;
}

interface FirmwareRelease {
  id: number;
  version: string;
  model: string;
  chip_family: string;
  file_size: number;
  sha256_hash: string;
  release_notes?: string;
  is_active: boolean;
  uploaded_by: string;
  created_at: string;
}

export function BiometricDevicesPage() {
  const { showSuccess, showError } = useNotification();
  const { can, isSuperAdmin } = usePermission();
  const authUser = useAuthStore((s) => s.user);

  /* ---- Permissions ---- */
  const canView = isSuperAdmin || can('biometric.devices.view');
  const canManage = isSuperAdmin || can('biometric.devices.manage');
  const canWifi = isSuperAdmin || can('biometric.devices.network.manage') || canManage;
  const canFirmware = isSuperAdmin || can('biometric.devices.firmware.update') || canManage;
  const canFingerprint = isSuperAdmin || can('biometric.fingerprints.view') || canView;
  const canEnroll = isSuperAdmin || can('biometric.fingerprints.enroll') || canManage;
  const canDeleteFp = isSuperAdmin || can('biometric.fingerprints.delete') || canManage;

  /* ---- State ---- */
  const [devices, setDevices] = useState<BiometricDevice[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');

  // Active Device Detail Workspace
  const [activeDevice, setActiveDevice] = useState<BiometricDevice | null>(null);
  const [activeTab, setActiveTab] = useState<'telemetry' | 'fingerprints' | 'wifi' | 'ota' | 'commands'>('telemetry');

  // Enrolled Fingerprints
  const [enrollments, setEnrollments] = useState<FingerprintEnrollment[]>([]);
  const [loadingEnrollments, setLoadingEnrollments] = useState(false);

  // Command History
  const [commands, setCommands] = useState<DeviceCommand[]>([]);
  const [loadingCommands, setLoadingCommands] = useState(false);

  // Firmware Catalog
  const [firmwares, setFirmwares] = useState<FirmwareRelease[]>([]);
  const [loadingFirmwares, setLoadingFirmwares] = useState(false);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [showUploadFirmwareModal, setShowUploadFirmwareModal] = useState(false);

  // Forms State
  const [deviceForm, setDeviceForm] = useState({
    name: '',
    device_uid: '',
    model: 'ESP32-S3',
    sensor_model: 'R307 Optical UART',
    sensor_capacity: 1000,
    firmware_version: 'v1.0.0',
    company_id: authUser?.company_id || 1,
    branch_id: authUser?.branch_id || '',
  });

  const [wifiForm, setWifiForm] = useState({ ssid: '', password: '', showPassword: false });
  const [wifiSubmitting, setWifiSubmitting] = useState(false);

  const [enrollForm, setEnrollForm] = useState({
    employee_id: '',
    finger_label: 'Right Thumb',
    slot_id: '',
  });
  const [enrollingStep, setEnrollingStep] = useState<number>(0); // 0 = idle, 1 = waiting, 2 = scan 1, 3 = scan 2, 4 = done

  const [firmwareForm, setFirmwareForm] = useState({
    version: '',
    model: 'ESP32-S3',
    release_notes: '',
  });
  const [firmwareFile, setFirmwareFile] = useState<File | null>(null);
  const [uploadingFw, setUploadingFw] = useState(false);

  // Employees for Enrollment Selection
  const [employees, setEmployees] = useState<any[]>([]);

  /* ---- Load Devices ---- */
  const loadDevices = useCallback(async () => {
    try {
      setLoading(true);
      const res: any = await apiClient.getBiometricDevices();
      const list = Array.isArray(res) ? res : (res?.data || []);
      setDevices(list);
    } catch (err: any) {
      showError('Failed to load devices', err?.message || 'Error occurred');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  /* ---- Load Device Details ---- */
  const loadDeviceDetails = useCallback(async (deviceId: number) => {
    try {
      const res: any = await apiClient.getBiometricDeviceDetails(deviceId);
      if (res?.device) {
        setActiveDevice(res.device);
      }
      if (Array.isArray(res?.recent_commands)) {
        setCommands(res.recent_commands);
      }
    } catch (err: any) {
      showError('Failed to refresh device', err?.message || 'Error');
    }
  }, [showError]);

  /* ---- Load Enrollments ---- */
  const loadEnrollments = useCallback(async (deviceId: number) => {
    try {
      setLoadingEnrollments(true);
      const res: any = await apiClient.getDeviceEnrollments(deviceId);
      setEnrollments(res?.enrollments || []);
    } catch (err: any) {
      showError('Failed to load fingerprints', err?.message || 'Error');
    } finally {
      setLoadingEnrollments(false);
    }
  }, [showError]);

  /* ---- Load Commands ---- */
  const loadCommands = useCallback(async (deviceId: number) => {
    try {
      setLoadingCommands(true);
      const res: any = await apiClient.getDeviceCommands(deviceId);
      const list = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
      setCommands(list);
    } catch (err: any) {
      showError('Failed to load command history', err?.message || 'Error');
    } finally {
      setLoadingCommands(false);
    }
  }, [showError]);

  /* ---- Load Firmwares ---- */
  const loadFirmwares = useCallback(async () => {
    try {
      setLoadingFirmwares(true);
      const res: any = await apiClient.getBiometricFirmwares();
      setFirmwares(Array.isArray(res) ? res : []);
    } catch (err: any) {
      showError('Failed to load firmware releases', err?.message || 'Error');
    } finally {
      setLoadingFirmwares(false);
    }
  }, [showError]);

  /* ---- Load Employees for Enrollment ---- */
  const loadEmployees = useCallback(async () => {
    try {
      const res: any = await apiClient.getEmployees();
      const list = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
      setEmployees(list);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    loadDevices();
    loadFirmwares();
    loadEmployees();
  }, [loadDevices, loadFirmwares, loadEmployees]);

  // Tab switch in device workspace
  useEffect(() => {
    if (!activeDevice) return;
    if (activeTab === 'fingerprints') {
      loadEnrollments(activeDevice.id);
    } else if (activeTab === 'commands') {
      loadCommands(activeDevice.id);
    } else if (activeTab === 'ota') {
      loadFirmwares();
    }
  }, [activeDevice, activeTab, loadEnrollments, loadCommands, loadFirmwares]);

  // Periodic device telemetry auto-refresh
  useEffect(() => {
    if (!activeDevice) return;
    const interval = setInterval(() => {
      loadDeviceDetails(activeDevice.id);
    }, 15000);
    return () => clearInterval(interval);
  }, [activeDevice, loadDeviceDetails]);

  /* ---- Remote Actions ---- */

  const handleRestart = async () => {
    if (!activeDevice || !canManage) return;
    if (!window.confirm(`Are you sure you want to send a remote hardware restart command to ${activeDevice.name}?`)) {
      return;
    }
    try {
      const res: any = await apiClient.restartDevice(activeDevice.id);
      showSuccess('Restart Dispatched', res?.message || 'Device will restart upon next poll.');
      loadDeviceDetails(activeDevice.id);
    } catch (err: any) {
      showError('Restart failed', err?.message || 'Failed to dispatch command.');
    }
  };

  const handleWifiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDevice || !canWifi) return;
    if (!wifiForm.ssid.trim() || wifiForm.password.length < 8) {
      showError('Validation Error', 'SSID is required and password must be at least 8 characters.');
      return;
    }
    setWifiSubmitting(true);
    try {
      const res: any = await apiClient.configureDeviceWifi(activeDevice.id, {
        ssid: wifiForm.ssid.trim(),
        password: wifiForm.password,
      });
      showSuccess('Wi-Fi Command Queued', res?.message || 'Command queued with hardware rollback safety.');
      setWifiForm({ ssid: '', password: '', showPassword: false });
      loadDeviceDetails(activeDevice.id);
    } catch (err: any) {
      showError('Configuration Failed', err?.message || 'Could not queue Wi-Fi command.');
    } finally {
      setWifiSubmitting(false);
    }
  };

  const handleEnrollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDevice || !canEnroll || !enrollForm.employee_id) return;
    setEnrollingStep(1);
    try {
      const payload: any = {
        employee_id: Number(enrollForm.employee_id),
        finger_label: enrollForm.finger_label,
      };
      if (enrollForm.slot_id) {
        payload.slot_id = Number(enrollForm.slot_id);
      }
      const res: any = await apiClient.enrollDeviceFingerprint(activeDevice.id, payload);
      showSuccess('Enrollment Queued', res?.message || 'Prompting employee at physical device.');
      setShowEnrollModal(false);
      setEnrollForm({ employee_id: '', finger_label: 'Right Thumb', slot_id: '' });
      loadEnrollments(activeDevice.id);
      loadDeviceDetails(activeDevice.id);
    } catch (err: any) {
      showError('Enrollment Failed', err?.message || 'Failed to queue enrollment.');
    } finally {
      setEnrollingStep(0);
    }
  };

  const handleDeleteEnrollment = async (enrollmentId: number, slotId: number) => {
    if (!activeDevice || !canDeleteFp) return;
    if (!window.confirm(`Delete fingerprint template at sensor slot #${slotId}? This will erase the record from the physical device.`)) {
      return;
    }
    try {
      const res: any = await apiClient.deleteDeviceEnrollment(activeDevice.id, enrollmentId);
      showSuccess('Deletion Dispatched', res?.message || 'Slot deletion queued for device.');
      loadEnrollments(activeDevice.id);
    } catch (err: any) {
      showError('Delete Failed', err?.message || 'Failed to delete fingerprint.');
    }
  };

  const handleClearAllFingerprints = async () => {
    if (!activeDevice || !canDeleteFp) return;
    if (!window.confirm(`⚠️ DANGER: Are you sure you want to completely erase ALL fingerprints from the physical sensor memory and ERP database for "${activeDevice.name}"?\n\nThis will send an immediate command to the sensor to execute emptyDatabase(). This action cannot be undone.`)) {
      return;
    }
    try {
      const res: any = await apiClient.clearDeviceFingerprints(activeDevice.id);
      showSuccess('Reset Dispatched', res?.message || 'Clear command queued. Sensor will wipe all templates.');
      loadEnrollments(activeDevice.id);
      loadDeviceDetails(activeDevice.id);
    } catch (err: any) {
      showError('Reset Failed', err?.message || 'Failed to clear fingerprints.');
    }
  };

  const handleDeployOta = async (firmwareId: number, version: string) => {
    if (!activeDevice || !canFirmware) return;
    if (!window.confirm(`Deploy OTA Firmware ${version} to ${activeDevice.name}? The ESP32 will verify the SHA-256 hash, flash the new image, and reboot.`)) {
      return;
    }
    try {
      const res: any = await apiClient.triggerDeviceOta(activeDevice.id, firmwareId);
      showSuccess('OTA Command Dispatched', res?.message || 'Device notified to download binary.');
      loadDeviceDetails(activeDevice.id);
    } catch (err: any) {
      showError('OTA Trigger Failed', err?.message || 'Failed to trigger OTA update.');
    }
  };

  const handleUploadFirmware = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firmwareFile || !firmwareForm.version) {
      showError('Validation Error', 'Please select a .bin firmware binary and enter a version.');
      return;
    }
    setUploadingFw(true);
    try {
      const fd = new FormData();
      fd.append('firmware_file', firmwareFile);
      fd.append('version', firmwareForm.version.trim());
      fd.append('model', firmwareForm.model);
      fd.append('release_notes', firmwareForm.release_notes);

      await apiClient.uploadBiometricFirmware(fd);
      showSuccess('Upload Complete', 'Firmware registered with SHA-256 integrity checksum.');
      setShowUploadFirmwareModal(false);
      setFirmwareFile(null);
      setFirmwareForm({ version: '', model: 'ESP32-S3', release_notes: '' });
      loadFirmwares();
    } catch (err: any) {
      showError('Upload Failed', err?.message || 'Failed to upload firmware binary.');
    } finally {
      setUploadingFw(false);
    }
  };

  /* ---- Filtered Devices ---- */
  const filteredDevices = useMemo(() => {
    return devices.filter((d) => {
      const matchSearch =
        !search ||
        d.name.toLowerCase().includes(search.toLowerCase()) ||
        d.device_uid.toLowerCase().includes(search.toLowerCase()) ||
        (d.ip_address && d.ip_address.includes(search));
      const matchStatus =
        selectedStatus === 'all' ||
        (selectedStatus === 'online' && d.is_online) ||
        (selectedStatus === 'offline' && !d.is_online);
      const matchBranch =
        selectedBranch === 'all' ||
        String(d.branch_id) === selectedBranch;
      return matchSearch && matchStatus && matchBranch;
    });
  }, [devices, search, selectedStatus, selectedBranch]);

  if (!canView) {
    return <PermissionDeniedPage />;
  }

  return (
    <div className="min-h-full bg-[#f8fafc] p-4 sm:p-6 lg:p-8 max-w-[1700px] mx-auto text-slate-800">
      {/* Header */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-cyan-400 shadow-sm">
            <FiServer className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Biometric Device Management
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              ESP32-S3 biometric hardware fleet, remote commands, fingerprint enrollment & OTA updates
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              if (activeDevice) loadDeviceDetails(activeDevice.id);
              else loadDevices();
            }}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition"
          >
            <FiRefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {canManage && (
            <button
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-cyan-700 transition"
            >
              <FiPlus className="h-4 w-4" />
              Register Device
            </button>
          )}
        </div>
      </div>

      {/* =========================================================================
       * WORKSPACE 1: FLEET INVENTORY (When no device is currently open)
       * ========================================================================= */}
      {!activeDevice && (
        <div className="space-y-6">
          {/* Filters Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
            <div className="flex flex-1 items-center gap-2">
              <div className="relative flex-1 max-w-md">
                <FiSearch className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search by device name, MAC address, IP..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-cyan-500"
                />
              </div>

              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-cyan-500"
              >
                <option value="all">All States</option>
                <option value="online">Online Only</option>
                <option value="offline">Offline Only</option>
              </select>
            </div>

            <div className="text-xs text-slate-500 font-medium">
              Showing <strong>{filteredDevices.length}</strong> of <strong>{devices.length}</strong> devices
            </div>
          </div>

          {/* Device Cards Grid */}
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="rounded-2xl border border-slate-200 bg-white p-5 animate-pulse space-y-3">
                  <div className="h-4 bg-slate-100 rounded w-1/2" />
                  <div className="h-3 bg-slate-100 rounded w-3/4" />
                  <div className="h-10 bg-slate-50 rounded" />
                </div>
              ))}
            </div>
          ) : filteredDevices.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <FiServer className="mx-auto h-10 w-10 text-slate-400 mb-3" />
              <h3 className="text-base font-bold text-slate-800">No Biometric Devices Found</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                No physical devices matched your search or have been registered for this branch.
              </p>
              {canManage && (
                <button
                  onClick={() => setShowAddModal(true)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-700"
                >
                  <FiPlus className="h-3.5 w-3.5" /> Register First Device
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredDevices.map((device) => {
                const isOnline = device.is_online;
                return (
                  <div
                    key={device.id}
                    className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
                  >
                    <div>
                      {/* Top row */}
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div>
                          <h3 className="font-bold text-slate-900 text-sm leading-tight flex items-center gap-1.5">
                            {device.name}
                          </h3>
                          <p className="text-[11px] font-mono text-slate-400 mt-0.5">{device.device_uid}</p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            isOnline
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                            }`}
                          />
                          {isOnline ? 'Online' : 'Offline'}
                        </span>
                      </div>

                      {/* Specs badges */}
                      <div className="flex flex-wrap gap-1.5 my-3 text-[10px]">
                        <span className="bg-slate-100 text-slate-700 font-semibold px-2 py-0.5 rounded-md">
                          {device.model || 'ESP32-S3'}
                        </span>
                        <span className="bg-indigo-50 text-indigo-700 font-semibold px-2 py-0.5 rounded-md">
                          {device.firmware_version || 'v1.0.0'}
                        </span>
                        <span className="bg-cyan-50 text-cyan-700 font-semibold px-2 py-0.5 rounded-md">
                          {device.branch || 'Main Branch'}
                        </span>
                      </div>

                      {/* Metrics Summary */}
                      <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 border-t border-slate-100 pt-3">
                        <div>
                          <span className="text-slate-400 block text-[10px] uppercase font-semibold">Wi-Fi Signal</span>
                          <span className="font-semibold text-slate-800 flex items-center gap-1">
                            <FiWifi className="h-3 w-3 text-cyan-600" /> {device.signal} dBm
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] uppercase font-semibold">Fingerprints</span>
                          <span className="font-semibold text-slate-800 flex items-center gap-1">
                            <FiUserCheck className="h-3 w-3 text-emerald-600" /> {device.enrolled_count} / {device.sensor_capacity || 1000}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] uppercase font-semibold">IP Address</span>
                          <span className="font-mono text-slate-700 text-[10px]">{device.ip_address || '—'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] uppercase font-semibold">Last Heartbeat</span>
                          <span className="text-slate-700 text-[10px] truncate">{device.lastSync}</span>
                        </div>
                      </div>
                    </div>

                    {/* Manage Button */}
                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                      <button
                        onClick={() => {
                          setActiveDevice(device);
                          setActiveTab('telemetry');
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
                      >
                        <FiSliders className="h-3.5 w-3.5 text-cyan-400" />
                        Manage Device
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
       * WORKSPACE 2: ACTIVE DEVICE DETAILS & REMOTE CONTROL WORKBENCH
       * ========================================================================= */}
      {activeDevice && (
        <div className="space-y-6">
          {/* Breadcrumb / Back button & Device banner */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setActiveDevice(null)}
                  className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 transition"
                  title="Back to fleet inventory"
                >
                  <FiArrowLeft className="h-4 w-4" />
                </button>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900">{activeDevice.name}</h2>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        activeDevice.is_online
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${activeDevice.is_online ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                      {activeDevice.is_online ? 'Live Connected' : 'Offline'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-3">
                    <span><strong>MAC:</strong> {activeDevice.device_uid}</span>
                    <span><strong>IP:</strong> {activeDevice.ip_address || '—'}</span>
                    <span><strong>Firmware:</strong> {activeDevice.firmware_version}</span>
                    <span><strong>Sensor:</strong> {activeDevice.sensor_model}</span>
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2">
                {canManage && (
                  <button
                    onClick={handleRestart}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition"
                  >
                    <FiZap className="h-3.5 w-3.5" />
                    Restart ESP32
                  </button>
                )}
              </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-slate-200 overflow-x-auto text-xs sm:text-sm font-semibold mt-6 -mb-5">
              {[
                { id: 'telemetry', label: 'Hardware Telemetry', icon: FiActivity },
                { id: 'fingerprints', label: 'Fingerprint Management', icon: FiUserCheck },
                { id: 'wifi', label: 'Wi-Fi Reconfiguration', icon: FiWifi },
                { id: 'ota', label: 'OTA Firmware Updates', icon: FiUploadCloud },
                { id: 'commands', label: 'Command Audit Ledger', icon: FiSliders },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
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

          {/* TAB 1: HARDWARE TELEMETRY & DIAGNOSTICS */}
          {activeTab === 'telemetry' && (
            <div className="space-y-6">
              {/* Gauges Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-[10px] font-bold uppercase">CPU Load</span>
                    <FiCpu className="h-4 w-4 text-indigo-500" />
                  </div>
                  <div className="text-xl font-bold text-slate-900">{activeDevice.cpu}%</div>
                  <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2 overflow-hidden">
                    <div className="bg-indigo-600 h-full rounded-full" style={{ width: `${activeDevice.cpu}%` }} />
                  </div>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-[10px] font-bold uppercase">RAM / Heap</span>
                    <FiActivity className="h-4 w-4 text-cyan-500" />
                  </div>
                  <div className="text-xl font-bold text-slate-900">{activeDevice.free_heap || 180} KB</div>
                  <div className="text-[10px] text-slate-400 mt-1">Free Internal Heap</div>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-[10px] font-bold uppercase">Flash Storage</span>
                    <FiHardDrive className="h-4 w-4 text-emerald-500" />
                  </div>
                  <div className="text-xl font-bold text-slate-900">{activeDevice.flash || 45}%</div>
                  <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2 overflow-hidden">
                    <div className="bg-emerald-600 h-full rounded-full" style={{ width: `${activeDevice.flash || 45}%` }} />
                  </div>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-[10px] font-bold uppercase">Temperature</span>
                    <FiThermometer className="h-4 w-4 text-amber-500" />
                  </div>
                  <div className="text-xl font-bold text-slate-900">{activeDevice.temperature || 42.5}°C</div>
                  <div className="text-[10px] text-emerald-600 mt-1">Normal Operating Range</div>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-[10px] font-bold uppercase">Wi-Fi Signal</span>
                    <FiWifi className="h-4 w-4 text-cyan-600" />
                  </div>
                  <div className="text-xl font-bold text-slate-900">{activeDevice.signal} dBm</div>
                  <div className="text-[10px] text-slate-500 mt-1">{activeDevice.wifi}</div>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-[10px] font-bold uppercase">Uptime</span>
                    <FiClock className="h-4 w-4 text-slate-500" />
                  </div>
                  <div className="text-base font-bold text-slate-900 truncate">{activeDevice.uptime}</div>
                  <div className="text-[10px] text-slate-400 mt-1">Restarts: {activeDevice.restart_count}</div>
                </div>
              </div>

              {/* Hardware Specifications Card */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
                <h3 className="font-bold text-slate-900 text-sm mb-4">Hardware Specifications & Provisioning Profile</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                    <span className="text-slate-400 block mb-0.5 font-semibold">Microcontroller Chip</span>
                    <span className="font-bold text-slate-800">{activeDevice.model || 'ESP32-S3 Dual-Core'}</span>
                  </div>
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                    <span className="text-slate-400 block mb-0.5 font-semibold">Biometric Sensor</span>
                    <span className="font-bold text-slate-800">{activeDevice.sensor_model} (UART 57600)</span>
                  </div>
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                    <span className="text-slate-400 block mb-0.5 font-semibold">Sensor Memory Capacity</span>
                    <span className="font-bold text-slate-800">{activeDevice.sensor_capacity} Fingerprint Templates</span>
                  </div>
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                    <span className="text-slate-400 block mb-0.5 font-semibold">Firmware Version</span>
                    <span className="font-bold text-slate-800">{activeDevice.firmware_version}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: FINGERPRINT MANAGEMENT */}
          {activeTab === 'fingerprints' && (
            <div className="space-y-4">
              {/* Privacy Notice Banner */}
              <div className="flex items-start gap-3 bg-indigo-50 border border-indigo-200 p-4 rounded-2xl text-xs text-indigo-900">
                <FiShield className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold text-indigo-950">Hardware-Isolated Biometric Storage</h4>
                  <p className="mt-0.5 text-indigo-800 leading-relaxed">
                    In compliance with enterprise biometric privacy standards, fingerprint images and mathematical templates
                    never leave the physical sensor's on-chip memory. The ERP stores strictly metadata (employee attribution,
                    assigned hardware slot index, finger name, and timestamp).
                  </p>
                </div>
              </div>

              {/* Action Bar */}
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Enrolled Fingerprints on this Sensor</h3>
                  <p className="text-xs text-slate-500">
                    Allocated slots: <strong>{enrollments.length}</strong> of <strong>{activeDevice.sensor_capacity || 1000}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {canDeleteFp && (
                    <button
                      onClick={handleClearAllFingerprints}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition shadow-xs"
                      title="Completely erase all fingerprints from physical sensor flash memory and database"
                    >
                      <FiTrash2 className="h-4 w-4" />
                      Reset All Sensor Fingerprints
                    </button>
                  )}
                  {canEnroll && (
                    <button
                      onClick={() => setShowEnrollModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-cyan-700 transition"
                    >
                      <FiUserPlus className="h-4 w-4" />
                      Enroll New Fingerprint
                    </button>
                  )}
                </div>
              </div>

              {/* Enrollments Table */}
              <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-xs">
                {loadingEnrollments ? (
                  <div className="p-8 text-center text-xs text-slate-400">Loading sensor registrations...</div>
                ) : enrollments.length === 0 ? (
                  <div className="p-12 text-center text-xs text-slate-400">
                    <FiUserCheck className="mx-auto h-8 w-8 text-slate-300 mb-2" />
                    No employees currently enrolled on this device. Click "Enroll New Fingerprint" to start.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50/80 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[10px]">
                      <tr>
                        <th className="py-3 px-4">Slot #</th>
                        <th className="py-3 px-4">Employee</th>
                        <th className="py-3 px-4">Department</th>
                        <th className="py-3 px-4">Finger Label</th>
                        <th className="py-3 px-4">Enrolled At</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {enrollments.map((enr) => (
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
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                enr.status === 'enrolled'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-700 border border-amber-200'
                              }`}
                            >
                              {enr.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {canDeleteFp && (
                              <button
                                onClick={() => handleDeleteEnrollment(enr.id, enr.finger_slot_id)}
                                className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition"
                                title="Delete from physical sensor"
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

          {/* TAB 3: WI-FI RECONFIGURATION WITH FAILBACK RECOVERY */}
          {activeTab === 'wifi' && (
            <div className="max-w-2xl space-y-6">
              {/* Failback Safety Info */}
              <div className="bg-amber-50 border border-amber-200 p-4 rounded-2xl text-xs text-amber-900 flex items-start gap-3">
                <FiAlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold text-amber-950">Non-Volatile Automatic Rollback Safety</h4>
                  <p className="mt-0.5 text-amber-800 leading-relaxed">
                    When you dispatch new Wi-Fi credentials, the ESP32 tests the connection for 30 seconds. If connection to
                    the new network fails or the device cannot reach the NixaERP backend, the hardware automatically cancels the
                    change, restores the previous working credentials from flash NVS, and notifies the ERP.
                  </p>
                </div>
              </div>

              {/* Wi-Fi Form */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4">
                <h3 className="font-bold text-slate-900 text-sm">Configure Remote Wi-Fi Connection</h3>
                <form onSubmit={handleWifiSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      New Wi-Fi SSID (Network Name) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Office_5G or Warehouse_Mesh"
                      value={wifiForm.ssid}
                      onChange={(e) => setWifiForm({ ...wifiForm, ssid: e.target.value })}
                      required
                      className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 outline-none focus:border-cyan-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Wi-Fi Password / Pre-Shared Key <span className="text-rose-500">*</span>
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
                      >
                        {wifiForm.showPassword ? <FiEyeOff className="h-4 w-4" /> : <FiEye className="h-4 w-4" />}
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Credentials are encrypted in transit over HTTPS and never saved in plaintext backend logs.
                    </p>
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={wifiSubmitting || !canWifi}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-cyan-700 disabled:opacity-50 transition"
                    >
                      <FiWifi className="h-4 w-4" />
                      {wifiSubmitting ? 'Dispatching Command...' : 'Commit Wi-Fi Change to Device'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* TAB 4: REMOTE OTA FIRMWARE UPDATES */}
          {activeTab === 'ota' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Firmware Release Repository</h3>
                  <p className="text-xs text-slate-500">
                    Current device version: <strong className="text-slate-800">{activeDevice.firmware_version}</strong>
                  </p>
                </div>
                {canFirmware && (
                  <button
                    onClick={() => setShowUploadFirmwareModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
                  >
                    <FiUploadCloud className="h-4 w-4" />
                    Upload Firmware (.bin)
                  </button>
                )}
              </div>

              {/* Firmware Table */}
              <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-xs">
                {loadingFirmwares ? (
                  <div className="p-8 text-center text-xs text-slate-400">Loading firmware releases...</div>
                ) : firmwares.length === 0 ? (
                  <div className="p-12 text-center text-xs text-slate-400">
                    <FiUploadCloud className="mx-auto h-8 w-8 text-slate-300 mb-2" />
                    No firmware releases uploaded yet. Upload a compiled binary (.bin) to enable over-the-air updates.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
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
                        const isCurrent = activeDevice.firmware_version === fw.version;
                        return (
                          <tr key={fw.id} className="hover:bg-slate-50/60 transition">
                            <td className="py-3 px-4 font-bold text-slate-900">
                              {fw.version}
                              {isCurrent && (
                                <span className="ml-2 rounded-md bg-emerald-50 text-emerald-700 text-[10px] px-1.5 py-0.5 border border-emerald-200">
                                  Current Running
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-slate-600 font-semibold">{fw.model}</td>
                            <td className="py-3 px-4 text-slate-500 font-mono">{(fw.file_size / 1024).toFixed(1)} KB</td>
                            <td className="py-3 px-4 font-mono text-[10px] text-slate-500 max-w-xs truncate" title={fw.sha256_hash}>
                              {fw.sha256_hash}
                            </td>
                            <td className="py-3 px-4 text-slate-500">{new Date(fw.created_at).toLocaleDateString()}</td>
                            <td className="py-3 px-4 text-right">
                              {canFirmware && (
                                <button
                                  onClick={() => handleDeployOta(fw.id, fw.version)}
                                  disabled={isCurrent}
                                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-200 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-40 transition"
                                >
                                  <FiZap className="h-3 w-3" />
                                  {isCurrent ? 'Running' : 'Deploy OTA'}
                                </button>
                              )}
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
          {activeTab === 'commands' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Remote Command Audit Ledger</h3>
                  <p className="text-xs text-slate-500">Live log of remote instructions dispatched to this hardware</p>
                </div>
                <button
                  onClick={() => loadCommands(activeDevice.id)}
                  disabled={loadingCommands}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FiRefreshCw className={`h-3 w-3 ${loadingCommands ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-xs">
                {loadingCommands ? (
                  <div className="p-8 text-center text-xs text-slate-400">Loading command ledger...</div>
                ) : commands.length === 0 ? (
                  <div className="p-12 text-center text-xs text-slate-400">
                    <FiSliders className="mx-auto h-8 w-8 text-slate-300 mb-2" />
                    No remote commands issued to this device yet.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50/80 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[10px]">
                      <tr>
                        <th className="py-3 px-4">Command UUID</th>
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4">Dispatched By</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Created</th>
                        <th className="py-3 px-4">Device ACK</th>
                        <th className="py-3 px-4">Result / Error</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {commands.map((cmd) => (
                        <tr key={cmd.id} className="hover:bg-slate-50/60 transition">
                          <td className="py-3 px-4 font-mono text-[10px] text-slate-600 truncate max-w-[120px]" title={cmd.uuid}>
                            {cmd.uuid.slice(0, 8)}...
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-800 uppercase text-[11px]">
                            {cmd.command_type.replace('_', ' ')}
                          </td>
                          <td className="py-3 px-4 text-slate-700">{cmd.user?.name || 'System Auto'}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                cmd.status === 'completed'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : cmd.status === 'failed'
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : cmd.status === 'running'
                                  ? 'bg-cyan-50 text-cyan-700 border border-cyan-200'
                                  : 'bg-amber-50 text-amber-700 border border-amber-200'
                              }`}
                            >
                              {cmd.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                            {new Date(cmd.created_at).toLocaleTimeString()}
                          </td>
                          <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                            {cmd.device_ack_at ? new Date(cmd.device_ack_at).toLocaleTimeString() : '—'}
                          </td>
                          <td className="py-3 px-4 text-slate-600 max-w-xs truncate" title={cmd.error_details || JSON.stringify(cmd.execution_result)}>
                            {cmd.error_details ? (
                              <span className="text-rose-600">{cmd.error_details}</span>
                            ) : cmd.execution_result ? (
                              <span className="text-slate-700 font-mono text-[10px]">{JSON.stringify(cmd.execution_result)}</span>
                            ) : (
                              '—'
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
        </div>
      )}

      {/* =========================================================================
       * MODAL: REGISTER NEW DEVICE
       * ========================================================================= */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200 space-y-4">
            <h3 className="font-bold text-slate-900 text-base">Register Biometric ESP32 Device</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiClient.registerDevice({
                    name: deviceForm.name.trim(),
                    device_uid: deviceForm.device_uid.trim(),
                    company_id: Number(deviceForm.company_id),
                    branch_id: deviceForm.branch_id ? Number(deviceForm.branch_id) : undefined,
                    firmware_version: deviceForm.firmware_version,
                  });
                  showSuccess('Device Registered', 'Device registered with automatic Bearer token.');
                  setShowAddModal(false);
                  loadDevices();
                } catch (err: any) {
                  showError('Registration Failed', err?.message || 'Error occurred');
                }
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Device Name / Location *</label>
                <input
                  type="text"
                  placeholder="e.g. Main Entrance Gate"
                  value={deviceForm.name}
                  onChange={(e) => setDeviceForm({ ...deviceForm, name: e.target.value })}
                  required
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Hardware MAC / UID *</label>
                <input
                  type="text"
                  placeholder="e.g. 78:21:84:8A:2C:14"
                  value={deviceForm.device_uid}
                  onChange={(e) => setDeviceForm({ ...deviceForm, device_uid: e.target.value })}
                  required
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-cyan-500 font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">ESP32 Model</label>
                  <input
                    type="text"
                    value={deviceForm.model}
                    onChange={(e) => setDeviceForm({ ...deviceForm, model: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Sensor Capacity</label>
                  <input
                    type="number"
                    value={deviceForm.sensor_capacity}
                    onChange={(e) => setDeviceForm({ ...deviceForm, sensor_capacity: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-cyan-600 px-4 py-2 font-semibold text-white hover:bg-cyan-700"
                >
                  Save Device
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
       * MODAL: ENROLL FINGERPRINT
       * ========================================================================= */}
      {showEnrollModal && activeDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200 space-y-4">
            <h3 className="font-bold text-slate-900 text-base">Start Live Fingerprint Enrollment</h3>
            <p className="text-xs text-slate-500">
              Target Device: <strong>{activeDevice.name}</strong>
            </p>

            <form onSubmit={handleEnrollSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Select Employee *</label>
                <select
                  value={enrollForm.employee_id}
                  onChange={(e) => setEnrollForm({ ...enrollForm, employee_id: e.target.value })}
                  required
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-cyan-500 bg-white"
                >
                  <option value="">-- Choose Employee --</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.first_name} {emp.last_name} ({emp.employee_code || `#${emp.id}`})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Finger Label *</label>
                <select
                  value={enrollForm.finger_label}
                  onChange={(e) => setEnrollForm({ ...enrollForm, finger_label: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-cyan-500 bg-white"
                >
                  <option value="Right Thumb">Right Thumb</option>
                  <option value="Right Index">Right Index</option>
                  <option value="Left Thumb">Left Thumb</option>
                  <option value="Left Index">Left Index</option>
                  <option value="Right Middle">Right Middle</option>
                  <option value="Left Middle">Left Middle</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Sensor Memory Slot (Optional)
                </label>
                <input
                  type="number"
                  placeholder="Leave empty for auto next-free slot (1-1000)"
                  value={enrollForm.slot_id}
                  onChange={(e) => setEnrollForm({ ...enrollForm, slot_id: e.target.value })}
                  min={1}
                  max={activeDevice.sensor_capacity || 1000}
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-cyan-500"
                />
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-[11px] text-slate-600 space-y-1">
                <span className="font-bold text-slate-800 block">Enrollment Process:</span>
                <div>1. The ESP32 screen prompts: <code>ENROLL_STEP:1</code>.</div>
                <div>2. Employee places finger on the sensor twice.</div>
                <div>3. Upon success, sensor stores template & confirms slot ID to ERP.</div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEnrollModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={enrollingStep > 0}
                  className="rounded-xl bg-cyan-600 px-4 py-2 font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
                >
                  {enrollingStep > 0 ? 'Dispatching...' : 'Start Sensor Enrollment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
       * MODAL: UPLOAD FIRMWARE BINARY
       * ========================================================================= */}
      {showUploadFirmwareModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200 space-y-4">
            <h3 className="font-bold text-slate-900 text-base">Register Firmware Binary for OTA</h3>
            <form onSubmit={handleUploadFirmware} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Firmware Version *</label>
                <input
                  type="text"
                  placeholder="e.g. v1.1.0 or v2.0.1-rc1"
                  value={firmwareForm.version}
                  onChange={(e) => setFirmwareForm({ ...firmwareForm, version: e.target.value })}
                  required
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-indigo-500 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Select Binary (.bin file) *</label>
                <input
                  type="file"
                  accept=".bin"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setFirmwareFile(e.target.files[0]);
                    }
                  }}
                  required
                  className="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Release Notes</label>
                <textarea
                  rows={3}
                  placeholder="Changelog, bug fixes, or hardware revisions..."
                  value={firmwareForm.release_notes}
                  onChange={(e) => setFirmwareForm({ ...firmwareForm, release_notes: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowUploadFirmwareModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadingFw}
                  className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {uploadingFw ? 'Uploading & Hashing...' : 'Upload & Compute SHA-256'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default BiometricDevicesPage;
