// src/components/biometric/DeviceFleetView.tsx
import React, { useMemo } from 'react';
import {
  FiAlertCircle,
  FiCpu,
  FiLock,
  FiPlus,
  FiRefreshCw,
  FiSearch,
  FiServer,
  FiSliders,
  FiThermometer,
  FiTrash2,
  FiUserCheck,
  FiWifi,
} from 'react-icons/fi';
import {
  BiometricDevice,
  BranchOption,
  CompanyOption,
  getSignalMeta,
  getTemperatureTone,
} from './types';

export interface DeviceFleetViewProps {
  devices: BiometricDevice[];
  filteredDevices: BiometricDevice[];
  loading: boolean;
  loadError: string | null;
  search: string;
  selectedCompany: string;
  selectedBranch: string;
  selectedStatus: string;
  companies: CompanyOption[];
  filterBranches: BranchOption[];
  canManage: boolean;
  canDeleteDevice: boolean;
  deletingDeviceId: number | null;
  onSearchChange: (value: string) => void;
  onCompanyChange: (value: string) => void;
  onBranchChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  onResetFilters: () => void;
  onRetryLoad: () => void;
  onOpenRegister: () => void;
  onOpenDevice: (device: BiometricDevice) => void;
  onRequestDelete: (device: BiometricDevice) => void;
}

export const DeviceFleetView: React.FC<DeviceFleetViewProps> = ({
  devices,
  filteredDevices,
  loading,
  loadError,
  search,
  selectedCompany,
  selectedBranch,
  selectedStatus,
  companies,
  filterBranches,
  canManage,
  canDeleteDevice,
  deletingDeviceId,
  onSearchChange,
  onCompanyChange,
  onBranchChange,
  onStatusChange,
  onResetFilters,
  onRetryLoad,
  onOpenRegister,
  onOpenDevice,
  onRequestDelete,
}) => {
  const stats = useMemo(() => {
    const online = devices.filter((d) => d.is_online).length;
    const unpaired = devices.filter((d) => d.is_paired === false).length;
    const totalPrints = devices.reduce((sum, d) => sum + (Number(d.enrolled_count) || 0), 0);
    return {
      total: devices.length,
      online,
      offline: devices.length - online,
      unpaired,
      totalPrints,
    };
  }, [devices]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    selectedCompany !== 'all' ||
    selectedBranch !== 'all' ||
    selectedStatus !== 'all';

  return (
    <div className="space-y-5">
      {/* Fleet KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Terminals</div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-slate-900">{stats.total}</span>
            <span className="text-[11px] font-medium text-slate-500">{stats.unpaired} ready to pair</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Live Online</div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-emerald-600">{stats.online}</span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
              Heartbeat &lt; 90s
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Offline</div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className={`text-2xl font-bold ${stats.offline > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
              {stats.offline}
            </span>
            <span className="text-[11px] text-slate-500">NVS offline buffer safe</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Stored Prints</div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-cyan-700">{stats.totalPrints}</span>
            <span className="text-[11px] text-slate-500">On-sensor templates</span>
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[210px] max-w-sm">
            <FiSearch className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search name, UID, IP..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-cyan-500"
            />
          </div>

          {companies.length > 0 && (
            <select
              value={selectedCompany}
              onChange={(e) => onCompanyChange(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-cyan-500"
            >
              <option value="all">All Companies</option>
              {companies.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name} (#{c.id})
                </option>
              ))}
            </select>
          )}

          {filterBranches.length > 0 && (
            <select
              value={selectedBranch}
              onChange={(e) => onBranchChange(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-cyan-500"
            >
              <option value="all">All Branches</option>
              {filterBranches.map((b) => (
                <option key={b.id} value={String(b.id)}>
                  {b.name} (#{b.id})
                </option>
              ))}
            </select>
          )}

          <select
            value={selectedStatus}
            onChange={(e) => onStatusChange(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-cyan-500"
          >
            <option value="all">All States</option>
            <option value="online">Online Only</option>
            <option value="offline">Offline Only</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Reset
            </button>
          )}
        </div>

        <div className="text-xs text-slate-500 font-medium whitespace-nowrap">
          Showing <strong>{filteredDevices.length}</strong> of <strong>{devices.length}</strong> devices
        </div>
      </div>

      {/* Load Error Banner */}
      {loadError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <FiAlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Could not load biometric devices</div>
              <div className="text-rose-700 mt-0.5">{loadError}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onRetryLoad}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-rose-200 px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-100 self-start sm:self-auto"
          >
            <FiRefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      )}

      {/* Device Cards Grid */}
      {loading && devices.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="rounded-2xl border border-slate-200 bg-white p-5 animate-pulse space-y-3">
              <div className="h-4 bg-slate-100 rounded w-1/2" />
              <div className="h-3 bg-slate-100 rounded w-3/4" />
              <div className="h-2 bg-slate-100 rounded w-full" />
              <div className="h-14 bg-slate-50 rounded" />
            </div>
          ))}
        </div>
      ) : filteredDevices.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <FiServer className="mx-auto h-10 w-10 text-slate-400 mb-3" />
          <h3 className="text-base font-bold text-slate-800">No Biometric Devices Found</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {hasActiveFilters
              ? 'No terminals matched your current search or filters.'
              : 'No physical biometric terminals have been registered yet.'}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Clear Filters
            </button>
          ) : (
            canManage && (
              <button
                type="button"
                onClick={onOpenRegister}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-700"
              >
                <FiPlus className="h-3.5 w-3.5" /> Register First Device
              </button>
            )
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredDevices.map((device) => {
            const isOnline = device.is_online;
            const capacity = device.sensor_capacity || 1000;
            const usedPct = Math.min(100, Math.round(((device.enrolled_count || 0) / capacity) * 100));
            const sigMeta = getSignalMeta(device.signal, isOnline);
            const tempTone = getTemperatureTone(device.temperature || 0);

            return (
              <div
                key={device.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs hover:shadow-md hover:border-slate-300 transition-all flex flex-col justify-between"
              >
                <div>
                  {/* Top row */}
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-900 text-sm leading-tight truncate" title={device.name}>
                        {device.name}
                      </h3>
                      <p className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">{device.device_uid}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                          isOnline
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                          }`}
                        />
                        {isOnline ? 'Online' : 'Offline'}
                      </span>
                      {typeof device.is_paired === 'boolean' && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                            device.is_paired
                              ? 'bg-slate-50 text-slate-700 border-slate-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          <FiLock className="h-2.5 w-2.5" />
                          {device.is_paired ? 'Paired' : 'Unpaired · Ready'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Specs badges */}
                  <div className="flex flex-wrap gap-1.5 mb-3 text-[10px]">
                    <span className="bg-slate-100 text-slate-700 font-semibold px-2 py-0.5 rounded-md">
                      {device.model || 'ESP32-S3'}
                    </span>
                    <span className="bg-indigo-50 text-indigo-700 font-semibold px-2 py-0.5 rounded-md">
                      v{String(device.firmware_version || '1.0.0').replace(/^v/i, '')}
                    </span>
                    <span className="bg-amber-50 text-amber-800 font-semibold px-2 py-0.5 rounded-md">
                      {device.company_name || 'Company'} (#{device.company_id})
                    </span>
                    <span className="bg-cyan-50 text-cyan-700 font-semibold px-2 py-0.5 rounded-md">
                      {device.branch || 'All Branches'}{device.branch_id ? ` (#${device.branch_id})` : ''}
                    </span>
                  </div>

                  {/* Sensor Capacity Bar */}
                  <div className="mb-3">
                    <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1">
                      <span className="font-semibold flex items-center gap-1">
                        <FiUserCheck className="h-3 w-3 text-emerald-600" />
                        Templates
                      </span>
                      <span className="font-mono font-bold text-slate-700">
                        {device.enrolled_count} / {capacity}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-cyan-600 rounded-full transition-all"
                        style={{ width: `${usedPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Metrics Grid */}
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 border-t border-slate-100 pt-3">
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-semibold">Wi-Fi Signal</span>
                      <span className={`font-semibold flex items-center gap-1 ${sigMeta.toneClass}`}>
                        <FiWifi className="h-3 w-3" /> {isOnline ? `${device.signal} dBm` : 'Offline'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-semibold">CPU & Temp</span>
                      <span className="font-semibold text-slate-800 flex items-center gap-2">
                        <span className="inline-flex items-center gap-0.5">
                          <FiCpu className="h-3 w-3 text-indigo-500" /> {device.cpu}%
                        </span>
                        <span className={`inline-flex items-center gap-0.5 ${tempTone.className}`}>
                          <FiThermometer className="h-3 w-3" /> {device.temperature}°C
                        </span>
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-semibold">IP Address</span>
                      <span className="font-mono text-slate-700 text-[10px]">{device.ip_address || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-semibold">Last Heartbeat</span>
                      <span className="text-slate-700 text-[10px] truncate block">{device.lastSync}</span>
                    </div>
                  </div>
                </div>

                {/* Manage & Delete Actions */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenDevice(device)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
                  >
                    <FiSliders className="h-3.5 w-3.5 text-cyan-400" />
                    Manage Device
                  </button>
                  {canDeleteDevice && (
                    <button
                      type="button"
                      onClick={() => onRequestDelete(device)}
                      disabled={deletingDeviceId === device.id}
                      className="inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 transition"
                      title={`Delete ${device.name}`}
                      aria-label={`Delete ${device.name}`}
                    >
                      <FiTrash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
