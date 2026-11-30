import React, { useEffect, useState, useCallback } from 'react';
import apiClient from '../../api';
import { Fast2SmsSettings as IFast2SmsSettings, Fast2SmsTemplate, Fast2SmsLog } from '../../types/fast2sms';
import {
  FiCheck,
  FiEye,
  FiEyeOff,
  FiRefreshCw,
  FiSend,
  FiAlertCircle,
  FiCheckCircle,
  FiClock,
  FiSmartphone,
  FiSettings,
  FiFileText,
  FiActivity,
  FiDatabase,
  FiSearch,
} from 'react-icons/fi';

export const Fast2SmsSettings: React.FC = () => {
  const [subTab, setSubTab] = useState<'config' | 'templates' | 'automation' | 'test' | 'logs'>('config');

  // Configuration state
  const [settings, setSettings] = useState<IFast2SmsSettings | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [defaultRoute, setDefaultRoute] = useState<'q' | 'dlt' | 'otp'>('q');
  const [senderId, setSenderId] = useState('RAPTOR');
  const [entityId, setEntityId] = useState('');
  const [primaryProvider, setPrimaryProvider] = useState<'fast2sms' | 'twilio'>('fast2sms');
  const [autoInvoices, setAutoInvoices] = useState(true);
  const [autoReceipts, setAutoReceipts] = useState(true);
  const [autoReminders, setAutoReminders] = useState(false);
  const [autoLowStock, setAutoLowStock] = useState(true);
  const [adminNumbers, setAdminNumbers] = useState('');

  const [savingSettings, setSavingSettings] = useState(false);
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [walletLoading, setWalletLoading] = useState(false);

  // Templates state
  const [templates, setTemplates] = useState<Record<string, Fast2SmsTemplate>>({});
  const [selectedTemplateKey, setSelectedTemplateKey] = useState('invoice_created');
  const [savingTemplates, setSavingTemplates] = useState(false);

  // Test SMS state
  const [testPhone, setTestPhone] = useState('');
  const [testRoute, setTestRoute] = useState<'q' | 'dlt' | 'otp'>('q');
  const [testMessage, setTestMessage] = useState('Hello! This is a live test SMS from RaptorERP via Fast2SMS Gateway.');
  const [testOtp, setTestOtp] = useState('482910');
  const [testDltId, setTestDltId] = useState('');
  const [testDltSender, setTestDltSender] = useState('');
  const [testDltVars, setTestDltVars] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string; request_id?: string } | null>(null);

  // Logs state
  const [logs, setLogs] = useState<Fast2SmsLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [logStatus, setLogStatus] = useState('');

  // Toast
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
    window.setTimeout(() => setToast(null), 4000);
  };

  // Load Settings & Templates
  const loadData = useCallback(async () => {
    setLoadingSettings(true);
    try {
      const res: any = await apiClient.getFast2SmsSettings();
      if (res?.data?.success && res.data.settings) {
        const s = res.data.settings as IFast2SmsSettings;
        setSettings(s);
        setDefaultRoute(s.default_route);
        setSenderId(s.sender_id || 'RAPTOR');
        setEntityId(s.entity_id || '');
        setPrimaryProvider(s.primary_provider || 'fast2sms');
        setAutoInvoices(s.auto_send_invoices);
        setAutoReceipts(s.auto_send_receipts);
        setAutoReminders(s.auto_send_reminders);
        setAutoLowStock(s.auto_low_stock_alerts);
        setAdminNumbers(s.admin_mobile_numbers || '');
      }
      if (res?.data?.templates) {
        setTemplates(res.data.templates);
      }
    } catch (e: any) {
      showToast(e?.backendMessage || e?.message || 'Failed to load Fast2SMS settings.', 'error');
    } finally {
      setLoadingSettings(false);
    }
  }, []);

  const refreshWallet = async () => {
    setWalletLoading(true);
    try {
      const res: any = await apiClient.getFast2SmsWallet();
      const payload = res?.data ?? res;
      if (payload && typeof payload.wallet === 'number') {
        setSettings((prev) => prev ? { ...prev, wallet_balance: payload.wallet, wallet_status: true } : null);
        showToast(`Wallet Balance: ₹ ${payload.wallet.toFixed(2)} credits available.`);
      } else {
        showToast(payload?.message || 'Unable to fetch wallet balance.', 'error');
      }
    } catch (e: any) {
      showToast(e?.backendMessage || e?.message || 'Wallet connection error.', 'error');
    } finally {
      setWalletLoading(false);
    }
  };

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const params: Record<string, unknown> = {};
      if (logSearch.trim()) params.search = logSearch.trim();
      if (logStatus) params.status = logStatus;

      const res: any = await apiClient.getFast2SmsLogs(params);
      const data = res?.data?.logs?.data || res?.logs?.data || [];
      setLogs(Array.isArray(data) ? data : []);
    } catch {
      setLogs([]);
    } finally {
      setLoadingLogs(false);
    }
  }, [logSearch, logStatus]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (subTab === 'logs') {
      void loadLogs();
    }
  }, [subTab, loadLogs]);

  // Save Settings
  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const payload: Record<string, unknown> = {
        default_route: defaultRoute,
        sender_id: senderId.trim(),
        entity_id: entityId.trim(),
        primary_provider: primaryProvider,
        auto_send_invoices: autoInvoices,
        auto_send_receipts: autoReceipts,
        auto_send_reminders: autoReminders,
        auto_low_stock_alerts: autoLowStock,
        admin_mobile_numbers: adminNumbers.trim(),
      };
      if (apiKeyInput.trim()) {
        payload.api_key = apiKeyInput.trim();
      }

      const res: any = await apiClient.saveFast2SmsSettings(payload);
      if (res?.data?.success) {
        showToast(res.data.message || 'Fast2SMS settings updated successfully.');
        setApiKeyInput('');
        await loadData();
      } else {
        showToast(res?.data?.message || 'Failed to save settings.', 'error');
      }
    } catch (e: any) {
      showToast(e?.backendMessage || e?.message || 'Failed to update Fast2SMS settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  // Save Templates
  const handleSaveTemplates = async () => {
    setSavingTemplates(true);
    try {
      const res: any = await apiClient.updateFast2SmsTemplates(templates);
      if (res?.data?.success) {
        showToast('SMS templates customized and saved successfully.');
        if (res.data.templates) setTemplates(res.data.templates);
      } else {
        showToast(res?.data?.message || 'Failed to update templates.', 'error');
      }
    } catch (e: any) {
      showToast(e?.backendMessage || e?.message || 'Failed to save templates.', 'error');
    } finally {
      setSavingTemplates(false);
    }
  };

  // Send Test SMS
  const handleSendTest = async () => {
    if (!testPhone.trim()) {
      showToast('Enter an Indian 10-digit mobile number.', 'error');
      return;
    }
    setSendingTest(true);
    setTestResult(null);

    try {
      const res: any = await apiClient.sendFast2SmsTest({
        phone: testPhone.trim(),
        route: testRoute,
        message: testRoute === 'q' ? testMessage : undefined,
        otp: testRoute === 'otp' ? testOtp : undefined,
        dlt_id: testRoute === 'dlt' ? testDltId : undefined,
        dlt_sender: testRoute === 'dlt' ? testDltSender : undefined,
        dlt_vars: testRoute === 'dlt' ? testDltVars : undefined,
      });

      const data = res?.data ?? res;
      if (data?.success) {
        setTestResult({
          success: true,
          message: data.message || 'Live SMS dispatched successfully.',
          request_id: data.request_id,
        });
        showToast('SMS sent successfully via Fast2SMS!');
        void refreshWallet();
      } else {
        setTestResult({
          success: false,
          message: data?.message || 'Fast2SMS rejected the dispatch request.',
        });
        showToast(data?.message || 'Dispatch failed.', 'error');
      }
    } catch (e: any) {
      const msg = e?.backendMessage || e?.message || 'Error communicating with Fast2SMS.';
      setTestResult({ success: false, message: msg });
      showToast(msg, 'error');
    } finally {
      setSendingTest(false);
    }
  };

  const activeTemplate = templates[selectedTemplateKey];

  return (
    <div className="space-y-6">
      {/* Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-5 top-5 z-50 flex items-center gap-2 rounded-2xl px-5 py-3 text-xs font-semibold shadow-2xl transition-all ${
            toast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
          }`}
        >
          {toast.type === 'success' ? <FiCheckCircle size={16} /> : <FiAlertCircle size={16} />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Main Header Card */}
      <div className="rounded-3xl bg-slate-950 px-6 py-6 shadow-xl sm:px-8">
        <div className="flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-400" />
              India SMS Gateway Integration
            </div>
            <h2 className="flex items-center gap-3 text-2xl font-bold tracking-tight text-white md:text-3xl">
              <FiSmartphone className="text-cyan-400" />
              Fast2SMS Gateway
              <span className="ml-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-cyan-200">
                Bulk V2 API
              </span>
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Full control, DLT / Quick / OTP routes, customizable templates, and automated transaction alerts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Wallet Balance Badge */}
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/5 px-4 py-2.5 backdrop-blur-sm">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Wallet Credits</p>
                <p className="text-base font-bold text-emerald-400">
                  {settings?.wallet_balance !== null && settings?.wallet_balance !== undefined
                    ? `₹ ${Number(settings.wallet_balance).toFixed(2)}`
                    : 'Not Checked'}
                </p>
              </div>
              <button
                type="button"
                onClick={refreshWallet}
                disabled={walletLoading}
                className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white"
                title="Refresh Wallet Balance"
              >
                <FiRefreshCw className={walletLoading ? 'animate-spin' : ''} size={15} />
              </button>
            </div>

            <button
              type="button"
              onClick={handleSaveSettings}
              disabled={savingSettings || loadingSettings}
              className="flex items-center gap-2 rounded-xl bg-cyan-400 px-5 py-2.5 text-xs font-semibold text-slate-950 shadow-md shadow-cyan-500/20 hover:bg-cyan-300 disabled:opacity-60"
            >
              {savingSettings ? <FiRefreshCw className="animate-spin" size={14} /> : <FiCheck size={14} />}
              Save Configuration
            </button>
          </div>
        </div>

        {/* Sub-Tabs Navigation */}
        <div className="mt-6 flex overflow-x-auto border-t border-slate-800 pt-4">
          <div className="flex min-w-max gap-1.5">
            {[
              { id: 'config', label: 'Gateway Setup', icon: FiSettings },
              { id: 'templates', label: 'Message Templates', icon: FiFileText },
              { id: 'automation', label: 'Trigger Automations', icon: FiActivity },
              { id: 'test', label: 'Live Test Console', icon: FiSend },
              { id: 'logs', label: 'SMS Outbox & Logs', icon: FiDatabase },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id as any)}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
                    active
                      ? 'bg-cyan-500 text-slate-950 shadow-md'
                      : 'text-slate-400 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon size={14} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 1. CONFIGURATION TAB */}
      {subTab === 'config' && (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Main Credentials Card */}
          <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-800 dark:text-white">
              <FiSettings className="text-cyan-600" />
              Fast2SMS API Credentials &amp; Default Route
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Your API key is encrypted at rest using AES-256 and never leaked to unauthenticated users.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Fast2SMS Authorization API Key
                  </label>
                  {settings?.api_key_masked && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      Saved: {settings.api_key_masked}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={settings?.is_configured ? 'Paste new key to update, or leave blank to keep current' : 'Paste Fast2SMS API key (e.g. jf84hf...)'}
                    autoComplete="new-password"
                    data-lpignore="true"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 pr-10 font-mono text-xs outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showApiKey ? <FiEyeOff size={15} /> : <FiEye size={15} />}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Obtain your key from your{' '}
                  <a href="https://www.fast2sms.com/dashboard/dev-api" target="_blank" rel="noopener noreferrer" className="font-semibold text-cyan-600 underline">
                    Fast2SMS Dev API Dashboard
                  </a>
                  .
                </p>
              </div>

              {/* Route Selector */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Default SMS Route
                </label>
                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    { id: 'q', title: 'Quick SMS (q)', desc: 'Transactional message body without prior template registration.' },
                    { id: 'dlt', title: 'DLT SMS (dlt)', desc: 'DLT compliance with approved Sender ID & Template ID.' },
                    { id: 'otp', title: 'OTP Route (otp)', desc: 'Fastest delivery route dedicated to numerical OTP codes.' },
                  ].map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setDefaultRoute(r.id as any)}
                      className={`rounded-2xl border p-4 text-left transition-all ${
                        defaultRoute === r.id
                          ? 'border-cyan-500 bg-cyan-50/50 ring-2 ring-cyan-200 dark:border-cyan-500 dark:bg-cyan-950/20'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50'
                      }`}
                    >
                      <p className="text-xs font-bold text-slate-800 dark:text-white">{r.title}</p>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{r.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* DLT Sender ID & Entity ID */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    DLT Sender ID (6 Characters)
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    value={senderId}
                    onChange={(e) => setSenderId(e.target.value.toUpperCase())}
                    placeholder="RAPTOR"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs uppercase outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">6-character approved sender header (e.g. RAPTOR, NIXAER).</p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    DLT Principal Entity ID (PE ID)
                  </label>
                  <input
                    type="text"
                    value={entityId}
                    onChange={(e) => setEntityId(e.target.value)}
                    placeholder="1201159123456789012"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">Registered entity ID from Airtel, Jio, or Vil DLT portal.</p>
                </div>
              </div>

              {/* Primary Provider Toggle */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <span className="text-xs font-bold text-slate-800 dark:text-white">Primary SMS Gateway</span>
                    <p className="text-[11px] text-slate-500">
                      When ERP triggers system notifications via SMS, select which gateway dispatches by default.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPrimaryProvider('fast2sms')}
                      className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                        primaryProvider === 'fast2sms'
                          ? 'bg-cyan-600 text-white shadow-sm'
                          : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      Fast2SMS (Recommended)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrimaryProvider('twilio')}
                      className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                        primaryProvider === 'twilio'
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      Twilio SMS
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Side Info & Status Card */}
          <div className="space-y-4">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h4 className="text-sm font-bold text-slate-800 dark:text-white">Provider Status</h4>
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
                  <span className="text-xs text-slate-500">API Key</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${settings?.is_configured ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                    {settings?.is_configured ? 'Configured' : 'Missing'}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
                  <span className="text-xs text-slate-500">Wallet</span>
                  <span className="text-xs font-bold text-emerald-600">
                    {settings?.wallet_balance !== null ? `₹ ${Number(settings?.wallet_balance).toFixed(2)}` : 'N/A'}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
                  <span className="text-xs text-slate-500">Active Route</span>
                  <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-mono uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {defaultRoute}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">Primary Channel</span>
                  <span className="text-xs font-semibold capitalize text-slate-700 dark:text-slate-300">
                    {primaryProvider}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-cyan-100 bg-cyan-50/60 p-6 dark:border-cyan-900/40 dark:bg-cyan-950/20">
              <p className="text-xs font-bold text-cyan-900 dark:text-cyan-200">DLT &amp; Indian Regulations</p>
              <p className="mt-1 text-xs leading-5 text-cyan-800/80 dark:text-cyan-300/80">
                For commercial traffic in India, TRAI mandates DLT registration. Quick SMS (<code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[10px]">route=q</code>) is available for immediate setup, while DLT (<code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[10px]">route=dlt</code>) ensures standard whitelisted delivery.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 2. TEMPLATES TAB */}
      {subTab === 'templates' && (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Template List Selector */}
          <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">ERP Event Templates</h4>
            <div className="mt-3 space-y-2">
              {Object.entries(templates).map(([key, tpl]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedTemplateKey(key)}
                  className={`w-full rounded-2xl p-3.5 text-left transition ${
                    selectedTemplateKey === key
                      ? 'border border-cyan-500 bg-cyan-50/70 ring-2 ring-cyan-200 dark:border-cyan-500 dark:bg-cyan-950/30'
                      : 'border border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-slate-800 dark:text-white">{tpl.name}</p>
                    <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9px] font-mono uppercase text-slate-700 dark:bg-slate-700 dark:text-slate-300">
                      {tpl.route}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-1 text-[11px] text-slate-500">{tpl.description}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Template Editor */}
          {activeTemplate && (
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-base font-bold text-slate-800 dark:text-white">{activeTemplate.name}</h3>
                  <p className="text-xs text-slate-500">{activeTemplate.description}</p>
                </div>
                <button
                  type="button"
                  onClick={handleSaveTemplates}
                  disabled={savingTemplates}
                  className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-60 dark:bg-cyan-500 dark:text-slate-950"
                >
                  {savingTemplates ? <FiRefreshCw className="animate-spin" size={13} /> : <FiCheck size={13} />}
                  Save All Templates
                </button>
              </div>

              <div className="mt-5 space-y-4">
                {/* Variable Tag Inserters */}
                <div>
                  <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Available Dynamic Variables (Click to copy/insert)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {activeTemplate.variables.map((variable) => (
                      <button
                        key={variable}
                        type="button"
                        onClick={() => {
                          const updated = { ...templates };
                          updated[selectedTemplateKey] = {
                            ...activeTemplate,
                            body: activeTemplate.body + ' ' + variable,
                          };
                          setTemplates(updated);
                        }}
                        className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-700 hover:bg-cyan-100 hover:text-cyan-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        + {variable}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Message Body Editor */}
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Message Content (SMS Text)
                    </label>
                    <span className="text-[11px] text-slate-400">
                      {activeTemplate.body.length} chars (approx {Math.ceil(activeTemplate.body.length / 160)} SMS)
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    value={activeTemplate.body}
                    onChange={(e) => {
                      const updated = { ...templates };
                      updated[selectedTemplateKey] = {
                        ...activeTemplate,
                        body: e.target.value,
                      };
                      setTemplates(updated);
                    }}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                {/* DLT Template ID and Sender for DLT users */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      DLT Template ID (Optional for DLT route)
                    </label>
                    <input
                      type="text"
                      value={activeTemplate.dlt_id || ''}
                      onChange={(e) => {
                        const updated = { ...templates };
                        updated[selectedTemplateKey] = {
                          ...activeTemplate,
                          dlt_id: e.target.value,
                        };
                        setTemplates(updated);
                      }}
                      placeholder="e.g. 1207161234567890123"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      DLT Sender ID (6 Characters)
                    </label>
                    <input
                      type="text"
                      maxLength={10}
                      value={activeTemplate.dlt_sender || 'RAPTOR'}
                      onChange={(e) => {
                        const updated = { ...templates };
                        updated[selectedTemplateKey] = {
                          ...activeTemplate,
                          dlt_sender: e.target.value.toUpperCase(),
                        };
                        setTemplates(updated);
                      }}
                      placeholder="RAPTOR"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs uppercase outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                {/* Live Preview Box */}
                <div className="rounded-2xl border border-slate-200 bg-slate-100/70 p-4 dark:border-slate-700 dark:bg-slate-800/40">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Live Customer Mobile Preview</p>
                  <div className="mt-2.5 max-w-sm rounded-2xl bg-white p-3.5 shadow-md dark:bg-slate-900">
                    <p className="text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                      {activeTemplate.body
                        .replace('{customer_name}', 'Rahul Sharma')
                        .replace('{invoice_number}', 'INV-2026-088')
                        .replace('{amount}', '4,500.00')
                        .replace('{due_date}', '15-12-2026')
                        .replace('{balance}', '4,500.00')
                        .replace('{order_number}', 'ORD-9021')
                        .replace('{product_name}', 'Standard Hydraulic Valve')
                        .replace('{current_stock}', '4')
                        .replace('{company_name}', 'RaptorERP Demo Corp')
                        .replace('{otp}', '591028')}
                    </p>
                    <span className="mt-2 block text-right text-[10px] text-slate-400">Delivered · Fast2SMS</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. AUTOMATION TAB */}
      {subTab === 'automation' && (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-base font-bold text-slate-800 dark:text-white">SMS Notification Triggers</h3>
              <p className="text-xs text-slate-500">Automatically dispatch SMS notifications when business events occur.</p>
            </div>
            <button
              type="button"
              onClick={handleSaveSettings}
              disabled={savingSettings}
              className="rounded-xl bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
            >
              Save Automation Rules
            </button>
          </div>

          <div className="mt-6 space-y-4">
            {[
              {
                id: 'invoices',
                title: 'Auto-send SMS on Invoice Finalized',
                desc: 'Dispatches invoice summary, amount, due date to the customer upon invoice generation.',
                checked: autoInvoices,
                setter: setAutoInvoices,
              },
              {
                id: 'receipts',
                title: 'Auto-send SMS on Payment Recorded',
                desc: 'Dispatches instant payment confirmation and updated customer balance upon receiving payment.',
                checked: autoReceipts,
                setter: setAutoReceipts,
              },
              {
                id: 'reminders',
                title: 'Daily Automated Due Reminders',
                desc: 'Dispatches gentle balance settlement reminders to customers with overdue balances.',
                checked: autoReminders,
                setter: setAutoReminders,
              },
              {
                id: 'low_stock',
                title: 'Low Stock Alerts to Admin Mobiles',
                desc: 'Alerts warehouse manager or store admin when product inventory falls below reorder points.',
                checked: autoLowStock,
                setter: setAutoLowStock,
              },
            ].map((item) => (
              <label
                key={item.id}
                className="flex cursor-pointer items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 transition hover:bg-slate-100/70 dark:border-slate-700 dark:bg-slate-800/50"
              >
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-white">{item.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{item.desc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => item.setter(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
                />
              </label>
            ))}

            {/* Admin Mobiles Input */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
              <label className="mb-1 block text-xs font-bold text-slate-800 dark:text-white">
                Admin Mobile Numbers for Alert Dispatches
              </label>
              <input
                type="text"
                value={adminNumbers}
                onChange={(e) => setAdminNumbers(e.target.value)}
                placeholder="e.g. 9876543210, 9123456789 (comma-separated 10-digit numbers)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Low stock alerts, daily closing balance, and system warnings will be dispatched to these numbers.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 4. LIVE TEST CONSOLE */}
      {subTab === 'test' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-800 dark:text-white">
              <FiSend className="text-cyan-600" />
              Live SMS Dispatch Console
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Send an instant real SMS to test numbers through your configured Fast2SMS gateway.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Recipient Indian Mobile Number
                </label>
                <div className="flex">
                  <span className="flex items-center rounded-l-xl border border-r-0 border-slate-200 bg-slate-100 px-3 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                    +91
                  </span>
                  <input
                    type="text"
                    maxLength={14}
                    value={testPhone}
                    onChange={(e) => setTestPhone(e.target.value)}
                    placeholder="9876543210"
                    className="w-full rounded-r-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Select Dispatch Route
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['q', 'dlt', 'otp'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setTestRoute(r)}
                      className={`rounded-xl border py-2 text-xs font-semibold uppercase transition ${
                        testRoute === r
                          ? 'border-cyan-500 bg-cyan-50 text-cyan-800 ring-2 ring-cyan-200 dark:border-cyan-500 dark:bg-cyan-950 dark:text-cyan-200'
                          : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {r === 'q' ? 'Quick SMS' : r === 'dlt' ? 'DLT SMS' : 'OTP SMS'}
                    </button>
                  ))}
                </div>
              </div>

              {testRoute === 'q' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Message Body
                  </label>
                  <textarea
                    rows={3}
                    value={testMessage}
                    onChange={(e) => setTestMessage(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              )}

              {testRoute === 'otp' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    OTP Code (Numeric / Alphanumeric)
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    value={testOtp}
                    onChange={(e) => setTestOtp(e.target.value)}
                    placeholder="482910"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              )}

              {testRoute === 'dlt' && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      DLT Template ID
                    </label>
                    <input
                      type="text"
                      value={testDltId}
                      onChange={(e) => setTestDltId(e.target.value)}
                      placeholder="120716..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      DLT Variables (Pipe separated: Var1|Var2)
                    </label>
                    <input
                      type="text"
                      value={testDltVars}
                      onChange={(e) => setTestDltVars(e.target.value)}
                      placeholder="Rahul|5000"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleSendTest}
                disabled={sendingTest}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 py-3 text-xs font-bold text-slate-950 shadow-md shadow-cyan-500/20 hover:bg-cyan-400 disabled:opacity-60"
              >
                {sendingTest ? <FiRefreshCw className="animate-spin" size={15} /> : <FiSend size={15} />}
                Send Real Test SMS
              </button>
            </div>
          </div>

          {/* Test Feedback Result */}
          <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h4 className="text-sm font-bold text-slate-800 dark:text-white">API Dispatch Telemetry</h4>
            {testResult ? (
              <div
                className={`mt-4 rounded-2xl border p-4 ${
                  testResult.success
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-emerald-300'
                    : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/40 dark:bg-rose-950/20 dark:text-rose-300'
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  {testResult.success ? <FiCheckCircle size={18} /> : <FiAlertCircle size={18} />}
                  <span>{testResult.success ? 'Dispatch Successful' : 'Dispatch Failed'}</span>
                </div>
                <p className="mt-2 text-xs">{testResult.message}</p>
                {testResult.request_id && (
                  <div className="mt-3 rounded-xl bg-white/70 p-2.5 font-mono text-xs dark:bg-slate-900">
                    Fast2SMS Request ID: <strong>{testResult.request_id}</strong>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-8 text-center text-xs text-slate-400">
                <FiSend className="mx-auto mb-2 text-slate-300 dark:text-slate-600" size={32} />
                <p>Fill recipient mobile and click "Send Real Test SMS" to inspect live delivery telemetry.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. SMS OUTBOX & LOGS */}
      {subTab === 'logs' && (
        <div className="rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-100 p-5 dark:border-slate-800 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-base font-bold text-slate-800 dark:text-white">Outgoing SMS Ledger</h3>
              <p className="text-xs text-slate-500">Historical delivery log of all dispatched SMS messages.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Search recipient / ID..."
                  className="rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <select
                value={logStatus}
                onChange={(e) => setLogStatus(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">All Statuses</option>
                <option value="sent">Sent</option>
                <option value="failed">Failed</option>
                <option value="queued">Queued</option>
              </select>
              <button
                type="button"
                onClick={loadLogs}
                disabled={loadingLogs}
                className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                title="Refresh logs"
              >
                <FiRefreshCw className={loadingLogs ? 'animate-spin' : ''} size={14} />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <tr>
                  <th className="px-5 py-3.5">Recipient</th>
                  <th className="px-5 py-3.5">Provider</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Request / Msg ID</th>
                  <th className="px-5 py-3.5">Dispatched At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                      {loadingLogs ? 'Loading SMS logs…' : 'No outgoing SMS logs found.'}
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="px-5 py-3 font-mono font-medium text-slate-800 dark:text-white">
                        {log.recipient}
                      </td>
                      <td className="px-5 py-3 uppercase text-slate-600 dark:text-slate-400">
                        {log.provider || 'fast2sms'}
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            log.status === 'sent'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : log.status === 'failed'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {log.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-mono text-[11px] text-slate-500">
                        {log.provider_message_id || '—'}
                      </td>
                      <td className="px-5 py-3 text-slate-400">
                        {log.sent_at ? new Date(log.sent_at).toLocaleString() : new Date(log.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
export default Fast2SmsSettings;
