// src/components/biometric/EnrollmentModal.tsx
import React, { useEffect, useState } from 'react';
import {
  FiAlertCircle,
  FiCheckCircle,
  FiClock,
  FiRefreshCw,
  FiUserPlus,
  FiX,
  FiXCircle,
} from 'react-icons/fi';
import {
  BiometricDevice,
  EmployeeOption,
  isCommandActive,
  TrackedCommandState,
} from './types';

export interface EnrollmentModalProps {
  open: boolean;
  device: BiometricDevice | null;
  eligibleEmployees: EmployeeOption[];
  trackedCommand: TrackedCommandState | null;
  enrollingSubmitting: boolean;
  onStartEnrollment: (employeeId: number, fingerLabel: string, slotId?: string) => Promise<string | null>;
  onResetTracker: () => void;
  onClose: () => void;
}

export const EnrollmentModal: React.FC<EnrollmentModalProps> = ({
  open,
  device,
  eligibleEmployees,
  trackedCommand,
  enrollingSubmitting,
  onStartEnrollment,
  onResetTracker,
  onClose,
}) => {
  const [form, setForm] = useState({
    employee_id: '',
    finger_label: 'Right Thumb',
    slot_id: '',
  });
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !enrollingSubmitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, enrollingSubmitting, onClose]);

  if (!open || !device) return null;

  const modalEnrollment =
    trackedCommand &&
    trackedCommand.deviceId === device.id &&
    trackedCommand.commandType === 'enroll_fingerprint'
      ? trackedCommand
      : null;

  const stepStage = !modalEnrollment
    ? 0
    : modalEnrollment.status === 'pending'
      ? 1
      : modalEnrollment.status === 'delivered' || modalEnrollment.status === 'accepted'
        ? 2
        : modalEnrollment.status === 'running'
          ? 3
          : 4;

  const isTerminal = modalEnrollment ? !isCommandActive(modalEnrollment.status) : false;
  const isSuccess = modalEnrollment?.status === 'completed';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.employee_id) {
      setFormError('Please select an employee.');
      return;
    }
    const errMsg = await onStartEnrollment(
      Number(form.employee_id),
      form.finger_label,
      form.slot_id || undefined
    );
    if (errMsg) {
      setFormError(errMsg);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="enroll-modal-title"
    >
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-cyan-50 text-cyan-600 flex items-center justify-center shrink-0">
              <FiUserPlus className="h-5 w-5" />
            </div>
            <div>
              <h3 id="enroll-modal-title" className="font-bold text-slate-900 text-base">
                {modalEnrollment ? 'Live Fingerprint Enrollment Status' : 'Start Live Fingerprint Enrollment'}
              </h3>
              <p className="text-xs text-slate-500">
                Target Device: <strong>{device.name}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {modalEnrollment && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase border ${
                  isSuccess
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : !isTerminal
                      ? 'bg-cyan-50 text-cyan-700 border-cyan-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                {modalEnrollment.status}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Close modal"
            >
              <FiX className="h-4 w-4" />
            </button>
          </div>
        </div>

        {modalEnrollment ? (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 grid grid-cols-2 gap-2">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Employee</span>
                <span className="font-semibold text-slate-900">
                  {modalEnrollment.employeeName || 'Employee'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Finger & Slot</span>
                <span className="font-semibold text-slate-900">
                  {modalEnrollment.fingerLabel || 'Finger'} · Slot #{modalEnrollment.slotId ?? 'Auto'}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              {[
                { num: 1, title: 'Queued on NixaERP Server', desc: 'Waiting for ESP32 next command poll' },
                { num: 2, title: 'Received by ESP32 Controller', desc: 'Preparing R307S optical fingerprint sensor' },
                {
                  num: 3,
                  title: 'Waiting for Finger Scans (R307S)',
                  desc: '1 chirp = place finger · double chirp = lift finger · 1 chirp = place same finger again',
                },
                {
                  num: 4,
                  title: isSuccess ? 'Confirmed & Stored on Sensor' : 'Hardware Confirmation Result',
                  desc: isSuccess
                    ? `Saved cleanly in hardware slot #${modalEnrollment.executionResult?.slot_id ?? modalEnrollment.slotId ?? '—'}`
                    : modalEnrollment.errorDetails || 'Awaiting final sensor confirmation',
                },
              ].map((s) => {
                const done = stepStage > s.num || (s.num === 4 && isSuccess);
                const failedHere = s.num === 4 && isTerminal && !isSuccess;
                const current = !isTerminal && stepStage === s.num;

                return (
                  <div
                    key={s.num}
                    className={`flex items-start gap-2.5 rounded-xl border p-2.5 transition ${
                      failedHere
                        ? 'border-rose-200 bg-rose-50 text-rose-900'
                        : done
                          ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                          : current
                            ? 'border-cyan-300 bg-cyan-50 text-cyan-950'
                            : 'border-slate-100 bg-slate-50/50 text-slate-400'
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      {failedHere ? (
                        <FiXCircle className="h-4 w-4 text-rose-600" />
                      ) : done ? (
                        <FiCheckCircle className="h-4 w-4 text-emerald-600" />
                      ) : current ? (
                        <FiRefreshCw className="h-4 w-4 text-cyan-600 animate-spin" />
                      ) : (
                        <FiClock className="h-4 w-4 text-slate-300" />
                      )}
                    </div>
                    <div>
                      <div className="font-bold">{s.title}</div>
                      <div className="text-[11px] opacity-85">{s.desc}</div>
                    </div>
                  </div>
                );
              })}
            </div>

            {modalEnrollment.pollError && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
                Status check warning: {modalEnrollment.pollError} (retrying...)
              </div>
            )}

            <div className="text-[10px] text-slate-400 font-mono flex items-center justify-between">
              <span>Command: {modalEnrollment.uuid.slice(0, 12)}...</span>
              {modalEnrollment.lastPolledAt && <span>Polled at {modalEnrollment.lastPolledAt}</span>}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100">
              {!isTerminal ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Run in Background
                </button>
              ) : isSuccess ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onResetTracker();
                      setForm({ employee_id: '', finger_label: 'Right Thumb', slot_id: '' });
                    }}
                    className="rounded-xl border border-cyan-200 bg-cyan-50 px-4 py-2 font-semibold text-cyan-700 hover:bg-cyan-100"
                  >
                    Enroll Another
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700"
                  >
                    Done
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-slate-200 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={onResetTracker}
                    className="rounded-xl border border-slate-200 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Change Employee
                  </button>
                  {modalEnrollment.employeeId && (
                    <button
                      type="button"
                      disabled={enrollingSubmitting}
                      onClick={() =>
                        onStartEnrollment(
                          modalEnrollment.employeeId!,
                          modalEnrollment.fingerLabel || 'Right Thumb',
                          modalEnrollment.slotId ? String(modalEnrollment.slotId) : undefined
                        )
                      }
                      className="rounded-xl bg-cyan-600 px-4 py-2 font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
                    >
                      {enrollingSubmitting ? 'Dispatching...' : 'Retry Enrollment'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            {formError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800">
                <FiAlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Select Employee *</label>
              <select
                value={form.employee_id}
                onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
                required
                className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-cyan-500 bg-white"
              >
                <option value="">-- Choose Employee --</option>
                {eligibleEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.first_name} {emp.last_name} ({emp.employee_code || `#${emp.id}`})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Finger Label *</label>
              <select
                value={form.finger_label}
                onChange={(e) => setForm({ ...form, finger_label: e.target.value })}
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
                placeholder={`Leave empty for auto next-free slot (1-${device.sensor_capacity || 1000})`}
                value={form.slot_id}
                onChange={(e) => setForm({ ...form, slot_id: e.target.value })}
                min={1}
                max={device.sensor_capacity || 1000}
                className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-cyan-500"
              />
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-[11px] text-slate-600 space-y-1">
              <span className="font-bold text-slate-800 block">Buzzer & Sensor Flow:</span>
              <div>1. ESP32 chirps once -&gt; place finger firmly on the R307S prism.</div>
              <div>2. Double chirp -&gt; lift finger completely off the glass.</div>
              <div>3. Second single chirp -&gt; place the exact same finger again.</div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                disabled={enrollingSubmitting}
                className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={enrollingSubmitting}
                className="rounded-xl bg-cyan-600 px-4 py-2 font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
              >
                {enrollingSubmitting ? 'Dispatching...' : 'Start Sensor Enrollment'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
