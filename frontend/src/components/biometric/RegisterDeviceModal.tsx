// src/components/biometric/RegisterDeviceModal.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { FiAlertCircle, FiCheck, FiCopy, FiCpu, FiX } from 'react-icons/fi';
import { apiClient } from '../../api';
import { BranchOption, CompanyOption, extractApiError } from './types';

export interface RegisterDeviceModalProps {
  open: boolean;
  companies: CompanyOption[];
  branches: BranchOption[];
  defaultCompanyId?: string;
  defaultBranchId?: string;
  onClose: () => void;
  onSuccess: (messageTitle: string, messageBody: string) => void;
}

export const RegisterDeviceModal: React.FC<RegisterDeviceModalProps> = ({
  open,
  companies,
  branches,
  defaultCompanyId = '',
  defaultBranchId = '',
  onClose,
  onSuccess,
}) => {
  const [form, setForm] = useState({
    name: '',
    device_uid: '',
    model: 'ESP32-S3-N16R8',
    sensor_model: 'R307S Optical UART',
    sensor_capacity: 1000,
    firmware_version: '2.0.0',
    company_id: defaultCompanyId,
    branch_id: defaultBranchId,
    unpairForHardwarePairing: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setCopiedSnippet(false);
    setForm((prev) => {
      const validCompany = companies.some((c) => String(c.id) === String(prev.company_id))
        ? prev.company_id
        : defaultCompanyId || (companies[0]?.id ? String(companies[0].id) : '');
      const matchingBranches = branches.filter((b) => String(b.company_id) === String(validCompany));
      const validBranch = matchingBranches.some((b) => String(b.id) === String(prev.branch_id))
        ? prev.branch_id
        : defaultBranchId && matchingBranches.some((b) => String(b.id) === String(defaultBranchId))
          ? defaultBranchId
          : matchingBranches[0]?.id
            ? String(matchingBranches[0].id)
            : '';
      return { ...prev, company_id: validCompany, branch_id: validBranch };
    });
  }, [open, companies, branches, defaultCompanyId, defaultBranchId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  const modalBranches = useMemo(
    () => (form.company_id ? branches.filter((b) => String(b.company_id) === String(form.company_id)) : []),
    [branches, form.company_id]
  );

  const configSnippet = useMemo(() => {
    if (!form.company_id) return '';
    return [
      `#define COMPANY_ID       ${form.company_id}`,
      `#define BRANCH_ID        ${form.branch_id || 0}`,
      `#define DEVICE_UID       "${form.device_uid.trim() || 'NIXA-BIO-001'}"`,
      `#define DEVICE_NAME      "${form.name.trim() || 'Pawapuri Attendance'}"`,
      `#define FIRMWARE_VERSION "${form.firmware_version.trim() || '2.0.0'}"`,
    ].join('\n');
  }, [form]);

  if (!open) return null;

  const handleCopySnippet = async () => {
    if (!configSnippet || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(configSnippet);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 1800);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.company_id) {
      setFormError('Please select a Company.');
      return;
    }
    if (!form.name.trim() || !form.device_uid.trim()) {
      setFormError('Device Name and Device UID are required.');
      return;
    }

    setSubmitting(true);
    try {
      const res: any = await apiClient.registerDevice({
        name: form.name.trim(),
        device_uid: form.device_uid.trim(),
        company_id: Number(form.company_id),
        branch_id: form.branch_id ? Number(form.branch_id) : undefined,
        model: form.model.trim() || 'ESP32-S3-N16R8',
        sensor_model: form.sensor_model.trim() || 'R307S Optical UART',
        sensor_capacity: Number(form.sensor_capacity) || 1000,
        firmware_version: form.firmware_version.trim() || '2.0.0',
      });

      if (form.unpairForHardwarePairing && res?.device_id) {
        await apiClient.resetDeviceToken(res.device_id);
        onSuccess(
          'Device Registered & Ready to Pair',
          `ID #${res.device_id} created (Co #${form.company_id}${form.branch_id ? `, Br #${form.branch_id}` : ''}) and unlocked for first-boot ESP32 pairing.`
        );
      } else {
        onSuccess('Device Registered', 'Device registered with dedicated hardware Bearer token.');
      }
      setForm((prev) => ({ ...prev, name: '', device_uid: '' }));
      onClose();
    } catch (err: any) {
      setFormError(extractApiError(err, 'Could not register biometric device.').message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="register-device-title"
    >
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-slate-200 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-cyan-50 text-cyan-600 flex items-center justify-center">
              <FiCpu className="h-5 w-5" />
            </div>
            <div>
              <h3 id="register-device-title" className="font-bold text-slate-900 text-base">
                Register Biometric ESP32 Device
              </h3>
              <p className="text-[11px] text-slate-500">
                Bind hardware UID to a dedicated company & branch tenant
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close modal"
          >
            <FiX className="h-4 w-4" />
          </button>
        </div>

        {formError && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <FiAlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Company *</label>
              <select
                value={form.company_id}
                onChange={(e) => {
                  const nextCo = e.target.value;
                  const nextBranches = branches.filter((b) => String(b.company_id) === nextCo);
                  setForm({
                    ...form,
                    company_id: nextCo,
                    branch_id: nextBranches[0]?.id ? String(nextBranches[0].id) : '',
                  });
                }}
                required
                className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-cyan-500 bg-white"
              >
                <option value="">-- Select Company --</option>
                {companies.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name} (ID: {c.id})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Branch</label>
              <select
                value={form.branch_id}
                onChange={(e) => setForm({ ...form, branch_id: e.target.value })}
                className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-cyan-500 bg-white"
              >
                <option value="">All Branches / Company-Wide (0)</option>
                {modalBranches.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.name} (ID: {b.id})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Device Name / Location *</label>
              <input
                type="text"
                placeholder="e.g. Pawapuri Attendance"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Device UID / Hardware MAC *</label>
              <input
                type="text"
                placeholder="e.g. NIXA-BIO-001"
                value={form.device_uid}
                onChange={(e) => setForm({ ...form, device_uid: e.target.value })}
                required
                className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-cyan-500 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">ESP32 Model</label>
              <input
                type="text"
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Firmware *</label>
              <input
                type="text"
                value={form.firmware_version}
                onChange={(e) => setForm({ ...form, firmware_version: e.target.value })}
                required
                className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-cyan-500 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Sensor Slots</label>
              <input
                type="number"
                min={100}
                max={5000}
                value={form.sensor_capacity}
                onChange={(e) => setForm({ ...form, sensor_capacity: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl bg-slate-50 border border-slate-200 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={form.unpairForHardwarePairing}
              onChange={(e) => setForm({ ...form, unpairForHardwarePairing: e.target.checked })}
              className="mt-0.5 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
            />
            <span className="text-[11px] text-slate-700 leading-snug">
              <strong>Allow physical ESP32 auto-pairing on first boot</strong> (clears initial token hash so
              the flashed hardware pairs automatically with the IDs below).
            </span>
          </label>

          {configSnippet && (
            <div className="rounded-xl bg-slate-900 text-slate-100 p-3 font-mono text-[11px] space-y-1">
              <div className="flex items-center justify-between text-cyan-400 font-semibold">
                <span>// Match in firmware device_config.h:</span>
                <button
                  type="button"
                  onClick={handleCopySnippet}
                  className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[10px] text-white hover:bg-white/20 transition"
                >
                  {copiedSnippet ? <FiCheck className="h-3 w-3 text-emerald-400" /> : <FiCopy className="h-3 w-3" />}
                  {copiedSnippet ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="whitespace-pre-wrap leading-relaxed text-slate-200">{configSnippet}</pre>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-cyan-600 px-4 py-2 font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
            >
              {submitting ? 'Registering...' : 'Save Device'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
