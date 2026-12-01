import React, { useEffect, useState, useCallback } from 'react';
import apiClient from '../../api';
import {
  WhatsAppAccount,
  WhatsAppMessage,
  WhatsAppSettings,
  WhatsAppStats,
} from '../../types/whatsapp';
import {
  FiCheck,
  FiCopy,
  FiEye,
  FiEyeOff,
  FiRefreshCw,
  FiAlertTriangle,
  FiSmartphone,
  FiSend,
  FiPlus,
  FiTrash2,
  FiRadio,
  FiPower,
  FiCheckCircle,
  FiXCircle,
  FiClock,
  FiSearch,
  FiExternalLink,
  FiSettings,
  FiLifeBuoy,
  FiShield,
  FiPhone,
  FiX,
  FiUsers,
} from 'react-icons/fi';

const normalizePhoneToken = (raw: string): string => {
  const clean = raw.replace(/[^0-9]/g, '');
  if (clean.length === 10) return `91${clean}`;
  if (clean.length === 11 && clean.startsWith('0')) return `91${clean.slice(1)}`;
  return clean;
};

const parsePhoneList = (input: string): string[] => {
  const parts = input.split(/[\r\n,;]+/).map((p) => p.trim()).filter(Boolean);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of parts) {
    const clean = normalizePhoneToken(part);
    if (clean.length >= 7 && clean.length <= 15 && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
};

export const WhatsAppIntegrationSettings: React.FC = () => {
  const [subTab, setSubTab] = useState<'overview' | 'accounts' | 'automations' | 'outbox'>('overview');

  // Sync Accounts Handler
  const [syncingAccounts, setSyncingAccounts] = useState(false);
  const handleSyncAccounts = async () => {
    setSyncingAccounts(true);
    try {
      const res = await apiClient.syncWhatsAppAccounts();
      if (res.data?.success) {
        showToast(res.data.message || 'Accounts synchronized with Wuapi successfully.');
        await loadAccounts();
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to sync accounts';
      showToast(msg, 'error');
    } finally {
      setSyncingAccounts(false);
    }
  };

  // Settings State
  const [settings, setSettings] = useState<WhatsAppSettings | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [webhookSecretInput, setWebhookSecretInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [showWebhookSecret, setShowWebhookSecret] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyStatus, setVerifyStatus] = useState<{ success: boolean; message: string } | null>(null);

  // Accounts State
  const [accounts, setAccounts] = useState<WhatsAppAccount[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [showAddAccountModal, setShowAddAccountModal] = useState(false);
  const [newAccountName, setNewAccountName] = useState('');
  const [newAccountCountry, setNewAccountCountry] = useState('IN');
  const [newAccountCity, setNewAccountCity] = useState('mumbai');
  const [creatingAccount, setCreatingAccount] = useState(false);

  // QR & Pairing Modal State
  const [activeAccountForConnect, setActiveAccountForConnect] = useState<WhatsAppAccount | null>(null);
  const [pairingPhoneInput, setPairingPhoneInput] = useState('');
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [requestingPairing, setRequestingPairing] = useState(false);
  const [qrPollingInterval, setQrPollingInterval] = useState<number | null>(null);

  // Outbox & Stats State
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [stats, setStats] = useState<WhatsAppStats | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [outboxStatusFilter, setOutboxStatusFilter] = useState('');
  const [outboxCategoryFilter, setOutboxCategoryFilter] = useState('');
  const [outboxSearch, setOutboxSearch] = useState('');
  const [retryingId, setRetryingId] = useState<number | null>(null);

  // Quick Send Modal
  const [showQuickSendModal, setShowQuickSendModal] = useState(false);
  const [quickSendPhone, setQuickSendPhone] = useState('');
  const [quickSendNumbers, setQuickSendNumbers] = useState<string[]>([]);
  const [quickSendText, setQuickSendText] = useState('');
  const [quickSending, setQuickSending] = useState(false);
  const [quickSendResults, setQuickSendResults] = useState<Array<{ phone: string; status: string; error?: string | null }> | null>(null);

  // Daily Executive Business Briefing Multi-Number State
  const [adminNumbersList, setAdminNumbersList] = useState<string[]>([]);
  const [newAdminPhone, setNewAdminPhone] = useState('');
  const [sendingAdminDigest, setSendingAdminDigest] = useState(false);
  const [adminDigestResult, setAdminDigestResult] = useState<{
    dispatched: number;
    failed: number;
    recipients: number;
    results?: Array<{ phone: string; status: string; error?: string | null }>;
  } | null>(null);

  // Copied indicator
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Convert to Support Ticket Modal State
  const [ticketModalMsg, setTicketModalMsg] = useState<WhatsAppMessage | null>(null);
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] = useState('general');
  const [ticketPriority, setTicketPriority] = useState('medium');
  const [convertingTicket, setConvertingTicket] = useState(false);
  const [convertedTicketNumber, setConvertedTicketNumber] = useState<string | null>(null);
  const [convertedTicketId, setConvertedTicketId] = useState<number | null>(null);
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // Load Settings
  const loadSettings = useCallback(async () => {
    try {
      const res = await apiClient.getWhatsAppSettings();
      if (res.data?.success && res.data.settings) {
        const s = res.data.settings;
        setSettings(s);
        const parsedAdmins = Array.isArray(s.admin_numbers_list)
          ? s.admin_numbers_list
          : parsePhoneList(s.admin_numbers || '');
        setAdminNumbersList(parsedAdmins);
        if (s.api_key_masked || s.api_key) {
          setApiKeyInput(s.api_key_masked || s.api_key || '');
        }
        if (s.webhook_secret_masked || s.webhook_secret) {
          setWebhookSecretInput(s.webhook_secret_masked || s.webhook_secret || '');
        }
      }
    } catch (e: unknown) {
      console.error('Failed to load WhatsApp settings', e);
    }
  }, []);

  // Load Accounts
  const loadAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    try {
      const res = await apiClient.getWhatsAppAccounts();
      if (res.data?.success && Array.isArray(res.data.accounts)) {
        setAccounts(res.data.accounts);
      }
    } catch (e: unknown) {
      console.error('Failed to load WhatsApp accounts', e);
    } finally {
      setLoadingAccounts(false);
    }
  }, []);

  // Load Outbox & Stats
  const loadOutbox = useCallback(async () => {
    setLoadingMessages(true);
    try {
      const [msgRes, statsRes] = await Promise.all([
        apiClient.getWhatsAppMessages({
          status: outboxStatusFilter || undefined,
          category: outboxCategoryFilter || undefined,
          search: outboxSearch || undefined,
          per_page: 25,
        }),
        apiClient.getWhatsAppMessageStats(),
      ]);

      if (msgRes.data?.success && msgRes.data.messages?.data) {
        setMessages(msgRes.data.messages.data);
      }
      if (statsRes.data?.success && statsRes.data.stats) {
        setStats(statsRes.data.stats);
      }
    } catch (e: unknown) {
      console.error('Failed to load WhatsApp outbox', e);
    } finally {
      setLoadingMessages(false);
    }
  }, [outboxStatusFilter, outboxCategoryFilter, outboxSearch]);

  useEffect(() => {
    loadSettings();
    loadAccounts();
    loadOutbox();
  }, [loadSettings, loadAccounts, loadOutbox]);

  // Clean up QR polling on unmount
  useEffect(() => {
    return () => {
      if (qrPollingInterval) clearInterval(qrPollingInterval);
    };
  }, [qrPollingInterval]);

  // Save Settings Handler
  // Clear Saved Credentials
  const handleClearCredentials = async () => {
    if (!window.confirm('Are you sure you want to remove and unsave stored Wuapi API credentials?')) {
      return;
    }
    setSavingSettings(true);
    try {
      const res = await apiClient.saveWhatsAppSettings({ clear_credentials: true });
      if (res.data?.success) {
        showToast('API credentials removed successfully.');
        setApiKeyInput('');
        setWebhookSecretInput('');
        await loadSettings();
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to clear credentials';
      showToast(msg, 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveSettings = async (overrides: Partial<WhatsAppSettings> = {}) => {
    setSavingSettings(true);
    try {
      const trimmedKey = apiKeyInput.trim();
      const trimmedSecret = webhookSecretInput.trim();
      const nextAdminList = overrides.admin_numbers_list
        ?? (typeof overrides.admin_numbers === 'string'
          ? parsePhoneList(overrides.admin_numbers)
          : adminNumbersList);

      const payload: Record<string, unknown> = {
        api_key: (trimmedKey && !trimmedKey.includes('•')) ? trimmedKey : undefined,
        webhook_secret: (trimmedSecret && !trimmedSecret.includes('•')) ? trimmedSecret : undefined,
        emergency_stop: overrides.emergency_stop ?? settings?.emergency_stop ?? false,
        auto_send_invoices: overrides.auto_send_invoices ?? settings?.auto_send_invoices ?? false,
        auto_send_reminders: overrides.auto_send_reminders ?? settings?.auto_send_reminders ?? false,
        auto_send_receipts: overrides.auto_send_receipts ?? settings?.auto_send_receipts ?? false,
        auto_admin_summary: overrides.auto_admin_summary ?? settings?.auto_admin_summary ?? false,
        admin_numbers: nextAdminList.join(', '),
        admin_numbers_list: nextAdminList,
        reminder_min_amount: overrides.reminder_min_amount ?? settings?.reminder_min_amount ?? 100,
        proxy_country: overrides.proxy_country ?? settings?.proxy_country ?? 'IN',
        proxy_city: overrides.proxy_city ?? settings?.proxy_city ?? 'mumbai',
      };

      const res = await apiClient.saveWhatsAppSettings(payload);
      if (res.data?.success) {
        showToast('WhatsApp configuration saved successfully.');
        setApiKeyInput('');
        setWebhookSecretInput('');
        await loadSettings();
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to save settings';
      showToast(msg, 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  // Verify Connection
  const handleVerify = async () => {
    setVerifying(true);
    setVerifyStatus(null);
    try {
      const keyToTest = apiKeyInput.trim() || undefined;
      const res = await apiClient.verifyWhatsAppConnection(keyToTest);
      if (res.data?.success) {
        setVerifyStatus({ success: true, message: 'Connection verified with Wuapi API.' });
        showToast('Wuapi connection verified!');
      } else {
        setVerifyStatus({ success: false, message: res.data?.message || 'Verification failed.' });
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Connection verification failed.';
      setVerifyStatus({ success: false, message: msg });
      showToast(msg, 'error');
    } finally {
      setVerifying(false);
    }
  };

  // Create Account
  const handleCreateAccount = async () => {
    if (!newAccountName.trim()) {
      showToast('Please provide an account name.', 'error');
      return;
    }
    setCreatingAccount(true);
    try {
      const res = await apiClient.createWhatsAppAccount({
        name: newAccountName.trim(),
        proxy_country: newAccountCountry,
        proxy_city: newAccountCity,
      });

      if (res.data?.success && res.data.account) {
        showToast('WhatsApp account created! Connect your device.');
        setShowAddAccountModal(false);
        setNewAccountName('');
        await loadAccounts();
        openConnectModal(res.data.account);
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to create account.';
      showToast(msg, 'error');
    } finally {
      setCreatingAccount(false);
    }
  };

  // Open Connect / QR / Pairing Modal
  const openConnectModal = (account: WhatsAppAccount) => {
    setActiveAccountForConnect(account);
    setPairingCode(account.pairing_code || null);

    // Start polling status
    if (qrPollingInterval) clearInterval(qrPollingInterval);
    const interval = window.setInterval(async () => {
      try {
        const res = await apiClient.getWhatsAppAccountStatus(account.account_id);
        if (res.data?.success && res.data.account) {
          const updated = res.data.account;
          setActiveAccountForConnect(updated);
          if (updated.status === 'ready') {
            showToast(`Account "${updated.name}" is now connected!`);
            clearInterval(interval);
            setQrPollingInterval(null);
            loadAccounts();
          }
        }
      } catch (err) {
        console.error('Polling error', err);
      }
    }, 4000);
    setQrPollingInterval(interval);
  };

  const closeConnectModal = () => {
    if (qrPollingInterval) {
      clearInterval(qrPollingInterval);
      setQrPollingInterval(null);
    }
    setActiveAccountForConnect(null);
    setPairingCode(null);
    loadAccounts();
  };

  // Request Pairing Code
  const handleRequestPairingCode = async () => {
    if (!activeAccountForConnect || !pairingPhoneInput.trim()) {
      showToast('Please enter your WhatsApp mobile number.', 'error');
      return;
    }
    setRequestingPairing(true);
    try {
      const res = await apiClient.requestWhatsAppPairingCode(
        activeAccountForConnect.account_id,
        pairingPhoneInput.trim()
      );
      if (res.data?.success && res.data.pairing_code) {
        setPairingCode(res.data.pairing_code);
        showToast('Pairing code generated!');
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to generate pairing code.';
      showToast(msg, 'error');
    } finally {
      setRequestingPairing(false);
    }
  };

  // Daily Executive Business Briefing Multi-Number Handlers
  const handleAddAdminNumbers = async () => {
    const incoming = parsePhoneList(newAdminPhone);
    if (incoming.length === 0) {
      showToast('Please enter a valid 10-15 digit WhatsApp phone number.', 'error');
      return;
    }
    const merged = Array.from(new Set([...adminNumbersList, ...incoming]));
    setAdminNumbersList(merged);
    setNewAdminPhone('');
    await handleSaveSettings({
      admin_numbers_list: merged,
      admin_numbers: merged.join(', '),
    });
  };

  const handleRemoveAdminNumber = async (phoneToRemove: string) => {
    const updated = adminNumbersList.filter((num) => num !== phoneToRemove);
    setAdminNumbersList(updated);
    await handleSaveSettings({
      admin_numbers_list: updated,
      admin_numbers: updated.join(', '),
    });
  };

  const handleClearAdminNumbers = async () => {
    setAdminNumbersList([]);
    setAdminDigestResult(null);
    await handleSaveSettings({
      admin_numbers_list: [],
      admin_numbers: '',
    });
  };

  const handleBroadcastAdminSummary = async () => {
    const pending = parsePhoneList(newAdminPhone);
    const combined = Array.from(new Set([...adminNumbersList, ...pending]));

    if (combined.length === 0) {
      showToast('Please add at least one WhatsApp phone number for the executive briefing.', 'error');
      return;
    }

    setSendingAdminDigest(true);
    setAdminDigestResult(null);
    try {
      if (pending.length > 0) {
        setAdminNumbersList(combined);
        setNewAdminPhone('');
        await handleSaveSettings({
          admin_numbers_list: combined,
          admin_numbers: combined.join(', '),
        });
      }

      const res = await apiClient.broadcastWhatsAppAdminSummary({
        phone_numbers: combined,
      });
      if (res.data?.data) {
        setAdminDigestResult(res.data.data);
      }
      showToast(res.data?.message || `Executive briefing sent to ${combined.length} recipient(s)!`);
      loadOutbox();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Broadcast failed';
      showToast(msg, 'error');
    } finally {
      setSendingAdminDigest(false);
    }
  };

  // Quick Send Multi-Number Handlers
  const handleAddQuickSendNumbers = () => {
    const incoming = parsePhoneList(quickSendPhone);
    if (incoming.length === 0) {
      showToast('Please enter valid phone number(s) (e.g. 9876543210 or 919876543210).', 'error');
      return;
    }
    setQuickSendNumbers((prev) => Array.from(new Set([...prev, ...incoming])));
    setQuickSendPhone('');
  };

  const handleRemoveQuickSendNumber = (phoneToRemove: string) => {
    setQuickSendNumbers((prev) => prev.filter((num) => num !== phoneToRemove));
  };

  const handleUseBriefingNumbersForQuickSend = () => {
    if (adminNumbersList.length === 0) {
      showToast('No executive briefing numbers configured yet.', 'error');
      return;
    }
    setQuickSendNumbers((prev) => Array.from(new Set([...prev, ...adminNumbersList])));
  };

  // Quick Send
  const handleQuickSend = async () => {
    const pending = parsePhoneList(quickSendPhone);
    const targets = Array.from(new Set([...quickSendNumbers, ...pending]));

    if (targets.length === 0) {
      showToast('Please enter or add at least one valid phone number.', 'error');
      return;
    }
    if (!quickSendText.trim()) {
      showToast('Please enter a message.', 'error');
      return;
    }
    setQuickSending(true);
    setQuickSendResults(null);
    try {
      const res = await apiClient.sendWhatsAppManualMessage({
        to_numbers: targets,
        text: quickSendText.trim(),
      });
      if (res.data?.success) {
        showToast(res.data?.message || `Message sent to ${targets.length} recipient(s)!`);
        if (Array.isArray(res.data?.results) && (res.data?.failed ?? 0) > 0) {
          setQuickSendResults(res.data.results);
        } else {
          setShowQuickSendModal(false);
          setQuickSendPhone('');
          setQuickSendNumbers([]);
          setQuickSendText('');
          setQuickSendResults(null);
        }
        loadOutbox();
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to send message.';
      showToast(msg, 'error');
    } finally {
      setQuickSending(false);
    }
  };

  const handleOpenTicketModal = (msg: WhatsAppMessage) => {
    setTicketModalMsg(msg);
    const snippet = (msg.text || '').slice(0, 50).trim();
    setTicketSubject(snippet ? ('WhatsApp: ' + snippet) : ('Inquiry from +' + msg.to_number));
    setTicketCategory('general');
    setTicketPriority('medium');
    setConvertedTicketNumber(null);
    setConvertedTicketId(null);
  };

  const handleConvertTicketSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketModalMsg || !ticketSubject.trim()) return;

    try {
      setConvertingTicket(true);
      const res: any = await apiClient.convertWhatsAppToTicket({
        whatsapp_message_id: ticketModalMsg.id,
        subject: ticketSubject.trim(),
        category: ticketCategory,
        priority: ticketPriority,
      });

      if (res.data) {
        setConvertedTicketNumber(res.data.ticket_number);
        setConvertedTicketId(res.data.id);
        showToast('Ticket created successfully!');
      }
    } catch (err: any) {
      showToast(err?.response?.data?.message || err?.message || 'Failed to create ticket', 'error');
    } finally {
      setConvertingTicket(false);
    }
  };

  // Retry message
  const handleRetry = async (msgId: number) => {
    setRetryingId(msgId);
    try {
      const res = await apiClient.retryWhatsAppMessage(msgId);
      if (res.data?.success) {
        showToast('Message queued for retry.');
        loadOutbox();
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Retry failed.';
      showToast(msg, 'error');
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed top-5 right-5 z-50 flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-2xl transition-all ${
            toastMessage.type === 'success'
              ? 'bg-emerald-600 text-white'
              : 'bg-rose-600 text-white'
          }`}
        >
          {toastMessage.type === 'success' ? <FiCheckCircle size={18} /> : <FiAlertTriangle size={18} />}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Emergency Stop Banner */}
      {settings?.emergency_stop && (
        <div className="flex items-center justify-between rounded-2xl border border-rose-300 bg-rose-50 p-4 text-rose-900 shadow-sm dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-600 text-white">
              <FiPower size={20} />
            </span>
            <div>
              <h4 className="font-bold">WhatsApp Emergency Stop is ACTIVE</h4>
              <p className="text-xs text-rose-700 dark:text-rose-300">
                All outbound WhatsApp messages, automated invoices, payment receipts, and reminders are currently paused.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleSaveSettings({ emergency_stop: false })}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition"
          >
            Resume Messaging
          </button>
        </div>
      )}

      {/* Top Header Card */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-lg shadow-emerald-500/20">
              <FiSmartphone size={28} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">Wuapi WhatsApp Integration</h2>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  Production Ready
                </span>
                {settings?.is_configured ? (
                  <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    API Configured
                  </span>
                ) : (
                  <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500"></span>
                    Setup Required
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Official Wuapi WhatsApp automation for sales invoices, customer ledgers, payment receipts, and payment reminders.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                loadSettings();
                loadAccounts();
                loadOutbox();
              }}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <FiRefreshCw size={14} className={loadingAccounts || loadingMessages ? 'animate-spin' : ''} />
              Sync
            </button>
            <button
              type="button"
              onClick={() => setShowQuickSendModal(true)}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-emerald-600/20 hover:bg-emerald-700 transition"
            >
              <FiSend size={14} />
              Quick Send
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          {[
            { id: 'overview', label: 'Overview & API Credentials', icon: FiSettings },
            { id: 'accounts', label: `Connected Accounts (${accounts.length})`, icon: FiRadio },
            { id: 'automations', label: 'Automations & Rules', icon: FiClock },
            { id: 'outbox', label: `Outbox & Delivery (${stats?.total ?? 0})`, icon: FiSend },
          ].map(tab => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id as typeof subTab)}
                className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-slate-900 text-white shadow-md dark:bg-white dark:text-slate-900'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* SUB-TAB 1: OVERVIEW & CREDENTIALS */}
      {subTab === 'overview' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Main Credentials Card */}
          <div className="space-y-6 lg:col-span-2">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">API Authentication Credentials</h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Keys are encrypted at rest using AES-256 and never transmitted to the browser in plaintext.
              </p>

              <div className="mt-6 space-y-4">
                {/* Wuapi API Key */}
                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Wuapi Live API Key (Bearer)
                    </label>
                    <a
                      href="https://wuapi.dev/app"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 text-[11px] text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      Get Key from Wuapi Dashboard <FiExternalLink size={10} />
                    </a>
                  </div>
                  {settings?.is_configured ? (
                    <div className="mt-1 flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
                        <FiCheck size={13} className="text-emerald-600 dark:text-emerald-400" />
                        Active key saved: <span className="font-mono">{settings.api_key_masked || settings.api_key || '••••••••••••••••'}</span>
                      </span>
                    </div>
                  ) : (
                    <div className="mt-1 flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800">
                        Not configured
                      </span>
                    </div>
                  )}
                  <div className="mt-1.5 relative flex items-center">
                    <input
                      type={showApiKey ? 'text' : 'password'}
                      name="wuapi_api_key_clean"
                      id="wuapi_api_key_clean"
                      autoComplete="new-password"
                      data-lpignore="true"
                      data-1p-ignore="true"
                      data-form-type="other"
                      value={apiKeyInput}
                      onChange={e => setApiKeyInput(e.target.value)}
                      placeholder={
                        settings?.is_configured
                          ? 'Leave empty to keep saved key, or enter new key to replace…'
                          : 'wu_live_...'
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 pr-20 text-xs font-mono text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/60 dark:text-white"
                    />
                    <div className="absolute right-2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setShowApiKey(!showApiKey)}
                        className="rounded-lg p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        title={showApiKey ? 'Hide Key' : 'Reveal Key'}
                      >
                        {showApiKey ? <FiEyeOff size={14} /> : <FiEye size={14} />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Webhook Secret */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Webhook Signing Secret (HMAC-SHA256)
                  </label>
                  {(settings?.webhook_secret_masked || settings?.webhook_secret) ? (
                    <div className="mt-1 flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                        <FiCheck size={13} className="text-slate-500 dark:text-slate-400" />
                        Active secret saved: <span className="font-mono">{settings.webhook_secret_masked || settings.webhook_secret}</span>
                      </span>
                    </div>
                  ) : (
                    <div className="mt-1 flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700">
                        Not configured (optional for signing verification)
                      </span>
                    </div>
                  )}
                  <div className="mt-1.5 relative flex items-center">
                    <input
                      type={showWebhookSecret ? 'text' : 'password'}
                      name="wuapi_webhook_secret_clean"
                      id="wuapi_webhook_secret_clean"
                      autoComplete="new-password"
                      data-lpignore="true"
                      data-1p-ignore="true"
                      data-form-type="other"
                      value={webhookSecretInput}
                      onChange={e => setWebhookSecretInput(e.target.value)}
                      placeholder={
                        settings?.webhook_secret_masked
                          ? 'Leave empty to keep saved secret, or enter new secret to replace…'
                          : 'whsec_...'
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 pr-20 text-xs font-mono text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/60 dark:text-white"
                    />
                    <div className="absolute right-2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setShowWebhookSecret(!showWebhookSecret)}
                        className="rounded-lg p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        title={showWebhookSecret ? 'Hide Secret' : 'Reveal Secret'}
                      >
                        {showWebhookSecret ? <FiEyeOff size={14} /> : <FiEye size={14} />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Webhook Endpoint URL */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Public Webhook URL (Paste into Wuapi Dashboard)
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={settings?.webhook_url || `${window.location.origin}/api/webhooks/wuapi`}
                      className="w-full rounded-xl border border-slate-200 bg-slate-100/70 px-3.5 py-2.5 text-xs font-mono text-slate-700 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-300"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(
                          settings?.webhook_url || `${window.location.origin}/api/webhooks/wuapi`,
                          'webhook_url'
                        )
                      }
                      className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {copiedKey === 'webhook_url' ? <FiCheck size={14} className="text-emerald-500" /> : <FiCopy size={14} />}
                      {copiedKey === 'webhook_url' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>

                {/* Verification result pill */}
                {verifyStatus && (
                  <div
                    className={`flex items-center gap-2 rounded-xl p-3 text-xs ${
                      verifyStatus.success
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                    }`}
                  >
                    {verifyStatus.success ? <FiCheckCircle size={16} /> : <FiXCircle size={16} />}
                    <span>{verifyStatus.message}</span>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex items-center gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleSaveSettings()}
                    disabled={savingSettings}
                    className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white shadow-md hover:bg-slate-800 transition disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-700"
                  >
                    {savingSettings ? 'Saving...' : 'Save Credentials'}
                  </button>

                  <button
                    type="button"
                    onClick={handleVerify}
                    disabled={verifying}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {verifying ? <FiRefreshCw className="animate-spin" size={13} /> : <FiCheckCircle size={13} />}
                    {verifying ? 'Verifying...' : 'Verify Connection (GET /v1/me)'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Rail: Safety & Operational Controls */}
          <div className="space-y-6">
            {/* Emergency Stop Switch */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Emergency Stop Switch</h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Instantly cut off all outgoing WhatsApp messages, bulk dispatches, and reminders.
              </p>

              <div className="mt-4 flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {settings?.emergency_stop ? 'Messaging Halted' : 'Messaging Active'}
                </span>
                <button
                  type="button"
                  onClick={() => handleSaveSettings({ emergency_stop: !settings?.emergency_stop })}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    settings?.emergency_stop ? 'bg-rose-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      settings?.emergency_stop ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Quick Status Summary */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Integration Status</h3>
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">API Connection</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    {settings?.is_configured ? 'Active' : 'Unconfigured'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Active Accounts</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {accounts.filter(a => a.status === 'ready').length} of {accounts.length} Ready
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Default Account</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {accounts.find(a => a.is_default)?.name || 'None'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Scheduled Reminders</span>
                  <span className="font-semibold text-slate-900 dark:text-white">Daily 11:00 AM IST</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Executive Summary</span>
                  <span className="font-semibold text-slate-900 dark:text-white">Daily 08:30 PM IST</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Briefing Recipients</span>
                  <span className={`font-semibold ${adminNumbersList.length > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                    {adminNumbersList.length > 0 ? `${adminNumbersList.length} Number(s)` : 'None Configured'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: ACCOUNTS & DEVICES */}
      {subTab === 'accounts' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">WhatsApp Account Sessions</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Connect your physical WhatsApp or WhatsApp Business numbers using QR code or 8-digit phone pairing.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSyncAccounts}
                disabled={syncingAccounts}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 transition disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <FiRefreshCw className={syncingAccounts ? 'animate-spin' : ''} size={13} />
                {syncingAccounts ? 'Syncing…' : 'Sync from Wuapi'}
              </button>
              <button
                type="button"
                onClick={() => setShowAddAccountModal(true)}
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-md hover:bg-slate-800 transition dark:bg-emerald-600 dark:hover:bg-emerald-700"
            >
              <FiPlus size={14} />
              Connect New Account
            </button>
            </div>
          </div>

          {/* Accounts Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {accounts.map(account => {
              const isReady = account.status === 'ready';
              const isQr = account.status === 'qr_ready';
              const isDisconnected = account.status === 'disconnected';

              return (
                <div
                  key={account.id}
                  className={`relative flex flex-col justify-between rounded-3xl border p-5 shadow-sm transition ${
                    account.is_default
                      ? 'border-emerald-500 bg-emerald-50/20 dark:border-emerald-600 dark:bg-emerald-950/10'
                      : 'border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  {/* Top line badges */}
                  <div>
                    <div className="flex items-center justify-between">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          isReady
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : isQr
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {account.status}
                      </span>
                      {account.is_default && (
                        <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white dark:bg-emerald-500">
                          DEFAULT
                        </span>
                      )}
                    </div>

                    <h4 className="mt-3 text-base font-bold text-slate-900 dark:text-white">{account.name}</h4>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {account.phone || 'Phone not linked'}
                    </p>
                    {account.profile_name && (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        Profile: {account.profile_name}
                      </p>
                    )}
                    <p className="mt-2 text-[11px] text-slate-400">
                      Account ID: <span className="font-mono">{account.account_id}</span>
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    {!isReady && (
                      <button
                        type="button"
                        onClick={() => openConnectModal(account)}
                        className="flex-1 rounded-xl bg-emerald-600 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition"
                      >
                        Pair Device
                      </button>
                    )}

                    {isReady && !account.is_default && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiClient.setDefaultWhatsAppAccount(account.account_id);
                          showToast(`Set "${account.name}" as default.`);
                          loadAccounts();
                        }}
                        className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                      >
                        Set Default
                      </button>
                    )}

                    {isDisconnected && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiClient.reconnectWhatsAppAccount(account.account_id);
                          showToast('Reconnection requested.');
                          loadAccounts();
                        }}
                        className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                      >
                        Reconnect
                      </button>
                    )}

                    {isReady && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (confirm(`Disconnect WhatsApp account "${account.name}"?`)) {
                            await apiClient.disconnectWhatsAppAccount(account.account_id);
                            showToast('Account disconnected.');
                            loadAccounts();
                          }
                        }}
                        className="rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400"
                      >
                        Disconnect
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={async () => {
                        if (confirm(`Delete WhatsApp account "${account.name}"?`)) {
                          await apiClient.deleteWhatsAppAccount(account.account_id);
                          showToast('Account deleted.');
                          loadAccounts();
                        }
                      }}
                      className="rounded-xl p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      title="Delete account"
                    >
                      <FiTrash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}

            {accounts.length === 0 && !loadingAccounts && (
              <div className="col-span-full rounded-3xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
                <FiSmartphone size={32} className="mx-auto text-slate-400" />
                <h4 className="mt-3 font-semibold text-slate-700 dark:text-slate-300">No WhatsApp Accounts Connected</h4>
                <p className="mt-1 text-xs text-slate-500">
                  Click "Connect New Account" to generate a pairing session with your WhatsApp device.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: AUTOMATIONS & PACING */}
      {subTab === 'automations' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Business Automation Rules</h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Configure automatic triggers for customer transaction dispatches and daily management digests.
              </p>

              <div className="mt-6 space-y-6">
                {/* Rule 1: Invoices */}
                <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      Automatic Tax Invoice PDF Dispatch
                    </h4>
                    <p className="text-xs text-slate-500">
                      Instantly generate compliant PDF and deliver via WhatsApp when an invoice is confirmed.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSaveSettings({ auto_send_invoices: !settings?.auto_send_invoices })}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      settings?.auto_send_invoices ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        settings?.auto_send_invoices ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Rule 2: Payment Receipts */}
                <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      Automatic Inward Payment Receipts
                    </h4>
                    <p className="text-xs text-slate-500">
                      Send official receipt PDF acknowledgment and remaining balance update when inward payment is logged.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSaveSettings({ auto_send_receipts: !settings?.auto_send_receipts })}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      settings?.auto_send_receipts ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        settings?.auto_send_receipts ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Rule 3: Daily Reminders */}
                <div className="space-y-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                        Daily Outstanding Payment Reminders (11:00 AM IST)
                      </h4>
                      <p className="text-xs text-slate-500">
                        Consolidated balance reminder using accurate ledger calculations (skips opted-out customers).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSaveSettings({ auto_send_reminders: !settings?.auto_send_reminders })}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        settings?.auto_send_reminders ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          settings?.auto_send_reminders ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="w-full sm:w-64">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      Minimum Due Threshold (INR)
                    </label>
                    <input
                      type="number"
                      name="whatsapp_reminder_min_amount"
                      autoComplete="off"
                      data-lpignore="true"
                      value={settings?.reminder_min_amount ?? 100}
                      onChange={e => handleSaveSettings({ reminder_min_amount: parseFloat(e.target.value) || 0 })}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                {/* Rule 4: Admin Summary */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                          Daily Executive Business Briefing (08:30 PM IST)
                        </h4>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            settings?.auto_admin_summary
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {settings?.auto_admin_summary ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Sends daily sales total, collections, and WhatsApp delivery metrics to multiple owner/management phone numbers.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSaveSettings({ auto_admin_summary: !settings?.auto_admin_summary })}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        settings?.auto_admin_summary ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          settings?.auto_admin_summary ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Add Phone Number(s) Control */}
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/40 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        <FiPhone size={12} className="text-emerald-600" />
                        Add Recipient WhatsApp Number(s) (10-digit or with country code, comma-separated for multiple)
                      </label>
                      {adminNumbersList.length > 0 && (
                        <button
                          type="button"
                          onClick={handleClearAdminNumbers}
                          disabled={savingSettings}
                          className="text-[11px] font-medium text-rose-600 hover:underline disabled:opacity-50 dark:text-rose-400"
                        >
                          Clear All ({adminNumbersList.length})
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        name="whatsapp_admin_numbers_field"
                        autoComplete="off"
                        data-lpignore="true"
                        value={newAdminPhone}
                        onChange={(e) => setNewAdminPhone(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddAdminNumbers();
                          }
                        }}
                        placeholder="e.g. 9876543210 or 919876543210, 919812345678"
                        className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleAddAdminNumbers()}
                          disabled={savingSettings || !newAdminPhone.trim()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition disabled:opacity-50 dark:border-emerald-500/60 dark:bg-emerald-950/50 dark:text-emerald-300"
                        >
                          <FiPlus size={13} />
                          Add Number
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleBroadcastAdminSummary()}
                          disabled={sendingAdminDigest || (adminNumbersList.length === 0 && !newAdminPhone.trim())}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-700"
                        >
                          <FiSend size={12} />
                          {sendingAdminDigest ? 'Sending...' : 'Send Briefing Now'}
                        </button>
                      </div>
                    </div>

                    {/* Configured Multiple Phone Numbers List */}
                    {adminNumbersList.length > 0 ? (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {adminNumbersList.map((num) => (
                          <span
                            key={num}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-mono font-medium text-slate-800 shadow-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <FiPhone size={11} className="text-emerald-600 dark:text-emerald-400" />
                            +{num}
                            <button
                              type="button"
                              onClick={() => void handleRemoveAdminNumber(num)}
                              disabled={savingSettings}
                              title={`Remove +${num}`}
                              className="ml-0.5 rounded-md p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                            >
                              <FiX size={12} />
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400">
                        No phone numbers added yet. Enter a phone number above and click &quot;Add Number&quot; to receive the 08:30 PM IST executive briefing.
                      </p>
                    )}

                    {/* Per-Number Broadcast Delivery Status */}
                    {adminDigestResult && (
                      <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900">
                        <div className="flex items-center justify-between font-semibold text-slate-700 dark:text-slate-200">
                          <span>Last Briefing Dispatch Result</span>
                          <span>
                            {adminDigestResult.dispatched} sent / {adminDigestResult.recipients} total
                            {adminDigestResult.failed > 0 ? ` (${adminDigestResult.failed} failed)` : ''}
                          </span>
                        </div>
                        {adminDigestResult.results && adminDigestResult.results.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {adminDigestResult.results.map((r) => (
                              <span
                                key={r.phone}
                                title={r.error || 'Delivered to WhatsApp queue'}
                                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-mono ${
                                  r.status === 'sent'
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                    : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                                }`}
                              >
                                {r.status === 'sent' ? <FiCheck size={11} /> : <FiXCircle size={11} />}
                                +{r.phone}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Anti-Ban & Pacing Notice */}
          <div>
            <div className="rounded-3xl border border-slate-200/80 bg-slate-50 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-800/40">
              <h4 className="font-bold text-slate-900 dark:text-white">Anti-Ban Pacing &amp; Compliance</h4>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Wuapi uses isolated mobile proxies located in your region (e.g. Mumbai, IN). To protect your WhatsApp account health:
              </p>
              <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-400">
                <li className="flex items-start gap-2">
                  <FiCheck className="mt-0.5 text-emerald-600 shrink-0" size={14} />
                  <span>Outbound messages are automatically paced with micro-delays between dispatches.</span>
                </li>
                <li className="flex items-start gap-2">
                  <FiCheck className="mt-0.5 text-emerald-600 shrink-0" size={14} />
                  <span>Customers can opt out anytime by replying <b>STOP</b> or <b>UNSUBSCRIBE</b>.</span>
                </li>
                <li className="flex items-start gap-2">
                  <FiCheck className="mt-0.5 text-emerald-600 shrink-0" size={14} />
                  <span>All dispatches include unique idempotency keys to prevent accidental double-billing sends.</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: OUTBOX & DELIVERY LOGS */}
      {subTab === 'outbox' && (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Total', count: stats?.total ?? 0, color: 'text-slate-900 dark:text-white' },
              { label: 'Queued', count: stats?.queued ?? 0, color: 'text-amber-600' },
              { label: 'Sent', count: stats?.sent ?? 0, color: 'text-blue-600' },
              { label: 'Delivered', count: stats?.delivered ?? 0, color: 'text-emerald-600' },
              { label: 'Read', count: stats?.read ?? 0, color: 'text-purple-600' },
              { label: 'Failed', count: stats?.failed ?? 0, color: 'text-rose-600' },
            ].map((kpi, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <span className="text-[11px] font-semibold text-slate-400">{kpi.label}</span>
                <p className={`mt-1 text-2xl font-black ${kpi.color}`}>{kpi.count}</p>
              </div>
            ))}
          </div>

          {/* Filter Bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <FiSearch className="absolute left-3.5 top-3 text-slate-400" size={14} />
              <input
                type="text"
                name="whatsapp_outbox_search"
                autoComplete="off"
                data-lpignore="true"
                value={outboxSearch}
                onChange={e => setOutboxSearch(e.target.value)}
                placeholder="Search by phone, message ID, or keyword..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={outboxCategoryFilter}
                onChange={e => setOutboxCategoryFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <option value="">All Categories</option>
                <option value="invoice">Invoices</option>
                <option value="ledger">Ledgers</option>
                <option value="reminder">Reminders</option>
                <option value="receipt">Receipts</option>
                <option value="admin_summary">Admin Summary</option>
                <option value="manual">Manual</option>
              </select>

              <select
                value={outboxStatusFilter}
                onChange={e => setOutboxStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <option value="">All Statuses</option>
                <option value="queued">Queued</option>
                <option value="sent">Sent</option>
                <option value="delivered">Delivered</option>
                <option value="read">Read</option>
                <option value="failed">Failed</option>
              </select>

              <button
                type="button"
                onClick={loadOutbox}
                className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-slate-700"
                title="Refresh logs"
              >
                <FiRefreshCw size={14} className={loadingMessages ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* Outbox Table */}
          <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase text-slate-400 dark:border-slate-800 dark:bg-slate-800/50">
                  <tr>
                    <th className="px-5 py-3.5">Recipient</th>
                    <th className="px-4 py-3.5">Type &amp; Category</th>
                    <th className="px-4 py-3.5">Content Preview</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5">Time</th>
                    <th className="px-4 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {messages.map(msg => (
                    <tr key={msg.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-white">
                        <div>+{msg.to_number}</div>
                        {msg.customer && (
                          <div className="text-[11px] text-slate-500">{msg.customer.name}</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {msg.category}
                        </span>
                        <div className="mt-0.5 text-[10px] text-slate-400">{msg.type}</div>
                      </td>
                      <td className="px-4 py-3.5 max-w-xs truncate text-slate-600 dark:text-slate-300">
                        {msg.text || (msg.media_meta?.filename ? `[Doc: ${msg.media_meta.filename}]` : '—')}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            msg.status === 'delivered'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : msg.status === 'read'
                              ? 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300'
                              : msg.status === 'sent'
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                              : msg.status === 'failed'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          }`}
                        >
                          {msg.status}
                        </span>
                        {msg.error_message && (
                          <div className="mt-1 max-w-xs truncate text-[10px] text-rose-500" title={msg.error_message}>
                            {msg.error_message}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-[11px] text-slate-400 whitespace-nowrap">
                        {new Date(msg.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenTicketModal(msg)}
                            title="Convert to Support Ticket"
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
                          >
                            <FiLifeBuoy size={12} />
                            Ticket
                          </button>
                          {msg.status === 'failed' && (
                            <button
                              type="button"
                              onClick={() => handleRetry(msg.id)}
                              disabled={retryingId === msg.id}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                            >
                              {retryingId === msg.id ? 'Retrying...' : 'Retry'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}

                  {messages.length === 0 && !loadingMessages && (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-xs text-slate-400">
                        No messages recorded in outbox yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: Connect New Account */}
      {showAddAccountModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Create WhatsApp Session</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Create a dedicated session on Wuapi isolated proxy.
            </p>

            <div className="mt-4 space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Session Name</label>
                <input
                  type="text"
                  name="new_whatsapp_account_name"
                  autoComplete="off"
                  data-lpignore="true"
                  value={newAccountName}
                  onChange={e => setNewAccountName(e.target.value)}
                  placeholder="e.g. Sales WhatsApp or Main ERP Number"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Proxy Country</label>
                  <input
                    type="text"
                    name="new_whatsapp_proxy_country"
                    autoComplete="off"
                    data-lpignore="true"
                    value={newAccountCountry}
                    onChange={e => setNewAccountCountry(e.target.value.toUpperCase())}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Proxy City</label>
                  <input
                    type="text"
                    name="new_whatsapp_proxy_city"
                    autoComplete="off"
                    data-lpignore="true"
                    value={newAccountCity}
                    onChange={e => setNewAccountCity(e.target.value.toLowerCase())}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddAccountModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCreateAccount}
                  disabled={creatingAccount}
                  className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white shadow hover:bg-slate-800 dark:bg-emerald-600"
                >
                  {creatingAccount ? 'Initializing...' : 'Create & Connect'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: QR Code & 8-Digit Pairing Code Dialog */}
      {activeAccountForConnect && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Link Device: {activeAccountForConnect.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Status: <span className="font-semibold text-emerald-600">{activeAccountForConnect.status}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={closeConnectModal}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="mt-6 space-y-6">
              {/* Method A: QR Code */}
              <div className="text-center">
                <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  METHOD 1: SCAN QR CODE
                </span>
                <p className="mt-2 text-xs text-slate-500">
                  Open WhatsApp on your phone &gt; Linked Devices &gt; Link a Device &gt; Scan this code:
                </p>

                <div className="mt-4 flex justify-center">
                  {activeAccountForConnect.qr_code_url ? (
                    <div className="rounded-2xl border-4 border-slate-900 p-2 shadow-lg dark:border-emerald-500">
                      <img
                        src={activeAccountForConnect.qr_code_url}
                        alt="WhatsApp QR Code"
                        className="h-56 w-56 object-contain"
                      />
                    </div>
                  ) : (
                    <div className="flex h-56 w-56 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 text-slate-400 dark:border-slate-700">
                      <FiRefreshCw className="animate-spin mb-2" size={24} />
                      <span className="text-xs">Generating fresh QR code...</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Method B: Phone Pairing Code */}
              <div className="border-t border-slate-100 pt-4 text-center dark:border-slate-800">
                <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  METHOD 2: LINK WITH PHONE NUMBER (PAIRING CODE)
                </span>

                <div className="mt-3 flex items-center gap-2">
                  <input
                    type="text"
                    name="whatsapp_pairing_phone_input"
                    autoComplete="off"
                    data-lpignore="true"
                    value={pairingPhoneInput}
                    onChange={e => setPairingPhoneInput(e.target.value)}
                    placeholder="Enter phone with country code (e.g. 919876543210)"
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={handleRequestPairingCode}
                    disabled={requestingPairing}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-emerald-700"
                  >
                    {requestingPairing ? 'Generating...' : 'Get Code'}
                  </button>
                </div>

                {pairingCode && (
                  <div className="mt-4 rounded-2xl bg-emerald-50 p-4 dark:bg-emerald-950/40">
                    <p className="text-xs text-emerald-800 dark:text-emerald-300">
                      Enter this 8-digit code in your WhatsApp Linked Devices:
                    </p>
                    <div className="mt-2 flex items-center justify-center gap-2">
                      <span className="text-2xl font-black tracking-widest text-slate-900 font-mono dark:text-white">
                        {pairingCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(pairingCode, 'pairing')}
                        className="rounded-lg border border-emerald-300 p-1.5 text-emerald-700 hover:bg-emerald-100"
                      >
                        {copiedKey === 'pairing' ? <FiCheck size={16} /> : <FiCopy size={16} />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={closeConnectModal}
                className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Quick Send Message (Single or Multiple Numbers) */}
      {showQuickSendModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Send WhatsApp Notification Message</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Send an immediate message to one or multiple WhatsApp numbers through your default active session.
                </p>
              </div>
              {adminNumbersList.length > 0 && (
                <button
                  type="button"
                  onClick={handleUseBriefingNumbersForQuickSend}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                >
                  <FiUsers size={12} />
                  Use Briefing ({adminNumbersList.length})
                </button>
              )}
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Recipient Phone Number(s)
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="text"
                    name="whatsapp_quick_send_phone_input"
                    autoComplete="off"
                    data-lpignore="true"
                    value={quickSendPhone}
                    onChange={(e) => setQuickSendPhone(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddQuickSendNumbers();
                      }
                    }}
                    placeholder="e.g. 9876543210 or 919876543210, 919812345678"
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddQuickSendNumbers}
                    disabled={!quickSendPhone.trim()}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <FiPlus size={13} />
                    Add
                  </button>
                </div>

                {quickSendNumbers.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                    {quickSendNumbers.map((num) => (
                      <span
                        key={num}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-mono text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        +{num}
                        <button
                          type="button"
                          onClick={() => handleRemoveQuickSendNumber(num)}
                          className="text-slate-400 hover:text-rose-600"
                          title={`Remove +${num}`}
                        >
                          <FiX size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Message Content</label>
                <textarea
                  rows={4}
                  name="whatsapp_quick_send_text_input"
                  autoComplete="off"
                  data-lpignore="true"
                  value={quickSendText}
                  onChange={e => setQuickSendText(e.target.value)}
                  placeholder="Type your WhatsApp notification message here..."
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {quickSendResults && quickSendResults.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800">
                  <p className="font-semibold text-slate-700 dark:text-slate-200 mb-1.5">Delivery Breakdown</p>
                  <div className="flex flex-wrap gap-1.5">
                    {quickSendResults.map((r) => (
                      <span
                        key={r.phone}
                        title={r.error || 'Sent'}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-mono ${
                          r.status === 'sent'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}
                      >
                        {r.status === 'sent' ? <FiCheck size={11} /> : <FiXCircle size={11} />}
                        +{r.phone}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-6 flex items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <span className="text-[11px] text-slate-500">
                  {(() => {
                    const total = new Set([...quickSendNumbers, ...parsePhoneList(quickSendPhone)]).size;
                    return total > 0 ? `Ready to send to ${total} recipient(s)` : 'Enter or add numbers';
                  })()}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickSendModal(false);
                      setQuickSendResults(null);
                    }}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleQuickSend}
                    disabled={quickSending}
                    className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white shadow hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <FiSend size={13} />
                    {quickSending ? 'Sending...' : 'Send Message'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CONVERT TO SUPPORT TICKET MODAL */}
      {ticketModalMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FiLifeBuoy className="text-indigo-600 dark:text-indigo-400" /> Convert to Support Ticket
              </h3>
              <button onClick={() => setTicketModalMsg(null)} className="text-slate-400 hover:text-slate-600 dark:hover:text-white">
                ✕
              </button>
            </div>

            {convertedTicketNumber ? (
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-center space-y-3">
                <FiCheckCircle className="w-10 h-10 text-emerald-600 dark:text-emerald-400 mx-auto" />
                <div className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                  Support Ticket Created!
                </div>
                <div className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400">
                  #{convertedTicketNumber}
                </div>
                <div className="pt-2 flex justify-center gap-2">
                  <a
                    href={`/crm/support-tickets/${convertedTicketId}`}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    Open Ticket <FiExternalLink size={12} />
                  </a>
                  <button
                    onClick={() => setTicketModalMsg(null)}
                    className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConvertTicketSubmit} className="space-y-4">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                  <div className="text-slate-500">From Phone: +{ticketModalMsg.to_number}</div>
                  <div className="text-slate-700 dark:text-slate-300 font-medium max-h-20 overflow-y-auto italic">
                    "{ticketModalMsg.text || 'Document message'}"
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Ticket Subject *
                  </label>
                  <input
                    required
                    type="text"
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Category
                    </label>
                    <select
                      value={ticketCategory}
                      onChange={(e) => setTicketCategory(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-slate-200 focus:outline-none"
                    >
                      <option value="technical">Technical</option>
                      <option value="billing">Billing</option>
                      <option value="product">Product</option>
                      <option value="delivery">Delivery</option>
                      <option value="service">Service</option>
                      <option value="general">General</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Priority
                    </label>
                    <select
                      value={ticketPriority}
                      onChange={(e) => setTicketPriority(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-slate-200 focus:outline-none"
                    >
                      <option value="low">Low (48h)</option>
                      <option value="medium">Medium (24h)</option>
                      <option value="high">High (8h)</option>
                      <option value="urgent">Urgent (4h)</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setTicketModalMsg(null)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={convertingTicket}
                    className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {convertingTicket ? 'Creating Ticket...' : 'Create Ticket'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};


export default WhatsAppIntegrationSettings;
