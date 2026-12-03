// src/components/biometric/UploadFirmwareModal.tsx
import React, { useEffect, useState } from 'react';
import { FiAlertCircle, FiUploadCloud, FiX } from 'react-icons/fi';
import { apiClient } from '../../api';
import { extractApiError, formatBytes } from './types';

export interface UploadFirmwareModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const UploadFirmwareModal: React.FC<UploadFirmwareModalProps> = ({
  open,
  onClose,
  onSuccess,
}) => {
  const [form, setForm] = useState({
    version: '',
    model: 'ESP32-S3',
    release_notes: '',
  });
  const [firmwareFile, setFirmwareFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !uploading) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, uploading, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!firmwareFile || !form.version.trim()) {
      setFormError('Please select a compiled .bin firmware binary and enter a version.');
      return;
    }
    if (!firmwareFile.name.toLowerCase().endsWith('.bin')) {
      setFormError('Only compiled .bin ESP32 firmware binaries are allowed.');
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('firmware_file', firmwareFile);
      fd.append('version', form.version.trim());
      fd.append('model', form.model.trim() || 'ESP32-S3');
      fd.append('release_notes', form.release_notes.trim());

      await apiClient.uploadBiometricFirmware(fd);
      setFirmwareFile(null);
      setForm({ version: '', model: 'ESP32-S3', release_notes: '' });
      onSuccess();
      onClose();
    } catch (err: any) {
      setFormError(extractApiError(err, 'Failed to upload firmware binary.').message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-firmware-title"
    >
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <FiUploadCloud className="h-5 w-5" />
            </div>
            <div>
              <h3 id="upload-firmware-title" className="font-bold text-slate-900 text-base">
                Register Firmware Binary for OTA
              </h3>
              <p className="text-[11px] text-slate-500">
                Server automatically computes SHA-256 verification hash
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={uploading}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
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
              <label className="block font-semibold text-slate-700 mb-1">Firmware Version *</label>
              <input
                type="text"
                placeholder="e.g. 2.1.0"
                value={form.version}
                onChange={(e) => setForm({ ...form, version: e.target.value })}
                required
                className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-indigo-500 font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Target Hardware</label>
              <input
                type="text"
                placeholder="ESP32-S3"
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-indigo-500"
              />
            </div>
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
            {firmwareFile && (
              <p className="mt-1 text-[11px] text-slate-500 font-mono">
                Selected: {firmwareFile.name} ({formatBytes(firmwareFile.size)})
              </p>
            )}
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Release Notes</label>
            <textarea
              rows={3}
              placeholder="Changelog, bug fixes, or hardware revisions..."
              value={form.release_notes}
              onChange={(e) => setForm({ ...form, release_notes: e.target.value })}
              className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={uploading}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {uploading ? 'Uploading & Hashing...' : 'Register Firmware'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
