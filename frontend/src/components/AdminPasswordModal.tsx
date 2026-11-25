// src/components/AdminPasswordModal.tsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  X,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Copy,
  Check,
  RefreshCw,
  Clock,
  History,
  AlertTriangle,
  Lock,
  Eye,
  EyeOff,
  Send,
  Loader2,
} from 'lucide-react';
import { apiClient } from '../api';
import { useNotification } from './NotificationContext';
import { PasswordStrengthMeter, computePasswordCriteria } from './PasswordStrengthMeter';

interface AdminPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: number | null;
  userName: string;
  userEmail: string;
  isSuperAdmin?: boolean;
  canManagePolicy?: boolean;
  canViewAudit?: boolean;
  onSuccess?: () => void;
}

type ModalTab = 'reset' | 'policy' | 'audit';
type ResetAction = 'generate_temporary' | 'set_password' | 'send_reset_link';

export function AdminPasswordModal({
  isOpen,
  onClose,
  userId,
  userName,
  userEmail,
  isSuperAdmin = false,
  canManagePolicy = true,
  canViewAudit = true,
  onSuccess,
}: AdminPasswordModalProps) {
  const { showSuccess, showError } = useNotification();

  const [activeTab, setActiveTab] = useState<ModalTab>('reset');
  const [action, setAction] = useState<ResetAction>('generate_temporary');

  // Manual password inputs
  const [manualPassword, setManualPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showManualPassword, setShowManualPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [mustChangeOnLogin, setMustChangeOnLogin] = useState(true);

  // Status & loading
  const [submitting, setSubmitting] = useState(false);
  const [generatedTempPassword, setGeneratedTempPassword] = useState<string | null>(null);
  const [generatedResetUrl, setGeneratedResetUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Policy tab state
  const [mustChangeFlag, setMustChangeFlag] = useState(false);
  const [policyLoading, setPolicyLoading] = useState(false);

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  const { isValid: isManualPasswordValid } = useMemo(() => {
    return computePasswordCriteria(manualPassword, undefined, confirmPassword);
  }, [manualPassword, confirmPassword]);

  // Reset modal state when opening
  useEffect(() => {
    if (isOpen) {
      setActiveTab('reset');
      setAction('generate_temporary');
      setManualPassword('');
      setConfirmPassword('');
      setGeneratedTempPassword(null);
      setGeneratedResetUrl(null);
      setCopied(false);
    }
  }, [isOpen, userId]);

  // Load audit history when switching to audit tab
  const loadAuditHistory = useCallback(async () => {
    if (!userId) return;
    setAuditLoading(true);
    try {
      const res = await apiClient.getPasswordAuditHistory(userId);
      if (res?.success) {
        setAuditLogs(res.data || []);
      }
    } catch (err: any) {
      showError('Audit Load Failed', err?.response?.data?.message || err.message);
    } finally {
      setAuditLoading(false);
    }
  }, [userId, showError]);

  useEffect(() => {
    if (isOpen && activeTab === 'audit') {
      void loadAuditHistory();
    }
  }, [isOpen, activeTab, loadAuditHistory]);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || submitting) return;

    if (action === 'set_password') {
      if (!manualPassword) {
        showError('Validation', 'Please enter a new password.');
        return;
      }
      if (manualPassword !== confirmPassword) {
        showError('Validation', 'Passwords do not match.');
        return;
      }
      if (!isManualPasswordValid) {
        showError('Validation', 'Please satisfy all strong password policy requirements.');
        return;
      }
    }

    setSubmitting(true);
    setGeneratedTempPassword(null);
    setGeneratedResetUrl(null);

    try {
      const res = await apiClient.adminResetPassword(userId, {
        action,
        new_password: action === 'set_password' ? manualPassword : undefined,
        new_password_confirmation: action === 'set_password' ? confirmPassword : undefined,
        must_change_on_login: mustChangeOnLogin,
      });

      if (res?.success) {
        showSuccess('Credentials Updated', res.message);
        if (res.data?.temporary_password) {
          setGeneratedTempPassword(res.data.temporary_password);
        }
        if (res.data?.reset_url) {
          setGeneratedResetUrl(res.data.reset_url);
        }
        onSuccess?.();
      } else {
        showError('Reset Failed', res?.message || 'Operation failed.');
      }
    } catch (err: any) {
      showError('Action Failed', err?.response?.data?.message || err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMustChange = async (targetVal: boolean) => {
    if (!userId || policyLoading) return;
    setPolicyLoading(true);
    try {
      const res = await apiClient.forcePasswordChange(userId, targetVal);
      if (res?.success) {
        setMustChangeFlag(res.data?.must_change_password ?? targetVal);
        showSuccess('Policy Updated', res.message);
        onSuccess?.();
      }
    } catch (err: any) {
      showError('Policy Update Failed', err?.response?.data?.message || err.message);
    } finally {
      setPolicyLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">Password Management</h3>
              <p className="text-xs text-slate-500">
                User: <span className="font-semibold text-slate-700">{userName}</span> ({userEmail})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-100 px-6">
          <button
            onClick={() => setActiveTab('reset')}
            className={`py-2.5 px-3 text-xs font-semibold border-b-2 transition ${
              activeTab === 'reset'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            Reset Credentials
          </button>
          {canManagePolicy && (
            <button
              onClick={() => setActiveTab('policy')}
              className={`py-2.5 px-3 text-xs font-semibold border-b-2 transition ${
                activeTab === 'policy'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              Account Policy
            </button>
          )}
          {canViewAudit && (
            <button
              onClick={() => setActiveTab('audit')}
              className={`py-2.5 px-3 text-xs font-semibold border-b-2 transition ${
                activeTab === 'audit'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              Audit Trail
            </button>
          )}
        </div>

        {/* Tab Content */}
        <div className="p-6">
          {/* TAB 1: RESET CREDENTIALS */}
          {activeTab === 'reset' && (
            <div>
              {generatedTempPassword ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                    <div className="flex items-center gap-2 text-emerald-800 font-semibold text-xs mb-1">
                      <ShieldCheck className="h-4 w-4 text-emerald-600" />
                      Temporary Password Generated Successfully
                    </div>
                    <p className="text-xs text-emerald-700 mb-3">
                      This password is shown only once. Share it with the user securely. They will be forced to change it upon their next sign-in.
                    </p>
                    <div className="flex items-center gap-2 rounded-lg bg-white p-2.5 border border-emerald-300">
                      <code className="flex-1 font-mono text-sm font-bold text-slate-900 tracking-wider">
                        {generatedTempPassword}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(generatedTempPassword)}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition"
                      >
                        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                  <div className="text-right">
                    <button
                      type="button"
                      onClick={() => setGeneratedTempPassword(null)}
                      className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : generatedResetUrl ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
                    <div className="flex items-center gap-2 text-indigo-800 font-semibold text-xs mb-1">
                      <Send className="h-4 w-4 text-indigo-600" />
                      Password Reset Link Dispatched
                    </div>
                    <p className="text-xs text-indigo-700 mb-3">
                      A single-use link has been generated (and emailed if mail transport is configured). You may also copy the link directly:
                    </p>
                    <div className="flex items-center gap-2 rounded-lg bg-white p-2.5 border border-indigo-300">
                      <input
                        readOnly
                        value={generatedResetUrl}
                        className="flex-1 text-xs text-slate-700 bg-transparent outline-none truncate"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopy(generatedResetUrl)}
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition"
                      >
                        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                  <div className="text-right">
                    <button
                      type="button"
                      onClick={() => setGeneratedResetUrl(null)}
                      className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleResetSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-2">
                      Choose Reset Method
                    </label>
                    <div className="space-y-2">
                      <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50/70 cursor-pointer transition">
                        <input
                          type="radio"
                          name="resetAction"
                          value="generate_temporary"
                          checked={action === 'generate_temporary'}
                          onChange={() => setAction('generate_temporary')}
                          className="mt-0.5 text-indigo-600"
                        />
                        <div>
                          <p className="text-xs font-bold text-slate-800">Generate secure temporary password (Recommended)</p>
                          <p className="text-[11px] text-slate-500">
                            Generates a 16-character cryptographic password and forces a password change at next login.
                          </p>
                        </div>
                      </label>

                      <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50/70 cursor-pointer transition">
                        <input
                          type="radio"
                          name="resetAction"
                          value="send_reset_link"
                          checked={action === 'send_reset_link'}
                          onChange={() => setAction('send_reset_link')}
                          className="mt-0.5 text-indigo-600"
                        />
                        <div>
                          <p className="text-xs font-bold text-slate-800">Send password reset link</p>
                          <p className="text-[11px] text-slate-500">
                            Generates a single-use 60-minute reset link sent to the user's registered email.
                          </p>
                        </div>
                      </label>

                      <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50/70 cursor-pointer transition">
                        <input
                          type="radio"
                          name="resetAction"
                          value="set_password"
                          checked={action === 'set_password'}
                          onChange={() => setAction('set_password')}
                          className="mt-0.5 text-indigo-600"
                        />
                        <div>
                          <p className="text-xs font-bold text-slate-800">Manually set a new password</p>
                          <p className="text-[11px] text-slate-500">
                            Directly specify a new compliant password for this user account.
                          </p>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Manual password fields if selected */}
                  {action === 'set_password' && (
                    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          New Password * (min 12 chars)
                        </label>
                        <div className="relative">
                          <input
                            type={showManualPassword ? 'text' : 'password'}
                            required
                            value={manualPassword}
                            onChange={(e) => setManualPassword(e.target.value)}
                            placeholder="Enter new password"
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 pr-9 text-xs outline-none focus:border-indigo-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowManualPassword((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          >
                            {showManualPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </div>

                      <PasswordStrengthMeter
                        password={manualPassword}
                        confirmPassword={confirmPassword}
                        showConfirmCheck={true}
                      />

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Confirm New Password *
                        </label>
                        <div className="relative">
                          <input
                            type={showConfirmPassword ? 'text' : 'password'}
                            required
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Re-enter password"
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 pr-9 text-xs outline-none focus:border-indigo-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          >
                            {showConfirmPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Force change option */}
                  <div className="pt-1">
                    <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={mustChangeOnLogin}
                        onChange={(e) => setMustChangeOnLogin(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Require user to change password on next sign-in</span>
                    </label>
                  </div>

                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-700">Note: </span>
                    Executing this action will immediately revoke all active device sessions and API tokens for this user.
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={onClose}
                      disabled={submitting}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || (action === 'set_password' && !isManualPasswordValid)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 transition"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Processing...
                        </>
                      ) : (
                        <>
                          <KeyRound className="h-3.5 w-3.5" />
                          Execute Reset
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB 2: ACCOUNT POLICY */}
          {activeTab === 'policy' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Mandatory Password Renewal
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Force this user to update their credentials the next time they authenticate. This will automatically terminate their current sessions.
                </p>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Force change at next login
                  </span>
                  <button
                    type="button"
                    disabled={policyLoading}
                    onClick={() => handleToggleMustChange(!mustChangeFlag)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      mustChangeFlag ? 'bg-indigo-600' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        mustChangeFlag ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4 space-y-2">
                <div className="flex items-center gap-2 text-rose-800 font-semibold text-xs">
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                  Emergency Credential Revocation
                </div>
                <p className="text-xs text-rose-700">
                  If this account is suspected of compromise, initiate an immediate forced sign-out and password reset.
                </p>
              </div>
            </div>
          )}

          {/* TAB 3: AUDIT TRAIL */}
          {activeTab === 'audit' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Recent Password Events</span>
                <button
                  type="button"
                  onClick={() => void loadAuditHistory()}
                  disabled={auditLoading}
                  className="inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:underline"
                >
                  <RefreshCw className={`h-3 w-3 ${auditLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {auditLoading ? (
                <div className="py-8 text-center text-xs text-slate-400">Loading audit events...</div>
              ) : auditLogs.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">No password audit records found for this user.</div>
              ) : (
                <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-lg border border-slate-100 bg-slate-50/80 p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800">{log.action}</span>
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                            log.status === 'success'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {log.status}
                        </span>
                      </div>
                      <p className="text-slate-600 text-[11px]">{log.message}</p>
                      <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5">
                        <span>By: {log.actor_name || 'System'}</span>
                        <span>{log.created_at ? new Date(log.created_at).toLocaleString() : '—'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
