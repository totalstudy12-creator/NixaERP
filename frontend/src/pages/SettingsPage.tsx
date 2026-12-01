// src/pages/SettingsPage.tsx

import {
  useEffect,
  useMemo,
  useState,
  useCallback,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import { ScheduledJobsPage } from './ScheduledJobsPage';
import {
  FiSave,
  FiRefreshCw,
  FiSettings,
  FiSearch,
  FiCopy,
  FiCheck,
  FiChevronDown,
  FiChevronUp,
  FiAlertCircle,
  FiPlus,
  FiTrash2,
  FiKey,
  FiX,
  FiCode,
  FiEye,
  FiEyeOff,
  FiLink,
  FiServer,
  FiGlobe,
  FiExternalLink,
  FiInfo,
  FiShield,
  FiDatabase,
  FiPrinter,
  FiBluetooth,
  FiRadio,
  FiPower,
  FiLoader,
  FiCheckCircle,
  FiZap,
  FiCpu,
  FiLock,
  FiClock,
  FiMessageSquare,
} from 'react-icons/fi';

import { apiClient, API_BASE } from '../api';
import { useNotification } from '../components/NotificationContext';
import { TwoFactorSettings } from '../features/security/TwoFactorSettings';
import { ConnectedAppsSettings } from '../features/apps/ConnectedAppsSettings';
import { UserBanManagement } from '../features/security/UserBanManagement';
import { WhatsAppIntegrationSettings } from '../features/whatsapp/WhatsAppIntegrationSettings';
import { Fast2SmsSettings } from '../features/sms/Fast2SmsSettings';
import { MaintenanceControlPanel } from '../components/settings/MaintenanceControlPanel';
import { FiSmartphone, FiTool } from 'react-icons/fi';
import { useAuthStore } from '../store/auth';
import { getCronHealth, type CronTask } from '../services/healthService';
import { playSpeech, playAudioBase64, primeSpeechEngine } from '../utils/audioSpeech';

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

interface SettingItem {
  id: number;
  key: string;
  value: string;
  group: string | null;
  description: string | null;
  is_public: boolean;
  type?: 'string' | 'boolean' | 'number' | 'json' | 'color' | 'select';
  options?: string[];
  defaultValue?: string;
}

interface McpToken {
  id: number;
  name: string;
  abilities: string[];
  last_used_at: string | null;
  expires_at: string | null;
  created_at: string | null;
}

interface McpTokenCreateResponse {
  token: string;
  token_type: string;
  id: number;
  name: string;
  abilities: string[];
  expires_at: string | null;
  warning?: string;
}

interface McpStatus {
  enabled: boolean;
  authenticated: boolean;
  mode: string;
  version: string;
}

interface NotificationProviderStatus {
  configured: boolean;
  ready: boolean;
  detail: string;
  subscriptions?: number;
  status?: string;
  connected?: boolean;
  last_error?: string | null;
}

interface WhatsAppConnectionStatus {
  provider: string;
  status: string;
  configured: boolean;
  connected: boolean;
  ready: boolean;
  authenticated: boolean;
  qr_available: boolean;
  last_error?: string | null;
}

type ActiveTab = 'settings' | 'providers' | 'printer' | 'applications' | 'api' | 'ai' | 'security' | 'operations' | 'whatsapp' | 'sms' | 'maintenance';

interface AiConfig {
  provider: 'gemini';
  apiKey: string;
  selectedModel: string;
}

/**
 * Speech provider accepted by apiClient.generateAiSpeech.
 * Kept in sync with the backend `voice` endpoint validation rule
 * (`in:browser,cloud,auto`).
 */
type SpeechProviderArg = 'browser' | 'cloud' | 'auto';

const BILL_EXTRACT_STORAGE_KEY = 'bill_extract_settings';

/**
 * Defaults chosen for the current (2025–2026) Gemini catalogue.
 * Only models that actually exist on Google's side are listed below.
 */
const DEFAULT_AI_CONFIG: AiConfig = {
  provider: 'gemini',
  apiKey: '',
  selectedModel: 'gemini-2.5-flash',
};

const AI_MODEL_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash — recommended, fast' },
  { value: 'gemini-2.5-pro',   label: 'Gemini 2.5 Pro — highest accuracy (slower)' },
  { value: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
  { value: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash — legacy fallback' },
  { value: 'gemini-1.5-pro',   label: 'Gemini 1.5 Pro — legacy' },
];

// -----------------------------------------------------------------------------
// RBAC — Permission keys
// -----------------------------------------------------------------------------

const PERMISSIONS = {
  SETTINGS_VIEW: 'settings.view',
  SETTINGS_CREATE: 'settings.create',
  SETTINGS_UPDATE: 'settings.update',
  SETTINGS_DELETE: 'settings.delete',
  VOICE_VIEW: 'settings.voice.view',
  VOICE_UPDATE: 'settings.voice.update',
  PRINTER_VIEW: 'settings.printer.view',
  PRINTER_UPDATE: 'settings.printer.update',
  AI_VIEW: 'settings.ai.view',
  AI_UPDATE: 'settings.ai.update',
  API_VIEW: 'settings.api.view',
  MCP_MANAGE: 'settings.mcp.manage',
  SECURITY_VIEW: 'settings.security.view',
} as const;

// -----------------------------------------------------------------------------
// RBAC — Store-backed permissions (admin-aware + notation-insensitive)
// -----------------------------------------------------------------------------

function normalisePermission(input: string): string {
  return input
    .toLowerCase()
    .replace(/[.:_/\-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ');
}

interface UsePagePermissionsResult {
  can: (permission: string | string[]) => boolean;
  isAuthenticated: boolean;
  isSuperAdmin: boolean;
  loadingUser: boolean;
}

function usePagePermissions(): UsePagePermissionsResult {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const loadingUser = useAuthStore((s) => s.loadingUser);
  const storeIsSuperAdmin = useAuthStore((s) => s.isSuperAdmin);
  const storeHasAnyPermission = useAuthStore((s) => s.hasAnyPermission);

  const isSuperAdmin = useMemo(() => storeIsSuperAdmin(), [storeIsSuperAdmin, user]);

  const can = useCallback(
    (permission: string | string[]): boolean => {
      if (!isAuthenticated) return false;
      if (isSuperAdmin) return true;

      const keys = Array.isArray(permission) ? permission : [permission];

      if (storeHasAnyPermission(keys)) return true;

      const hasMetadata =
        (user?.permission_names?.length ?? 0) > 0 ||
        (user?.permissions?.length ?? 0) > 0 ||
        (user?.roles?.length ?? 0) > 0 ||
        (user?.role_names?.length ?? 0) > 0;
      if (!hasMetadata) return false;

      const normalised = new Set<string>();
      (user?.permission_names ?? []).forEach((p) =>
        normalised.add(normalisePermission(p)),
      );
      (user?.permissions ?? []).forEach((p) =>
        normalised.add(normalisePermission(p.name)),
      );

      return keys.some((k) => normalised.has(normalisePermission(k)));
    },
    [isAuthenticated, isSuperAdmin, storeHasAnyPermission, user],
  );

  return { can, isAuthenticated, isSuperAdmin, loadingUser };
}

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

/**
 * Map any stored voice-provider setting to a value the speech API accepts.
 * - `elevenlabs` is a paid alias → `cloud`
 * - anything unknown → `auto`
 */
function normalizeSpeechProvider(value: unknown): SpeechProviderArg {
  const provider = String(value ?? '').trim().toLowerCase();
  if (provider === 'browser') return 'browser';
  if (provider === 'cloud' || provider === 'elevenlabs') return 'cloud';
  return 'auto';
}

function whatsappStatusText(status?: string): string {
  switch (status) {
    case 'not_configured': return 'WhatsApp Web.js is not configured.';
    case 'starting':
    case 'initializing': return 'Connecting to WhatsApp…';
    case 'qr_required': return 'Scan the QR code to connect WhatsApp.';
    case 'authenticating':
    case 'authenticated': return 'Authenticating…';
    case 'ready': return 'WhatsApp connected and ready.';
    case 'disconnected': return 'WhatsApp is disconnected.';
    case 'auth_failure': return 'WhatsApp authentication failed. Please reconnect.';
    case 'service_unavailable': return 'WhatsApp notification service is unavailable.';
    default: return 'WhatsApp provider status is unavailable.';
  }
}

function inferType(key: string): SettingItem['type'] {
  const lower = key.toLowerCase();

  if (lower.includes('color') || lower.includes('colour')) return 'color';

  if (
    lower.includes('maintenance') ||
    lower.includes('enable') ||
    lower.includes('notifications') ||
    lower.includes('auto') ||
    lower.includes('debug') ||
    lower.includes('allow')
  ) {
    return 'boolean';
  }

  if (
    lower.includes('currency') ||
    lower.includes('timezone') ||
    lower.includes('language') ||
    lower.includes('theme') ||
    lower.includes('mode')
  ) {
    return 'select';
  }

  if (
    lower.includes('port') ||
    lower.includes('limit') ||
    lower.includes('timeout') ||
    lower.includes('retry') ||
    lower.includes('max') ||
    lower.includes('min')
  ) {
    return 'number';
  }

  if (
    lower.includes('json') ||
    lower.includes('config') ||
    lower.includes('payload') ||
    lower.includes('mapping')
  ) {
    return 'json';
  }

  return 'string';
}

const DEFAULT_OPTIONS: Record<string, string[]> = {
  currency: ['USD', 'INR', 'EUR', 'GBP', 'JPY', 'AED', 'AUD'],
  timezone: ['UTC', 'Asia/Kolkata', 'America/New_York', 'Europe/London', 'Asia/Dubai'],
  language: ['en', 'hi', 'es', 'fr', 'de', 'zh'],
  theme: ['light', 'dark', 'system'],
  date_format: ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'],
  time_format: ['12h', '24h'],
  printer_format: ['58mm', '80mm', 'A4'],
  printer_connection: ['browser', 'bluetooth', 'system'],
};

const GROUP_META: Record<string, { icon: string; color: string }> = {
  general:       { icon: '⚙️', color: 'bg-blue-100 text-blue-700' },
  finance:       { icon: '💰', color: 'bg-emerald-100 text-emerald-700' },
  system:        { icon: '🖥️', color: 'bg-purple-100 text-purple-700' },
  notifications: { icon: '🔔', color: 'bg-amber-100 text-amber-700' },
  security:      { icon: '🔒', color: 'bg-rose-100 text-rose-700' },
  appearance:    { icon: '🎨', color: 'bg-pink-100 text-pink-700' },
  printer:       { icon: '🖨️', color: 'bg-cyan-100 text-cyan-700' },
  voice:         { icon: '🎙️', color: 'bg-violet-100 text-violet-700' },
};

// -----------------------------------------------------------------------------
// Defaults
// -----------------------------------------------------------------------------

const DEFAULT_VOICE_SETTINGS = {
  voice_tts_provider: 'auto',
  voice_default_language: 'en-US',
  voice_browser_enabled: 'true',
  voice_paid_enabled: 'true',
  voice_auto_read_enabled: 'true',
  voice_speed: '0.96',
  elevenlabs_api_key: '',
  elevenlabs_voice_id: 'EXAVITQu4vr4xnSDxMaL',
  elevenlabs_model_id: 'eleven_multilingual_v2',
};

const DEFAULT_PRINTER_SETTINGS = {
  printer_default_format: 'A4',
  printer_connection_mode: 'browser',
  printer_bluetooth_device_name: '',
  printer_bluetooth_device_id: '',
  printer_last_connected: '',
  printer_is_connected: 'false',
  printer_one_click_print: 'false',
};

const PRINTER_STORAGE_KEY = 'nixa_connected_printer_config';

// -----------------------------------------------------------------------------
// Skeletons
// -----------------------------------------------------------------------------

const SkeletonCard = () => (
  <div className="flex animate-pulse items-center gap-3 rounded-xl border border-slate-100 bg-white p-4">
    <div className="h-10 w-10 rounded-xl bg-slate-200" />
    <div className="flex-1 space-y-2">
      <div className="h-3 w-16 rounded bg-slate-200" />
      <div className="h-6 w-8 rounded bg-slate-200" />
    </div>
  </div>
);

const SkeletonTable = () => (
  <div className="animate-pulse space-y-4 rounded-xl border bg-white p-6 shadow-sm">
    <div className="h-6 w-48 rounded bg-slate-200" />
    {[...Array(5)].map((_, index) => (
      <div key={index} className="flex gap-4">
        <div className="h-4 w-1/3 rounded bg-slate-200" />
        <div className="h-4 w-1/5 rounded bg-slate-200" />
        <div className="h-4 w-1/6 rounded bg-slate-200" />
        <div className="h-4 w-1/4 rounded bg-slate-200" />
      </div>
    ))}
  </div>
);

// -----------------------------------------------------------------------------
// Access-restricted screen
// -----------------------------------------------------------------------------

function AccessRestricted() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f5f7fb] p-6">
      <div className="max-w-md rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-rose-50 text-rose-500">
          <FiLock size={26} />
        </div>
        <h1 className="mt-4 text-lg font-bold text-slate-800">Access restricted</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          Your account does not have permission to view the Settings module.
          Contact your administrator to request access.
        </p>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Component
// -----------------------------------------------------------------------------

export function SettingsPage() {
  // ---------------------------------------------------------------------------
  // RBAC
  // ---------------------------------------------------------------------------

  const { can, isAuthenticated, isSuperAdmin, loadingUser } = usePagePermissions();

  const canViewSettings   = can(PERMISSIONS.SETTINGS_VIEW);
  const canCreate         = can(PERMISSIONS.SETTINGS_CREATE);
  const canUpdateSettings = can(PERMISSIONS.SETTINGS_UPDATE);
  const canDelete         = can(PERMISSIONS.SETTINGS_DELETE);
  const canVoiceView      = can(PERMISSIONS.VOICE_VIEW);
  const canVoiceUpdate    = can(PERMISSIONS.VOICE_UPDATE);
  const canPrinterView    = can(PERMISSIONS.PRINTER_VIEW);
  const canPrinterUpdate  = can(PERMISSIONS.PRINTER_UPDATE);
  const canAiView         = can(PERMISSIONS.AI_VIEW);
  const canAiUpdate       = can(PERMISSIONS.AI_UPDATE);
  const canApiView        = can(PERMISSIONS.API_VIEW);
  const canMcpManage      = can(PERMISSIONS.MCP_MANAGE);
  const canSecurityView   = can(PERMISSIONS.SECURITY_VIEW);
  const canViewScheduledJobs = can('system.scheduled_jobs.view') || can('system.monitoring.view') || canViewSettings;
  const canViewChannelProviders = can(['notifications.providers', 'notifications.view']);
  const canViewWhatsAppProvider = can(['notifications.whatsapp.view', 'notifications.providers']);
  const canViewProviders  = canViewChannelProviders || canViewWhatsAppProvider;
  const canConnectWhatsApp = can(['notifications.whatsapp.connect', 'notifications.providers']);
  const canLogoutWhatsApp = can(['notifications.whatsapp.logout', 'notifications.providers']);
  const canWhatsAppView = can('whatsapp.view') || can('whatsapp.manage_settings') || canViewSettings;
  const canSmsView = can('sms.view') || can('sms.manage_settings') || canViewSettings;
  const canMaintenanceView = can([
    'system.maintenance.view',
    'system.maintenance.manage',
    'system.maintenance.enable',
    'system.maintenance.disable',
    'system.maintenance.schedule',
    'system.maintenance.view_history',
  ]);

  // ---------------------------------------------------------------------------
  // General settings state
  // ---------------------------------------------------------------------------

  const [searchParams, setSearchParams] = useSearchParams();
  const [settings, setSettings] = useState<SettingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showAuthToken, setShowAuthToken] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (tab === 'scheduled-jobs' || tab === 'cron' || tab === 'operations') return 'operations';
    return (tab as ActiveTab) || 'settings';
  });

  const switchTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setSearchParams(tab === 'settings' ? {} : { tab });
  };
  const [notificationProviders, setNotificationProviders] = useState<Record<string, NotificationProviderStatus>>({});
  const [whatsappConnection, setWhatsappConnection] = useState<WhatsAppConnectionStatus | null>(null);
  const [whatsappQr, setWhatsappQr] = useState<string | null>(null);
  const [providersLoading, setProvidersLoading] = useState(false);
  const [providerAction, setProviderAction] = useState<'connect' | 'logout' | null>(null);
  const [providerError, setProviderError] = useState('');

  // ---------------------------------------------------------------------------
  // Voice state
  // ---------------------------------------------------------------------------

  const [voiceConfig, setVoiceConfig] = useState(DEFAULT_VOICE_SETTINGS);

  // ---------------------------------------------------------------------------
  // Printer state
  // ---------------------------------------------------------------------------

  const [printerSettings, setPrinterSettings] = useState(DEFAULT_PRINTER_SETTINGS);
  const [bluetoothDevices, setBluetoothDevices] = useState<BluetoothDevice[]>([]);
  const [scanningBluetooth, setScanningBluetooth] = useState(false);
  const [connectingDevice, setConnectingDevice] = useState<string | null>(null);
  const [connectedDevice, setConnectedDevice] = useState<BluetoothDevice | null>(null);

  // ---------------------------------------------------------------------------
  // AI state
  // ---------------------------------------------------------------------------

  const [aiConfig, setAiConfig] = useState<AiConfig>(DEFAULT_AI_CONFIG);
  const [showAiKey, setShowAiKey] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [aiServerConfigured, setAiServerConfigured] = useState(false);
  const [aiMaskedKey, setAiMaskedKey] = useState<string | null>(null);
  const [cronTasks, setCronTasks] = useState<CronTask[]>([]);
  const [cronLoading, setCronLoading] = useState(false);
  const [cronError, setCronError] = useState('');
  const [voiceTestMessage, setVoiceTestMessage] = useState('');

  // ---------------------------------------------------------------------------
  // New setting
  // ---------------------------------------------------------------------------

  const [newSetting, setNewSetting] = useState({
    key: '',
    value: '',
    group: 'general',
    description: '',
    is_public: false,
  });

  // ---------------------------------------------------------------------------
  // MCP state
  // ---------------------------------------------------------------------------

  const [mcpTokens, setMcpTokens] = useState<McpToken[]>([]);
  const [mcpLoading, setMcpLoading] = useState(false);
  const [mcpGenerating, setMcpGenerating] = useState(false);
  const [mcpRevokingId, setMcpRevokingId] = useState<number | null>(null);
  const [mcpRevokingAll, setMcpRevokingAll] = useState(false);
  const [mcpName, setMcpName] = useState('ChatGPT');
  const [mcpExpiresDays, setMcpExpiresDays] = useState('30');
  const [mcpStatus, setMcpStatus] = useState<McpStatus | null>(null);
  const [mcpStatusLoading, setMcpStatusLoading] = useState(false);
  const [createdMcpToken, setCreatedMcpToken] = useState<McpTokenCreateResponse | null>(null);
  const [showMcpToken, setShowMcpToken] = useState(false);

  // ---------------------------------------------------------------------------
  // Dependencies
  // ---------------------------------------------------------------------------

  const { showSuccess, showError } = useNotification();

  // ---------------------------------------------------------------------------
  // Existing ERP token
  // ---------------------------------------------------------------------------

  const [authToken, setAuthToken] = useState<string | null>(null);

  useEffect(() => {
    const readToken = (): string | null => {
      try {
        const candidates = [
          localStorage.getItem('token'),
          localStorage.getItem('access_token'),
          localStorage.getItem('auth-storage'),
          localStorage.getItem('authStorage'),
        ];

        for (const raw of candidates) {
          if (!raw) continue;
          try {
            const parsed = JSON.parse(raw);
            const token =
              parsed?.state?.token ??
              parsed?.state?.accessToken ??
              parsed?.token ??
              parsed?.access_token ??
              null;
            if (typeof token === 'string' && token.length > 0) {
              return token;
            }
          } catch {
            if (raw.length > 10) return raw;
          }
        }
        return null;
      } catch {
        return null;
      }
    };

    setAuthToken(readToken());

    const onStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === 'auth-storage' ||
        event.key === 'authStorage' ||
        event.key === 'token' ||
        event.key === 'access_token'
      ) {
        setAuthToken(readToken());
      }
    };

    window.addEventListener('storage', onStorage);

    const timers = [
      window.setTimeout(() => setAuthToken(readToken()), 300),
      window.setTimeout(() => setAuthToken(readToken()), 1200),
      window.setTimeout(() => setAuthToken(readToken()), 2500),
    ];

    return () => {
      window.removeEventListener('storage', onStorage);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  useEffect(() => {
    if (!canAiView) return;
    void apiClient.request('GET', '/ai/assistant/config').then((res: any) => {
      const data = res?.data ?? res;
      setAiServerConfigured(Boolean(data?.configured));
      if (typeof data?.model === 'string') {
        setAiConfig((previous) => ({ ...previous, selectedModel: data.model }));
      }
      if (typeof data?.masked_key === 'string') {
        setAiMaskedKey(data.masked_key);
      }
    }).catch(() => setAiServerConfigured(false));
  }, [canAiView]);

  const loadCronTasks = useCallback(async () => {
    setCronLoading(true);
    setCronError('');
    try {
      setCronTasks(await getCronHealth());
    } catch (error: any) {
      setCronError(error?.backendMessage || error?.message || 'Unable to load scheduled jobs.');
    } finally {
      setCronLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'operations') void loadCronTasks();
  }, [activeTab, loadCronTasks]);

  // ---------------------------------------------------------------------------
  // Load AI config from localStorage on mount
  // ---------------------------------------------------------------------------

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(BILL_EXTRACT_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        apiKey?: unknown;
        selectedModel?: unknown;
        provider?: unknown;
      };
      setAiConfig((prev) => ({
        provider: 'gemini',
        apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : prev.apiKey,
        selectedModel:
          typeof parsed.selectedModel === 'string' && parsed.selectedModel.trim()
            ? parsed.selectedModel
            : prev.selectedModel,
      }));
    } catch {
      /* corrupt or missing — keep defaults */
    }
  }, []);

  // ---------------------------------------------------------------------------
  // API URL
  // ---------------------------------------------------------------------------

  const fullApiUrl = useMemo(() => {
    if (API_BASE.startsWith('http')) return API_BASE;
    return `${window.location.origin}${API_BASE}`;
  }, []);

  // ---------------------------------------------------------------------------
  // Load Settings
  // ---------------------------------------------------------------------------

  const loadSettings = useCallback(
    async () => {
      if (!canViewSettings) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const response = await apiClient.request('GET', '/settings');
        const rawData = Array.isArray(response) ? response : response?.data;

        if (!rawData || !Array.isArray(rawData)) {
          throw new Error('Invalid settings response');
        }

        const enriched = rawData.map((item: SettingItem) => ({
          ...item,
          value: String(item.value ?? ''),
          type: inferType(item.key),
          options: DEFAULT_OPTIONS[item.key.toLowerCase()] || [],
          defaultValue: String(item.value ?? ''),
        }));

        setSettings(enriched);

        const mergedVoiceConfig = { ...DEFAULT_VOICE_SETTINGS };
        rawData.forEach((item: SettingItem) => {
          if (
            item &&
            typeof item.key === 'string' &&
            Object.prototype.hasOwnProperty.call(mergedVoiceConfig, item.key)
          ) {
            mergedVoiceConfig[item.key as keyof typeof mergedVoiceConfig] = String(
              item.value ?? mergedVoiceConfig[item.key as keyof typeof mergedVoiceConfig]
            );
          }
        });
        setVoiceConfig(mergedVoiceConfig);

        const mergedPrinterSettings = { ...DEFAULT_PRINTER_SETTINGS };
        rawData.forEach((item: SettingItem) => {
          if (
            item &&
            typeof item.key === 'string' &&
            Object.prototype.hasOwnProperty.call(mergedPrinterSettings, item.key)
          ) {
            mergedPrinterSettings[item.key as keyof typeof mergedPrinterSettings] = String(
              item.value ?? mergedPrinterSettings[item.key as keyof typeof mergedPrinterSettings]
            );
          }
        });
        setPrinterSettings(mergedPrinterSettings);

        if (
          mergedPrinterSettings.printer_is_connected === 'true' &&
          mergedPrinterSettings.printer_bluetooth_device_id
        ) {
          setConnectedDevice({
            id: mergedPrinterSettings.printer_bluetooth_device_id,
            name: mergedPrinterSettings.printer_bluetooth_device_name || 'Unknown Printer',
          } as BluetoothDevice);
        } else {
          setConnectedDevice(null);
        }

        setExpandedGroups((previous) => {
          const firstGroup = enriched[0]?.group || 'general';
          return { ...previous, [firstGroup]: true };
        });
      } catch (err: unknown) {
        const errorObject = err as { backendMessage?: string; message?: string };
        const message =
          errorObject?.backendMessage ||
          errorObject?.message ||
          'Unable to load settings.';
        setError(message);
        showError('Failed to load settings', message);
      } finally {
        setLoading(false);
      }
    },
    [showError, canViewSettings]
  );

  const loadProviderSettings = useCallback(async (showLoading = true) => {
    if (!canViewProviders) return;
    if (showLoading) setProvidersLoading(true);
    setProviderError('');

    try {
      const [channelResponse, whatsappResponse] = await Promise.all([
        canViewChannelProviders
          ? apiClient.request('GET', '/notifications/providers')
          : Promise.resolve(null),
        canViewWhatsAppProvider
          ? apiClient.request('GET', '/notifications/providers/whatsapp/status')
          : Promise.resolve(null),
      ]);
      const channelData = channelResponse
        ? (channelResponse as { data?: unknown })?.data ?? channelResponse
        : {};
      const whatsappData = (whatsappResponse as { data?: unknown })?.data ?? whatsappResponse;

      if (!channelData || typeof channelData !== 'object' || Array.isArray(channelData)) {
        throw new Error('The notification provider response was invalid.');
      }
      setNotificationProviders(channelData as Record<string, NotificationProviderStatus>);
      if (!whatsappData || typeof whatsappData !== 'object' || Array.isArray(whatsappData)) {
        setWhatsappConnection(null);
        setWhatsappQr(null);
        return;
      }

      const whatsapp = whatsappData as WhatsAppConnectionStatus;
      setWhatsappConnection(whatsapp);

      if (whatsapp.status === 'qr_required' && whatsapp.qr_available) {
        const qrResponse = await apiClient.request('GET', '/notifications/providers/whatsapp/qr');
        const qrData = (qrResponse as { data?: { qr?: string } })?.data ?? qrResponse as { qr?: string };
        setWhatsappQr(qrData?.qr || null);
      } else {
        setWhatsappQr(null);
      }
    } catch (error) {
      const apiError = error as { backendMessage?: string; message?: string };
      setProviderError(apiError.backendMessage || apiError.message || 'Unable to load notification provider status.');
      setWhatsappQr(null);
    } finally {
      if (showLoading) setProvidersLoading(false);
    }
  }, [canViewChannelProviders, canViewWhatsAppProvider]);

  const connectWhatsApp = useCallback(async () => {
    if (!canConnectWhatsApp) return;
    setProviderAction('connect');
    try {
      await apiClient.request('POST', '/notifications/providers/whatsapp/connect');
      showSuccess('WhatsApp connection started', 'Provider status will update as the session initializes.');
      await loadProviderSettings(false);
    } catch (error) {
      const apiError = error as { backendMessage?: string; message?: string };
      showError('WhatsApp connection failed', apiError.backendMessage || apiError.message || 'Unable to connect WhatsApp.');
    } finally {
      setProviderAction(null);
    }
  }, [canConnectWhatsApp, loadProviderSettings, showError, showSuccess]);

  const logoutWhatsApp = useCallback(async () => {
    if (!canLogoutWhatsApp) return;
    setProviderAction('logout');
    try {
      await apiClient.request('POST', '/notifications/providers/whatsapp/logout');
      showSuccess('WhatsApp logged out', 'The provider status will refresh shortly.');
      await loadProviderSettings(false);
    } catch (error) {
      const apiError = error as { backendMessage?: string; message?: string };
      showError('WhatsApp logout failed', apiError.backendMessage || apiError.message || 'Unable to log out WhatsApp.');
    } finally {
      setProviderAction(null);
    }
  }, [canLogoutWhatsApp, loadProviderSettings, showError, showSuccess]);

  // ---------------------------------------------------------------------------
  // Load MCP Tokens
  // ---------------------------------------------------------------------------

  const loadMcpTokens = useCallback(
    async () => {
      if (!canMcpManage) return;

      setMcpLoading(true);
      try {
        const response = await apiClient.request('GET', '/mcp/tokens');
        const rawData = Array.isArray(response) ? response : response?.data;
        if (!Array.isArray(rawData)) {
          throw new Error('Invalid MCP token response.');
        }
        setMcpTokens(
          rawData.map((token: McpToken) => ({
            id: Number(token.id),
            name: String(token.name ?? ''),
            abilities: Array.isArray(token.abilities)
              ? token.abilities.filter((ability): ability is string => typeof ability === 'string')
              : [],
            last_used_at: token.last_used_at ? String(token.last_used_at) : null,
            expires_at: token.expires_at ? String(token.expires_at) : null,
            created_at: token.created_at ? String(token.created_at) : null,
          }))
        );
      } catch (err: unknown) {
        const errorObject = err as { backendMessage?: string; message?: string };
        const message =
          errorObject?.backendMessage ||
          errorObject?.message ||
          'Unable to load MCP tokens.';
        showError('MCP token loading failed', message);
      } finally {
        setMcpLoading(false);
      }
    },
    [showError, canMcpManage]
  );

  // ---------------------------------------------------------------------------
  // Check MCP Status
  // ---------------------------------------------------------------------------

  const checkMcpStatus = useCallback(
    async () => {
      if (!canApiView) return;

      setMcpStatusLoading(true);
      try {
        const response = await apiClient.request('GET', '/mcp/status');
        const data = response?.data ?? response;
        if (!data || typeof data !== 'object') {
          throw new Error('Invalid MCP status response.');
        }
        setMcpStatus({
          enabled: Boolean(data.enabled),
          authenticated: Boolean(data.authenticated),
          mode: String(data.mode ?? 'unknown'),
          version: String(data.version ?? 'unknown'),
        });
      } catch (err: unknown) {
        const errorObject = err as { backendMessage?: string; message?: string };
        const message =
          errorObject?.backendMessage ||
          errorObject?.message ||
          'Unable to check MCP status.';
        setMcpStatus(null);
        showError('MCP status failed', message);
      } finally {
        setMcpStatusLoading(false);
      }
    },
    [showError, canApiView]
  );

  // ---------------------------------------------------------------------------
  // Generate MCP Token
  // ---------------------------------------------------------------------------

  const generateMcpToken = useCallback(
    async () => {
      if (!canMcpManage) {
        showError('Permission denied', 'You do not have permission to manage MCP tokens.');
        return;
      }

      const trimmedName = mcpName.trim();
      if (!trimmedName) {
        showError('Missing MCP name', 'Enter a name for this MCP connection.');
        return;
      }

      const expiresDays = Number(mcpExpiresDays);
      if (!Number.isInteger(expiresDays) || expiresDays < 1 || expiresDays > 90) {
        showError('Invalid expiry', 'MCP token expiry must be between 1 and 90 days.');
        return;
      }

      setMcpGenerating(true);
      try {
        const response = await apiClient.request('POST', '/mcp/tokens', {
          name: trimmedName,
          expires_days: expiresDays,
        });
        const data = response?.data ?? response;

        if (
          !data ||
          typeof data !== 'object' ||
          typeof data.token !== 'string' ||
          !data.token
        ) {
          throw new Error('The server did not return a valid MCP token.');
        }

        const createdToken: McpTokenCreateResponse = {
          token: data.token,
          token_type: String(data.token_type ?? 'Bearer'),
          id: Number(data.id),
          name: String(data.name ?? `NixaERP MCP:${trimmedName}`),
          abilities: Array.isArray(data.abilities) ? data.abilities : ['mcp:read'],
          expires_at: data.expires_at ? String(data.expires_at) : null,
          warning: data.warning ? String(data.warning) : undefined,
        };

        setCreatedMcpToken(createdToken);
        setShowMcpToken(true);

        await loadMcpTokens();
        showSuccess('MCP token created', 'The read-only MCP token was created successfully.');
      } catch (err: unknown) {
        const errorObject = err as { backendMessage?: string; message?: string };
        const message =
          errorObject?.backendMessage ||
          errorObject?.message ||
          'Unable to create MCP token.';
        showError('MCP token creation failed', message);
      } finally {
        setMcpGenerating(false);
      }
    },
    [mcpName, mcpExpiresDays, showError, showSuccess, loadMcpTokens, canMcpManage]
  );

  // ---------------------------------------------------------------------------
  // Revoke MCP Token
  // ---------------------------------------------------------------------------

  const revokeMcpToken = useCallback(
    async (token: McpToken) => {
      if (!canMcpManage) {
        showError('Permission denied', 'You do not have permission to revoke MCP tokens.');
        return;
      }

      const confirmed = window.confirm(`Revoke MCP token "${token.name}"?`);
      if (!confirmed) return;

      setMcpRevokingId(token.id);
      try {
        await apiClient.request('DELETE', `/mcp/tokens/${token.id}`);
        await loadMcpTokens();
        showSuccess('MCP token revoked', `${token.name} has been revoked.`);
      } catch (err: unknown) {
        const errorObject = err as { backendMessage?: string; message?: string };
        const message =
          errorObject?.backendMessage ||
          errorObject?.message ||
          'Unable to revoke MCP token.';
        showError('MCP revoke failed', message);
      } finally {
        setMcpRevokingId(null);
      }
    },
    [loadMcpTokens, showError, showSuccess, canMcpManage]
  );

  // ---------------------------------------------------------------------------
  // Revoke all MCP Tokens
  // ---------------------------------------------------------------------------

  const revokeAllMcpTokens = useCallback(async () => {
    if (!canMcpManage) {
      showError('Permission denied', 'You do not have permission to revoke MCP tokens.');
      return;
    }

    if (mcpTokens.length === 0) {
      showSuccess('No MCP tokens', 'There are no active MCP tokens to revoke.');
      return;
    }

    const confirmed = window.confirm(
      'Revoke ALL MCP tokens for your account? This will disconnect every MCP client using these tokens.'
    );
    if (!confirmed) return;

    setMcpRevokingAll(true);
    try {
      await apiClient.request('DELETE', '/mcp/tokens');
      setMcpTokens([]);
      showSuccess('MCP tokens revoked', 'All MCP tokens have been revoked.');
    } catch (err: unknown) {
      const errorObject = err as { backendMessage?: string; message?: string };
      const message =
        errorObject?.backendMessage ||
        errorObject?.message ||
        'Unable to revoke MCP tokens.';
      showError('MCP revoke failed', message);
    } finally {
      setMcpRevokingAll(false);
    }
  }, [mcpTokens.length, showError, showSuccess, canMcpManage]);

  // ---------------------------------------------------------------------------
  // Copy MCP Token
  // ---------------------------------------------------------------------------

  const copyMcpToken = useCallback(async () => {
    if (!createdMcpToken?.token) return;
    try {
      await navigator.clipboard.writeText(createdMcpToken.token);
      setCopiedKey('mcp-created-token');
      window.setTimeout(() => setCopiedKey(null), 2000);
      showSuccess('Copied', 'MCP token copied to clipboard.');
    } catch {
      showError('Copy failed', 'Unable to copy MCP token.');
    }
  }, [createdMcpToken, showError, showSuccess]);

  // ---------------------------------------------------------------------------
  // AI config handlers
  // ---------------------------------------------------------------------------

  const saveAiConfig = useCallback(async () => {
    if (!canAiUpdate) {
      showError('Permission denied', 'You do not have permission to change AI settings.');
      return;
    }

    const trimmedKey = aiConfig.apiKey.trim();
    const trimmedModel = aiConfig.selectedModel.trim() || DEFAULT_AI_CONFIG.selectedModel;

    if (!trimmedKey) {
      showError('Missing API key', 'Enter a Gemini API key before saving.');
      return;
    }
    if (trimmedKey.length < 20) {
      showError('Invalid API key', 'That key looks too short. Double-check the value.');
      return;
    }

    try {
      const res: any = await apiClient.request('PUT', '/ai/assistant/config', {
        api_key: trimmedKey,
        model: trimmedModel,
      });
      try {
        window.localStorage.setItem(BILL_EXTRACT_STORAGE_KEY, JSON.stringify({
          apiKey: trimmedKey, selectedModel: trimmedModel, provider: 'gemini', updatedAt: Date.now(),
        }));
      } catch { /* server-side assistant config has already been saved */ }
      setAiServerConfigured(true);
      if (res?.data?.masked_key) {
        setAiMaskedKey(res.data.masked_key);
      } else {
        setAiMaskedKey(trimmedKey.slice(0, 6) + '...' + trimmedKey.slice(-4));
      }
      showSuccess(
        'AI settings saved to Database',
        'Gemini key and model saved in database. All AI chat, voice, and agents are updated.'
      );
    } catch (error: any) {
      showError('Save failed', error?.backendMessage || error?.message || 'Unable to save server-side AI settings.');
    }
  }, [aiConfig, showError, showSuccess, canAiUpdate]);

  const clearAiConfig = useCallback(async () => {
    if (!canAiUpdate) {
      showError('Permission denied', 'You do not have permission to change AI settings.');
      return;
    }

    const confirmed = window.confirm(
      'Clear AI configuration? This removes the server-side assistant key and the scanner key from this browser.'
    );
    if (!confirmed) return;

    try {
      await apiClient.request('DELETE', '/ai/assistant/config');
    } catch (error: any) {
      showError('Clear failed', error?.backendMessage || error?.message || 'Unable to clear server AI settings.');
      return;
    }

    try {
      window.localStorage.removeItem(BILL_EXTRACT_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    setAiConfig(DEFAULT_AI_CONFIG);
    setAiServerConfigured(false);
    setAiMaskedKey(null);
    setAiTestResult(null);
    setShowAiKey(false);
    showSuccess('AI settings cleared', 'The stored API key has been removed.');
  }, [showSuccess, showError, canAiUpdate]);

  const testAiConnection = useCallback(async () => {
    if (!canAiView) {
      showError('Permission denied', 'You do not have permission to test AI settings.');
      return;
    }

    const trimmedKey = aiConfig.apiKey.trim();
    if (!trimmedKey && !aiServerConfigured) {
      showError('Missing API key', 'Enter a Gemini API key first.');
      return;
    }

    setAiTesting(true);
    setAiTestResult(null);

    try {
      const result: any = await apiClient.request('POST', '/ai/assistant/test', {
        api_key: trimmedKey,
        model: aiConfig.selectedModel,
      });
      setAiTestResult({
        ok: true,
        message: result?.message || `Gemini ${aiConfig.selectedModel} is responding.`,
      });
    } catch (err) {
      setAiTestResult({
        ok: false,
        message:
          err && typeof err === 'object' && 'backendMessage' in err
            ? String((err as any).backendMessage)
            : err instanceof Error
            ? err.message
            : 'Unable to reach the Gemini API.',
      });
    } finally {
      setAiTesting(false);
    }
  }, [aiConfig.apiKey, aiConfig.selectedModel, showError, canAiView]);

  // ---------------------------------------------------------------------------
  // Effects
  // ---------------------------------------------------------------------------

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    if (activeTab === 'api') {
      void loadMcpTokens();
      void checkMcpStatus();
    }
  }, [activeTab, loadMcpTokens, checkMcpStatus]);

  useEffect(() => {
    if (activeTab !== 'providers' || !canViewProviders) return;
    void loadProviderSettings();
    const interval = window.setInterval(() => void loadProviderSettings(false), 5000);
    return () => window.clearInterval(interval);
  }, [activeTab, canViewProviders, loadProviderSettings]);

  // ---------------------------------------------------------------------------
  // Tab availability (RBAC)
  // ---------------------------------------------------------------------------

  const availableTabs = useMemo<ActiveTab[]>(() => {
    const tabs: ActiveTab[] = [];
    if (canViewSettings) tabs.push('settings');
    if (canPrinterView) tabs.push('printer');
    if (canViewSettings) tabs.push('applications');
    if (canAiView) tabs.push('ai');
    if (canApiView) tabs.push('api');
    if (canSecurityView) tabs.push('security');
    if (canViewSettings || canViewScheduledJobs) tabs.push('operations');
    if (canViewProviders) tabs.push('providers');
    if (canWhatsAppView) tabs.push('whatsapp');
    if (canSmsView) tabs.push('sms');
    if (canMaintenanceView) tabs.push('maintenance');
    return tabs;
  }, [canViewSettings, canPrinterView, canAiView, canApiView, canSecurityView, canViewScheduledJobs, canViewProviders, canWhatsAppView, canSmsView, canMaintenanceView]);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'scheduled-jobs' || tabParam === 'cron' || tabParam === 'operations') {
      setActiveTab('operations');
    } else if (tabParam && availableTabs.includes(tabParam as ActiveTab)) {
      setActiveTab(tabParam as ActiveTab);
    }
  }, [searchParams, availableTabs]);

  useEffect(() => {
    if (availableTabs.length === 0) return;
    if (!availableTabs.includes(activeTab)) {
      setActiveTab(availableTabs[0]);
    }
  }, [availableTabs, activeTab]);

  // ---------------------------------------------------------------------------
  // Grouped settings
  // ---------------------------------------------------------------------------

  const groupedSettings = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = settings.filter(
      (setting) =>
        setting.key.toLowerCase().includes(query) ||
        (setting.description || '').toLowerCase().includes(query)
    );

    return filtered.reduce<Record<string, SettingItem[]>>((accumulator, item) => {
      const group = item.group || 'general';
      if (!accumulator[group]) accumulator[group] = [];
      accumulator[group].push(item);
      return accumulator;
    }, {});
  }, [settings, search]);

  const totalSettings = settings.length;
  const visibleSettings = Object.values(groupedSettings).reduce(
    (sum, items) => sum + items.length,
    0
  );

  // ---------------------------------------------------------------------------
  // Setting handlers
  // ---------------------------------------------------------------------------

  const handleValueChange = useCallback(
    (id: number, value: string) => {
      if (!canUpdateSettings) return;
      setSettings((current) =>
        current.map((item) => (item.id === id ? { ...item, value } : item))
      );
    },
    [canUpdateSettings]
  );

  const saveSetting = useCallback(
    async (setting: SettingItem) => {
      if (!canUpdateSettings) {
        showError('Permission denied', 'You do not have permission to edit settings.');
        return;
      }

      setSaving((previous) => ({ ...previous, [setting.key]: true }));
      try {
        if (setting.type === 'number' && Number.isNaN(Number(setting.value))) {
          throw new Error('Invalid number.');
        }
        if (setting.type === 'json') {
          JSON.parse(setting.value);
        }

        const safeValue =
          setting.type === 'boolean'
            ? setting.value === 'true'
              ? 'true'
              : 'false'
            : setting.value;

        await apiClient.request('PUT', `/settings/${encodeURIComponent(setting.key)}`, {
          value: safeValue,
          group: setting.group,
          description: setting.description,
          is_public: setting.is_public,
        });

        showSuccess('Saved', `${setting.key} updated.`);
      } catch (err: unknown) {
        const errorObject = err as { backendMessage?: string; message?: string };
        const message =
          errorObject?.backendMessage || errorObject?.message || 'Save failed.';
        showError('Save failed', message);
        setSettings((current) =>
          current.map((item) =>
            item.id === setting.id
              ? { ...item, value: String(item.defaultValue ?? '') }
              : item
          )
        );
      } finally {
        setSaving((previous) => ({ ...previous, [setting.key]: false }));
      }
    },
    [showSuccess, showError, canUpdateSettings]
  );

  const saveAll = useCallback(async () => {
    if (!canUpdateSettings) {
      showError('Permission denied', 'You do not have permission to edit settings.');
      return;
    }

    const changed = settings.filter((setting) => setting.value !== setting.defaultValue);
    if (changed.length === 0) {
      showSuccess('No changes', 'All settings are up to date.');
      return;
    }

    let successCount = 0;
    for (const setting of changed) {
      setSaving((previous) => ({ ...previous, [setting.key]: true }));
      try {
        await apiClient.request('PUT', `/settings/${encodeURIComponent(setting.key)}`, {
          value: setting.value,
          group: setting.group,
          description: setting.description,
          is_public: setting.is_public,
        });
        successCount++;
      } catch (err: unknown) {
        const errorObject = err as { backendMessage?: string; message?: string };
        showError(
          `Failed to save ${setting.key}`,
          errorObject?.backendMessage || errorObject?.message || 'Error'
        );
      } finally {
        setSaving((previous) => ({ ...previous, [setting.key]: false }));
      }
    }

    if (successCount > 0) {
      showSuccess('Saved', `${successCount} setting(s) updated.`);
      await loadSettings();
    }
  }, [settings, showSuccess, showError, loadSettings, canUpdateSettings]);

  const createSetting = useCallback(async () => {
    if (!canCreate) {
      showError('Permission denied', 'You do not have permission to create settings.');
      return;
    }

    const key = newSetting.key.trim();
    if (!key) {
      showError('Missing key', 'Setting key is required.');
      return;
    }

    setSaving((previous) => ({ ...previous, new: true }));
    try {
      await apiClient.request('POST', '/settings', { ...newSetting, key });
      showSuccess('Created', `Setting ${key} added.`);
      setShowAddModal(false);
      setNewSetting({ key: '', value: '', group: 'general', description: '', is_public: false });
      await loadSettings();
    } catch (err: unknown) {
      const errorObject = err as { backendMessage?: string; message?: string };
      showError(
        'Create failed',
        errorObject?.backendMessage || errorObject?.message || 'Failed to create setting.'
      );
    } finally {
      setSaving((previous) => ({ ...previous, new: false }));
    }
  }, [newSetting, showSuccess, showError, loadSettings, canCreate]);

  const deleteSetting = useCallback(
    async (key: string) => {
      if (!canDelete) {
        showError('Permission denied', 'You do not have permission to delete settings.');
        return;
      }

      const confirmed = window.confirm(`Delete setting "${key}"?`);
      if (!confirmed) return;
      try {
        await apiClient.request('DELETE', `/settings/${encodeURIComponent(key)}`);
        showSuccess('Deleted', `${key} removed.`);
        await loadSettings();
      } catch (err: unknown) {
        const errorObject = err as { backendMessage?: string; message?: string };
        showError(
          'Delete failed',
          errorObject?.backendMessage || errorObject?.message || 'Error'
        );
      }
    },
    [showSuccess, showError, loadSettings, canDelete]
  );

  // ---------------------------------------------------------------------------
  // Voice
  // ---------------------------------------------------------------------------

  const saveVoiceSettings = useCallback(async () => {
    if (!canVoiceUpdate) {
      showError('Permission denied', 'You do not have permission to update voice settings.');
      return;
    }

    const voiceEntries = Object.entries(voiceConfig).map(([key, value]) => ({
      key,
      value,
      group: 'voice',
      description: 'AI voice configuration for free and paid TTS providers.',
      is_public: false,
    }));

    try {
      setSaving((previous) => ({ ...previous, voice: true }));
      await apiClient.request('POST', '/settings/bulk', { settings: voiceEntries });
      showSuccess('Voice settings saved', 'The AI voice connection settings were updated.');
      await loadSettings();
    } catch (err: unknown) {
      const errorObject = err as { backendMessage?: string; message?: string };
      showError(
        'Voice settings failed',
        errorObject?.backendMessage || errorObject?.message || 'Unable to save voice settings.'
      );
    } finally {
      setSaving((previous) => ({ ...previous, voice: false }));
    }
  }, [voiceConfig, showSuccess, showError, loadSettings, canVoiceUpdate]);

  const testVoiceConnection = useCallback(async () => {
    if (!canVoiceView) return;
    primeSpeechEngine();
    setVoiceTestMessage('Testing configured speech provider…');
    try {
      // Normalise the stored provider setting into a value the API accepts.
      const providerArg: SpeechProviderArg = normalizeSpeechProvider(
        voiceConfig.voice_tts_provider
      );

      const response: any = await apiClient.generateAiSpeech(
        'Your business assistant is ready.',
        providerArg,
        voiceConfig.voice_default_language,
      );
      const payload = response?.data ?? response;
      const source = payload?.source || payload?.provider || 'unknown';
      setVoiceTestMessage(
        source === 'cloud'
          ? 'ElevenLabs voice API responded successfully. Playing test audio…'
          : `Speech API responded using ${source} voice. Playing test audio…`
      );
      showSuccess(
        'Voice connection ready',
        source === 'cloud'
          ? 'ElevenLabs returned audio successfully. Playing sound…'
          : `Using ${source} speech output. Playing sound…`
      );

      // Audibly play the test speech through physical speakers
      if (payload?.audio_base64) {
        try {
          await playAudioBase64(payload.audio_base64, payload.mime_type || 'audio/mpeg');
        } catch {
          playSpeech('Your business assistant is ready.', {
            lang: voiceConfig.voice_default_language || 'en-US',
            rate: Number(voiceConfig.voice_speed) || 1.0,
          });
        }
      } else {
        playSpeech('Your business assistant is ready.', {
          lang: voiceConfig.voice_default_language || 'en-US',
          rate: Number(voiceConfig.voice_speed) || 1.0,
        });
      }
    } catch (error: any) {
      const message = error?.backendMessage || error?.message || 'Voice provider test failed.';
      setVoiceTestMessage(message);
      showError('Voice test failed', message);
    }
  }, [canVoiceView, voiceConfig.voice_tts_provider, voiceConfig.voice_default_language, voiceConfig.voice_speed, showSuccess, showError]);

  // ---------------------------------------------------------------------------
  // Printer
  // ---------------------------------------------------------------------------

  const savePrinterSettings = useCallback(async () => {
    if (!canPrinterUpdate) {
      showError('Permission denied', 'You do not have permission to update printer settings.');
      return;
    }

    setSaving((previous) => ({ ...previous, printer: true }));
    try {
      for (const [key, value] of Object.entries(printerSettings)) {
        await apiClient.request('PUT', `/settings/${encodeURIComponent(key)}`, {
          value,
          group: 'printer',
          description: 'Printer configuration for thermal / A4 printing.',
          is_public: false,
        });
      }
      showSuccess('Printer settings saved', 'Default format and connection saved successfully.');
      await loadSettings();
    } catch (err: unknown) {
      const errorObject = err as { backendMessage?: string; message?: string };
      showError(
        'Printer settings failed',
        errorObject?.backendMessage || errorObject?.message || 'Unable to save printer settings.'
      );
    } finally {
      setSaving((previous) => ({ ...previous, printer: false }));
    }
  }, [printerSettings, showSuccess, showError, loadSettings, canPrinterUpdate]);

  // ---------------------------------------------------------------------------
  // Bluetooth
  // ---------------------------------------------------------------------------

  const scanBluetoothPrinters = useCallback(async () => {
    if (!canPrinterUpdate) {
      showError('Permission denied', 'You do not have permission to configure printers.');
      return;
    }

    if (!('bluetooth' in navigator)) {
      showError(
        'Bluetooth not supported',
        'This browser does not support Web Bluetooth. Use a Chromium-based browser.'
      );
      return;
    }

    setScanningBluetooth(true);
    setBluetoothDevices([]);

    try {
      const bluetooth = navigator.bluetooth;
      const device = await bluetooth.requestDevice({
        filters: [{ services: ['000018f0-0000-1000-8000-00805f9b34fb'] }],
        optionalServices: [
          '000018f0-0000-1000-8000-00805f9b34fb',
          '000018f1-0000-1000-8000-00805f9b34fb',
        ],
      });
      setBluetoothDevices([device]);
      showSuccess(
        'Bluetooth device found',
        `Selected: ${device.name || 'Unnamed printer'}`
      );
    } catch (err: unknown) {
      const errorObject = err as { name?: string; message?: string };
      if (errorObject?.name === 'NotFoundError') {
        showError('No device selected', 'Scan cancelled.');
      } else {
        showError(
          'Bluetooth scan failed',
          errorObject?.message || 'Unable to find printers.'
        );
      }
    } finally {
      setScanningBluetooth(false);
    }
  }, [showSuccess, showError, canPrinterUpdate]);

  const connectBluetoothDevice = useCallback(
    async (device: BluetoothDevice) => {
      if (!canPrinterUpdate) {
        showError('Permission denied', 'You do not have permission to configure printers.');
        return;
      }

      setConnectingDevice(device.id);
      try {
        const server = await device.gatt?.connect();
        if (!server) throw new Error('GATT server unavailable.');

        setConnectedDevice(device);
        setPrinterSettings((previous) => ({
          ...previous,
          printer_is_connected: 'true',
          printer_bluetooth_device_id: device.id,
          printer_bluetooth_device_name: device.name || 'Unknown Printer',
          printer_last_connected: new Date().toISOString(),
        }));
        try { localStorage.setItem(PRINTER_STORAGE_KEY, JSON.stringify({ ...printerSettings, printer_is_connected: 'true', printer_bluetooth_device_id: device.id, printer_bluetooth_device_name: device.name || 'Unknown Printer', printer_last_connected: new Date().toISOString() })); } catch {}
        showSuccess('Connected', `Connected to ${device.name || 'printer'}.`);
      } catch (err: unknown) {
        const errorObject = err as { message?: string };
        showError('Connection failed', errorObject?.message || 'Could not connect.');
      } finally {
        setConnectingDevice(null);
      }
    },
    [showSuccess, showError, canPrinterUpdate]
  );

  const disconnectBluetooth = useCallback(async () => {
    if (!canPrinterUpdate) {
      showError('Permission denied', 'You do not have permission to configure printers.');
      return;
    }

    if (connectedDevice?.gatt?.connected) {
      connectedDevice.gatt.disconnect();
    }
    setConnectedDevice(null);
    setPrinterSettings((previous) => ({
      ...previous,
      printer_is_connected: 'false',
      printer_bluetooth_device_id: '',
      printer_bluetooth_device_name: '',
    }));
    showSuccess('Disconnected', 'Bluetooth printer disconnected.');
  }, [connectedDevice, showSuccess, showError, canPrinterUpdate]);

  // ---------------------------------------------------------------------------
  // Clipboard
  // ---------------------------------------------------------------------------

  const copyToClipboard = useCallback(
    async (key: string, value: string) => {
      try {
        await navigator.clipboard.writeText(value);
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey(null), 1500);
      } catch {
        showError('Copy failed', 'Unable to copy to clipboard.');
      }
    },
    [showError]
  );

  // ---------------------------------------------------------------------------
  // Input renderer
  // ---------------------------------------------------------------------------

  const renderInput = (setting: SettingItem) => {
    const commonClasses =
      'w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white';
    const safeValue = String(setting.value ?? '');
    const disabled = !canUpdateSettings;

    switch (setting.type) {
      case 'boolean':
        return (
          <button
            type="button"
            onClick={() =>
              handleValueChange(setting.id, setting.value === 'true' ? 'false' : 'true')
            }
            disabled={disabled}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
              setting.value === 'true' ? 'bg-emerald-500' : 'bg-slate-300'
            } ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
            aria-pressed={setting.value === 'true'}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                setting.value === 'true' ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        );

      case 'color':
        return (
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={safeValue.startsWith('#') ? safeValue : '#000000'}
              onChange={(event) => handleValueChange(setting.id, event.target.value)}
              disabled={disabled}
              className="h-10 w-14 cursor-pointer rounded border border-slate-300 disabled:cursor-not-allowed disabled:opacity-60"
              aria-label={`${setting.key} color`}
            />
            <input
              type="text"
              value={safeValue}
              onChange={(event) => handleValueChange(setting.id, event.target.value)}
              disabled={disabled}
              className={commonClasses}
            />
          </div>
        );

      case 'number':
        return (
          <input
            type="number"
            value={safeValue}
            onChange={(event) => handleValueChange(setting.id, event.target.value)}
            disabled={disabled}
            className={commonClasses}
          />
        );

      case 'json':
        return (
          <textarea
            rows={3}
            value={safeValue}
            onChange={(event) => handleValueChange(setting.id, event.target.value)}
            disabled={disabled}
            className={`${commonClasses} font-mono text-xs`}
          />
        );

      case 'select':
        return (
          <select
            value={safeValue}
            onChange={(event) => handleValueChange(setting.id, event.target.value)}
            disabled={disabled}
            className={commonClasses}
          >
            {setting.options?.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        );

      default:
        return (
          <input
            type="text"
            value={safeValue}
            onChange={(event) => handleValueChange(setting.id, event.target.value)}
            disabled={disabled}
            className={commonClasses}
          />
        );
    }
  };

  // ---------------------------------------------------------------------------
  // RBAC page gate
  // ---------------------------------------------------------------------------

  if (loadingUser && !isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f7fb]">
        <div className="rounded-2xl bg-white px-6 py-5 text-sm text-slate-600 shadow-sm">
          Loading permissions…
        </div>
      </div>
    );
  }

  if (!isAuthenticated || availableTabs.length === 0) {
    return <AccessRestricted />;
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="min-h-full bg-[#f5f7fb] p-3 text-slate-800 sm:p-4 lg:p-6 mx-auto w-full max-w-[1900px]">
      {/* Header */}
      <div className="mb-6 flex flex-col justify-between gap-5 rounded-3xl bg-slate-950 px-5 py-6 shadow-xl shadow-slate-300/50 sm:flex-row sm:items-center md:px-8 md:py-7">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            System Configuration
          </div>

          <h1 className="flex items-center gap-3 text-2xl font-bold tracking-tight text-white md:text-3xl">
            <FiSettings className="text-emerald-300" />
            Settings
            <span className="ml-2 text-sm font-normal text-emerald-100/70">
              Control Center
            </span>
          </h1>

          <p className="text-sm text-slate-300">
            Manage application settings, printer, AI, API, MCP access and security.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => activeTab === 'providers' ? void loadProviderSettings() : void loadSettings()}
            className="rounded-xl bg-white/10 px-3 py-2 text-sm font-medium text-white ring-1 ring-white/15 hover:bg-white/20 disabled:opacity-60"
            disabled={activeTab === 'providers' ? providersLoading : loading}
          >
            <FiRefreshCw
              className={(activeTab === 'providers' ? providersLoading : loading) ? 'mr-1 inline animate-spin' : 'mr-1 inline'}
              size={14}
            />
            Refresh
          </button>

          {canUpdateSettings && (
            <button
              type="button"
              onClick={() => void saveAll()}
              className="rounded-xl bg-white/10 px-3 py-2 text-sm font-medium text-white ring-1 ring-white/15 hover:bg-white/20"
            >
              <FiSave className="mr-1 inline" size={14} />
              Save All
            </button>
          )}

          {canCreate && (
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="rounded-xl bg-emerald-400 px-3 py-2 text-sm font-medium text-slate-950 shadow-md shadow-emerald-500/20 hover:bg-emerald-300"
            >
              <FiPlus className="mr-1 inline" size={14} />
              Add Setting
            </button>
          )}
        </div>
      </div>

      {/* Tabs — mobile-horizontal-scroll */}
      <div className="mb-6 overflow-x-auto rounded-2xl bg-white/70 p-1.5 shadow-sm ring-1 ring-slate-200/80 backdrop-blur-sm dark:bg-slate-900/70 dark:ring-slate-700/60">
        <div className="flex min-w-max gap-1">
          {availableTabs.includes('settings') && (
            <button
              type="button"
              onClick={() => switchTab('settings')}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                activeTab === 'settings'
                  ? 'bg-slate-900 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <FiSettings size={13} />
              <span>General</span>
            </button>
          )}

          {availableTabs.includes('providers') && (
            <button
              type="button"
              onClick={() => switchTab('providers')}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                activeTab === 'providers'
                  ? 'bg-slate-900 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <FiRadio size={13} />
              <span>Providers</span>
            </button>
          )}

          {availableTabs.includes('printer') && (
            <button
              type="button"
              onClick={() => switchTab('printer')}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                activeTab === 'printer'
                  ? 'bg-cyan-700 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <FiPrinter size={13} />
              <span>Printer</span>
            </button>
          )}

          {availableTabs.includes('applications') && (
            <button
              type="button"
              onClick={() => switchTab('applications')}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                activeTab === 'applications'
                  ? 'bg-slate-900 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <FiSmartphone size={13} />
              <span>Mobile Apps</span>
            </button>
          )}

          {availableTabs.includes('ai') && (
            <button
              type="button"
              onClick={() => switchTab('ai')}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                activeTab === 'ai'
                  ? 'bg-violet-700 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <FiZap size={13} />
              <span>AI Engine</span>
            </button>
          )}

          {availableTabs.includes('api') && (
            <button
              type="button"
              onClick={() => switchTab('api')}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                activeTab === 'api'
                  ? 'bg-emerald-700 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <FiCode size={13} />
              <span>API &amp; MCP</span>
            </button>
          )}

          {availableTabs.includes('security') && (
            <button
              type="button"
              onClick={() => switchTab('security')}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                activeTab === 'security'
                  ? 'bg-rose-700 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <FiShield size={13} />
              <span>Security</span>
            </button>
          )}

          {availableTabs.includes('operations') && (
            <button
              type="button"
              onClick={() => switchTab('operations')}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                activeTab === 'operations'
                  ? 'bg-amber-700 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              title="Scheduled tasks, live telemetry, queue health, cPanel cron setup"
            >
              <FiClock size={13} />
              <span>Cron &amp; Jobs</span>
            </button>
          )}

          {availableTabs.includes('whatsapp') && (
            <button
              type="button"
              onClick={() => switchTab('whatsapp')}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                activeTab === 'whatsapp'
                  ? 'bg-green-700 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <FiMessageSquare size={13} />
              <span>WhatsApp</span>
            </button>
          )}

          {availableTabs.includes('sms') && (
            <button
              type="button"
              onClick={() => switchTab('sms')}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                activeTab === 'sms'
                  ? 'bg-cyan-700 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <FiSmartphone size={13} />
              <span>Fast2SMS</span>
            </button>
          )}

          {availableTabs.includes('maintenance') && (
            <button
              type="button"
              onClick={() => switchTab('maintenance')}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                activeTab === 'maintenance'
                  ? 'bg-rose-700 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              title="System Maintenance Mode, Scheduling, Bypass RBAC & Audit History"
            >
              <FiTool size={13} />
              <span>Maintenance Mode</span>
            </button>
          )}
        </div>
      </div>

      {/* Search + Quick Stats */}
      {activeTab === 'settings' && (
        <div className="mb-6 space-y-3">
          {/* Stats bar */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Total Settings</p>
              <p className="mt-0.5 text-xl font-bold text-slate-800 dark:text-white">{totalSettings}</p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Groups</p>
              <p className="mt-0.5 text-xl font-bold text-slate-800 dark:text-white">{Object.keys(groupedSettings).length}</p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Visible</p>
              <p className="mt-0.5 text-xl font-bold text-emerald-600">{visibleSettings}</p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Changed</p>
              <p className="mt-0.5 text-xl font-bold text-amber-600">
                {settings.filter((s) => s.value !== s.defaultValue).length}
              </p>
            </div>
          </div>
          {/* Search + actions */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search settings by key or description…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-emerald-500"
              />
            </div>
            {canUpdateSettings && (
              <button
                type="button"
                onClick={() => {
                  const exportData = JSON.stringify(settings.map(({ key, value, group, description }) => ({ key, value, group, description })), null, 2);
                  void navigator.clipboard.writeText(exportData);
                }}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                title="Export all settings as JSON to clipboard"
              >
                <FiCopy size={13} />
                Export JSON
              </button>
            )}
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-700">
          <FiAlertCircle size={20} />
          {error}
        </div>
      )}

      {activeTab === 'providers' && (
        <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col justify-between gap-4 bg-slate-950 px-6 py-5 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">
                Channel Dispatchers
              </p>
              <h2 className="mt-1 flex items-center gap-2 text-xl font-bold text-white">
                <FiRadio className="text-emerald-300" size={20} />
                Notification Providers
              </h2>
              <p className="mt-1 text-xs text-slate-300">Email, SMS, WhatsApp and messaging credentials managed by the server.</p>
            </div>
            {canConnectWhatsApp && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void connectWhatsApp()}
                  disabled={providerAction !== null}
                  className="rounded-xl bg-emerald-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-300 disabled:opacity-60"
                >
                  {providerAction === 'connect' ? 'Connecting…' : whatsappConnection?.ready ? 'Reconnect WhatsApp' : 'Connect WhatsApp'}
                </button>
                {canLogoutWhatsApp && whatsappConnection?.configured && (
                  <button
                    type="button"
                    onClick={() => void logoutWhatsApp()}
                    disabled={providerAction !== null}
                    className="rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60"
                  >
                    {providerAction === 'logout' ? 'Logging out…' : 'Logout'}
                  </button>
                )}
              </div>
            )}
          </div>

          {providerError && (
            <div role="alert" className="mx-5 mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              <FiAlertCircle className="mt-0.5 shrink-0" />
              <span>{providerError}</span>
            </div>
          )}

          <div className="divide-y divide-slate-100">
            {[
              { key: 'whatsapp', label: 'WhatsApp Web.js' },
              { key: 'email', label: 'Email' },
              { key: 'sms', label: 'SMS Gateway (Fast2SMS / Twilio)' },
              { key: 'push', label: 'Browser Push' },
              { key: 'in_app', label: 'In-App' },
            ].filter((provider) => provider.key === 'whatsapp' ? canViewWhatsAppProvider : canViewChannelProviders).map((provider) => {
              const channel = notificationProviders[provider.key];
              const session = provider.key === 'whatsapp' ? whatsappConnection : null;
              const configured = session?.configured ?? channel?.configured ?? false;
              const ready = session?.ready ?? channel?.ready ?? false;
              const detail = session
                ? session.last_error || whatsappStatusText(session.status)
                : channel?.detail || 'Provider status is unavailable.';
              const state = session
                ? session.status === 'ready' ? 'Connected' : session.status.replace(/_/g, ' ')
                : ready ? 'Ready' : configured ? 'Setup needed' : 'Not configured';

              return (
                <div key={provider.key}>
                  <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-800">{provider.label}</h3>
                        <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${ready ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : configured ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                          {state}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{detail}</p>
                      {provider.key === 'sms' && (
                        <div className="mt-2.5">
                          <button
                            type="button"
                            onClick={() => switchTab('sms')}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-300 bg-cyan-50 px-3.5 py-1.5 text-xs font-semibold text-cyan-800 transition hover:bg-cyan-100 dark:border-cyan-800 dark:bg-cyan-950/40 dark:text-cyan-300 dark:hover:bg-cyan-900/60"
                          >
                            <FiSmartphone size={13} />
                            Configure Fast2SMS Gateway &amp; Templates
                          </button>
                        </div>
                      )}
                      {provider.key === 'push' && channel?.subscriptions !== undefined && (
                        <p className="mt-1 text-[11px] text-slate-400">{channel.subscriptions} device subscriptions</p>
                      )}
                    </div>
                    {provider.key === 'whatsapp' && whatsappConnection?.status === 'qr_required' && (
                      <div className="w-full rounded-lg border border-slate-200 bg-slate-50 p-4 sm:w-72">
                        <p className="text-center text-xs font-semibold text-slate-700">Scan QR code with WhatsApp</p>
                        {whatsappQr ? (
                          <img src={whatsappQr} alt="WhatsApp connection QR code" className="mx-auto mt-3 h-40 w-40 bg-white p-2" />
                        ) : (
                          <p className="py-10 text-center text-xs text-slate-500">{providersLoading ? 'Loading current QR…' : 'Waiting for a current QR code…'}</p>
                        )}
                        <p className="mt-2 text-center text-[11px] text-slate-500">WhatsApp → Linked devices → Link a device → Scan QR code</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {providersLoading && (
            <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">Refreshing provider status…</div>
          )}
        </section>
      )}

      {/* SETTINGS TAB */}
      {activeTab === 'settings' &&
        (loading ? (
          <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            {[...Array(4)].map((_, index) => (
              <SkeletonCard key={index} />
            ))}
          </div>
        ) : (
          <div className="space-y-6">
            {/* Voice */}
            {canVoiceView && (
              <div className="rounded-2xl border border-violet-200 bg-gradient-to-r from-violet-50 via-white to-indigo-50 p-5 shadow-sm">
                <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-600">
                      AI Voice Connection
                    </p>
                    <h2 className="mt-1 text-xl font-bold text-slate-800">
                      Free and paid TTS setup
                    </h2>
                    <p className="text-sm text-slate-600">
                      Use browser speech for free or premium voice providers.
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <button type="button" onClick={() => void testVoiceConnection()} title="Make a short TTS request to confirm the selected provider and credentials." className="rounded-xl border border-violet-200 bg-white px-4 py-2 text-sm font-medium text-violet-700 hover:bg-violet-50">Test voice</button>
                    {canVoiceUpdate && (
                      <button type="button" onClick={() => void saveVoiceSettings()} disabled={saving.voice} className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-60">
                        {saving.voice ? 'Saving...' : 'Save voice config'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-5 grid gap-4 md:grid-cols-2">
                  <label className="text-sm text-slate-700">
                    <span className="mb-1 block font-medium">Provider</span>
                    <select
                      value={voiceConfig.voice_tts_provider}
                      onChange={(event) =>
                        setVoiceConfig((previous) => ({
                          ...previous,
                          voice_tts_provider: event.target.value,
                        }))
                      }
                      disabled={!canVoiceUpdate}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:ring-2 focus:ring-violet-200 disabled:cursor-not-allowed disabled:bg-slate-100"
                    >
                      <option value="auto">Auto</option>
                      <option value="browser">Browser (free)</option>
                      <option value="cloud">Premium</option>
                      <option value="elevenlabs">ElevenLabs</option>
                    </select>
                  </label>

                  <label className="text-sm text-slate-700">
                    <span className="mb-1 block font-medium">Default language</span>
                    <select
                      value={voiceConfig.voice_default_language}
                      onChange={(event) =>
                        setVoiceConfig((previous) => ({
                          ...previous,
                          voice_default_language: event.target.value,
                        }))
                      }
                      disabled={!canVoiceUpdate}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:ring-2 focus:ring-violet-200 disabled:cursor-not-allowed disabled:bg-slate-100"
                    >
                      <option value="en-US">English (US)</option>
                      <option value="hi-IN">Hindi</option>
                      <option value="en-GB">English (UK)</option>
                    </select>
                  </label>

                  <label className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={voiceConfig.voice_browser_enabled === 'true'}
                      onChange={(event) =>
                        setVoiceConfig((previous) => ({
                          ...previous,
                          voice_browser_enabled: String(event.target.checked),
                        }))
                      }
                      disabled={!canVoiceUpdate}
                      className="h-4 w-4 accent-violet-600"
                    />
                    Browser TTS enabled
                  </label>

                  <label className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={voiceConfig.voice_paid_enabled === 'true'}
                      onChange={(event) =>
                        setVoiceConfig((previous) => ({
                          ...previous,
                          voice_paid_enabled: String(event.target.checked),
                        }))
                      }
                      disabled={!canVoiceUpdate}
                      className="h-4 w-4 accent-violet-600"
                    />
                    Premium provider enabled
                  </label>

                  <label className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={voiceConfig.voice_auto_read_enabled === 'true'}
                      onChange={(event) =>
                        setVoiceConfig((previous) => ({
                          ...previous,
                          voice_auto_read_enabled: String(event.target.checked),
                        }))
                      }
                      disabled={!canVoiceUpdate}
                      className="h-4 w-4 accent-violet-600"
                    />
                    Auto-read assistant replies
                  </label>

                  <label className="text-sm text-slate-700">
                    <span className="mb-1 block font-medium">Voice speed</span>
                    <input
                      type="number"
                      min="0.6"
                      max="1.4"
                      step="0.05"
                      value={voiceConfig.voice_speed}
                      onChange={(event) =>
                        setVoiceConfig((previous) => ({
                          ...previous,
                          voice_speed: event.target.value,
                        }))
                      }
                      disabled={!canVoiceUpdate}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:ring-2 focus:ring-violet-200 disabled:cursor-not-allowed disabled:bg-slate-100"
                    />
                  </label>

                  <label className="text-sm text-slate-700 md:col-span-2">
                    <span className="mb-1 block font-medium" title="Create an API key in your ElevenLabs account. Save it here so the server can call Text to Speech; never share it in chat.">ElevenLabs API key ⓘ</span>
                    <input
                      type="password"
                      value={voiceConfig.elevenlabs_api_key}
                      onChange={(event) =>
                        setVoiceConfig((previous) => ({
                          ...previous,
                          elevenlabs_api_key: event.target.value,
                        }))
                      }
                      disabled={!canVoiceUpdate}
                      placeholder="Enter API key"
                      autoComplete="new-password"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:ring-2 focus:ring-violet-200 disabled:cursor-not-allowed disabled:bg-slate-100"
                    />
                  </label>

                  <label className="text-sm text-slate-700">
                    <span className="mb-1 block font-medium" title="Find the voice ID for the voice you want in ElevenLabs Voice Library or My Voices.">ElevenLabs voice ID ⓘ</span>
                    <input
                      type="text"
                      value={voiceConfig.elevenlabs_voice_id}
                      onChange={(event) =>
                        setVoiceConfig((previous) => ({
                          ...previous,
                          elevenlabs_voice_id: event.target.value,
                        }))
                      }
                      disabled={!canVoiceUpdate}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:ring-2 focus:ring-violet-200 disabled:cursor-not-allowed disabled:bg-slate-100"
                    />
                  </label>

                  <label className="text-sm text-slate-700">
                    <span className="mb-1 block font-medium" title="eleven_multilingual_v2 supports multilingual speech. Ensure your subscription supports the selected model.">ElevenLabs model ID ⓘ</span>
                    <input
                      type="text"
                      value={voiceConfig.elevenlabs_model_id}
                      onChange={(event) =>
                        setVoiceConfig((previous) => ({
                          ...previous,
                          elevenlabs_model_id: event.target.value,
                        }))
                      }
                      disabled={!canVoiceUpdate}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:ring-2 focus:ring-violet-200 disabled:cursor-not-allowed disabled:bg-slate-100"
                    />
                  </label>
                </div>
                <p className="mt-3 rounded-lg border border-violet-100 bg-violet-50 p-3 text-xs text-violet-900">Setup: enter the API key, voice ID and model; choose ElevenLabs (or Auto), enable Premium provider, then save. Use Test voice to confirm the server can return speech. Auto-read replies can also be enabled in the assistant voice panel.</p>
                {voiceTestMessage && <p role="status" className="mt-2 text-xs text-slate-600">{voiceTestMessage}</p>}
              </div>
            )}

            {/* General groups */}
            {settings.length === 0 ? (
              <div className="rounded-xl bg-white p-12 text-center shadow-sm">
                <FiSettings className="mx-auto mb-4 text-slate-300" size={48} />
                <h3 className="text-lg font-semibold text-slate-700">No settings found</h3>
                <p className="mt-2 text-slate-500">Get started by adding your first setting.</p>
              </div>
            ) : Object.keys(groupedSettings).length === 0 ? (
              <div className="rounded-xl bg-white p-12 text-center shadow-sm">
                <FiSearch className="mx-auto mb-3 text-slate-300" size={40} />
                <p className="text-slate-500">No settings match your search.</p>
              </div>
            ) : (
              Object.entries(groupedSettings).map(([group, items]) => {
                const meta = GROUP_META[group] || {
                  icon: '📁',
                  color: 'bg-slate-100 text-slate-700',
                };
                const isExpanded = expandedGroups[group] ?? false;

                return (
                  <div
                    key={group}
                    className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedGroups((previous) => ({
                          ...previous,
                          [group]: !previous[group],
                        }))
                      }
                      className="flex w-full items-center justify-between px-6 py-4 hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-3">
                        <span className={`rounded-lg px-2 py-1 text-lg ${meta.color}`}>
                          {meta.icon}
                        </span>
                        <div className="text-left">
                          <h2 className="font-semibold capitalize text-slate-800">
                            {group}
                          </h2>
                          <p className="text-xs text-slate-500">
                            {items.length} setting(s)
                          </p>
                        </div>
                      </div>
                      {isExpanded ? <FiChevronUp size={20} /> : <FiChevronDown size={20} />}
                    </button>

                    {isExpanded && (
                      <div className="border-t border-slate-200 px-6 py-5">
                        <div className="space-y-4">
                          {items.map((setting) => (
                            <div
                              key={setting.id}
                              className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                            >
                              <div className="mb-3 flex items-start justify-between gap-2">
                                <div className="flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="font-medium text-slate-800">
                                      {setting.key}
                                    </p>
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase ${
                                        setting.is_public
                                          ? 'bg-blue-100 text-blue-700'
                                          : 'bg-slate-200 text-slate-600'
                                      }`}
                                    >
                                      {setting.is_public ? 'Public' : 'Internal'}
                                    </span>
                                  </div>
                                  <p className="text-sm text-slate-500">
                                    {setting.description || 'No description available.'}
                                  </p>
                                </div>

                                <div className="flex gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void copyToClipboard(setting.key, setting.value)
                                    }
                                    className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600"
                                  >
                                    {copiedKey === setting.key ? (
                                      <FiCheck className="text-emerald-500" size={14} />
                                    ) : (
                                      <FiCopy size={14} />
                                    )}
                                  </button>
                                  {canDelete && (
                                    <button
                                      type="button"
                                      onClick={() => void deleteSetting(setting.key)}
                                      className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600"
                                    >
                                      <FiTrash2 className="text-rose-500" size={14} />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                                <div className="flex-1">{renderInput(setting)}</div>
                                {canUpdateSettings && (
                                  <button
                                    type="button"
                                    onClick={() => void saveSetting(setting)}
                                    disabled={saving[setting.key]}
                                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                                  >
                                    {saving[setting.key] ? (
                                      <FiRefreshCw className="animate-spin" size={14} />
                                    ) : (
                                      <FiSave size={14} />
                                    )}
                                    Save
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ))}

      {/* PRINTER TAB */}
      {activeTab === 'printer' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            {/* Printer header */}
            <div className="rounded-t-3xl bg-slate-950 px-6 py-5">
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">
                    Thermal / A4 Printer Setup
                  </p>
                  <h2 className="mt-1 flex items-center gap-2 text-xl font-bold text-white">
                    <FiPrinter className="text-cyan-300" size={20} />
                    Default Printer &amp; Bluetooth Connection
                  </h2>
                  <p className="mt-1 text-sm text-slate-300">
                    Select format and connect Bluetooth thermal printers.
                  </p>
                </div>

              {canPrinterUpdate && (
                <button
                  type="button"
                  onClick={() => void savePrinterSettings()}
                  disabled={saving.printer}
                  className="rounded-xl bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-300 disabled:opacity-60"
                >
                  {saving.printer ? 'Saving...' : 'Save printer settings'}
                </button>
              )}
              </div>
            </div>
            <div className="p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-200 bg-cyan-50/60 p-4 dark:border-cyan-900/40 dark:bg-cyan-950/20">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={printerSettings.printer_one_click_print === 'true'}
                  onChange={(e) => {
                    const updated = {
                      ...printerSettings,
                      printer_one_click_print: e.target.checked ? 'true' : 'false',
                    };
                    setPrinterSettings(updated);
                    try { localStorage.setItem(PRINTER_STORAGE_KEY, JSON.stringify(updated)); } catch {}
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
                />
                <div>
                  <span className="text-xs font-bold text-slate-800 sm:text-sm">One-Click Direct Printout</span>
                  <p className="text-[11px] text-slate-500">Bypass print format previews and print directly with 1 click on checkout.</p>
                </div>
              </label>

              <button
                type="button"
                onClick={() => {
                  const format = printerSettings.printer_default_format || 'A4';
                  const pw = window.open('', '_blank', 'width=420,height=600');
                  if (pw) {
                    pw.document.write(`
                      <html>
                        <head>
                          <title>Printer Test Receipt</title>
                          <style>
                            body { font-family: monospace; font-size: ${format === '58mm' ? '11px' : format === '80mm' ? '12px' : '14px'}; padding: 12px; max-width: ${format === '58mm' ? '58mm' : format === '80mm' ? '80mm' : '100%'}; margin: 0 auto; }
                            .center { text-align: center; }
                            .border { border-top: 1px dashed #333; border-bottom: 1px dashed #333; padding: 6px 0; margin: 8px 0; }
                            .row { display: flex; justify-content: space-between; margin: 2px 0; }
                          </style>
                        </head>
                        <body>
                          <div class="center">
                            <h3>NIXA ERP</h3>
                            <p>PRINTER HARDWARE TEST</p>
                          </div>
                          <div class="border">
                            <div class="row"><span>Format:</span><span>${format}</span></div>
                            <div class="row"><span>Mode:</span><span>${printerSettings.printer_connection_mode}</span></div>
                            <div class="row"><span>Device:</span><span>${printerSettings.printer_bluetooth_device_name || 'System Default'}</span></div>
                            <div class="row"><span>Status:</span><span>READY &amp; CONNECTED</span></div>
                            <div class="row"><span>Timestamp:</span><span>${new Date().toLocaleTimeString()}</span></div>
                          </div>
                          <div class="center">
                            <p>*** TEST SUCCESSFUL ***</p>
                            <p>v1.2.3 Production Ready</p>
                          </div>
                          <script>
                            window.onload = function() {
                              window.print();
                              window.onafterprint = function() { window.close(); };
                            };
                          </script>
                        </body>
                      </html>
                    `);
                    pw.document.close();
                  }
                }}
                className="flex items-center gap-1.5 rounded-xl border border-cyan-300 bg-white px-3.5 py-2 text-xs font-semibold text-cyan-800 shadow-sm hover:bg-cyan-50"
              >
                <FiPrinter size={14} /> Print Test Receipt
              </button>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <label className="text-sm text-slate-700">
                <span className="mb-1 block font-medium">Default Print Format</span>
                <select
                  value={printerSettings.printer_default_format}
                  onChange={(event) =>
                    setPrinterSettings((previous) => ({
                      ...previous,
                      printer_default_format: event.target.value,
                    }))
                  }
                  disabled={!canPrinterUpdate}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-200 disabled:cursor-not-allowed disabled:bg-slate-100"
                >
                  <option value="A4">A4 (Standard)</option>
                  <option value="58mm">58mm Thermal</option>
                  <option value="80mm">80mm Thermal</option>
                </select>
              </label>

              <label className="text-sm text-slate-700">
                <span className="mb-1 block font-medium">Connection Mode</span>
                <select
                  value={printerSettings.printer_connection_mode}
                  onChange={(event) =>
                    setPrinterSettings((previous) => ({
                      ...previous,
                      printer_connection_mode: event.target.value,
                    }))
                  }
                  disabled={!canPrinterUpdate}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-200 disabled:cursor-not-allowed disabled:bg-slate-100"
                >
                  <option value="browser">Browser Print</option>
                  <option value="bluetooth">Bluetooth Thermal</option>
                  <option value="system">System Printer</option>
                </select>
              </label>
            </div>

            <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="mb-4 flex items-center gap-2 font-semibold text-slate-800">
                <FiBluetooth className="text-cyan-600" size={18} />
                Bluetooth Printer
              </h3>

              <div className="mb-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => void scanBluetoothPrinters()}
                  disabled={scanningBluetooth || !canPrinterUpdate}
                  className="flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-700 disabled:opacity-60"
                >
                  {scanningBluetooth ? (
                    <FiLoader className="animate-spin" size={16} />
                  ) : (
                    <FiRadio size={16} />
                  )}
                  {scanningBluetooth ? 'Scanning...' : 'Scan for Bluetooth Printers'}
                </button>

                {connectedDevice && canPrinterUpdate && (
                  <button
                    type="button"
                    onClick={() => void disconnectBluetooth()}
                    className="flex items-center gap-2 rounded-lg border border-rose-300 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50"
                  >
                    <FiPower size={16} />
                    Disconnect
                  </button>
                )}
              </div>

              {bluetoothDevices.length > 0 ? (
                <div className="space-y-2">
                  {bluetoothDevices.map((device) => (
                    <div
                      key={device.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 p-3"
                    >
                      <div className="flex items-center gap-2">
                        <FiBluetooth className="text-slate-500" />
                        <span className="text-sm font-medium">
                          {device.name || 'Unnamed device'}
                        </span>
                      </div>
                      {canPrinterUpdate && (
                        <button
                          type="button"
                          onClick={() => void connectBluetoothDevice(device)}
                          disabled={connectingDevice === device.id}
                          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs text-white hover:bg-blue-700 disabled:opacity-60"
                        >
                          {connectingDevice === device.id ? 'Connecting...' : 'Connect'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  No devices found. Click Scan to search.
                </p>
              )}

              {connectedDevice && (
                <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                  <FiCheck className="text-emerald-600" />
                  <span className="text-sm">
                    Connected to{' '}
                    <strong>{connectedDevice.name || 'printer'}</strong>
                  </span>
                </div>
              )}

              {!('bluetooth' in navigator) && (
                <p className="mt-3 text-xs text-amber-600">
                  ⚠️ Web Bluetooth is not supported in this browser. Use a
                  Chromium-based browser.
                </p>
              )}
            </div>
            </div>{/* end p-6 inner content */}
          </div>{/* end rounded-3xl card */}
        </div>
      )}

      {/* AI TAB */}
      {activeTab === 'ai' && (
        <div className="space-y-6">
          <div className="rounded-3xl bg-slate-950 px-6 py-5 shadow-xl">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-300">
                  AI Provider Configuration
                </p>
                <h2 className="mt-1 flex items-center gap-2 text-xl font-bold text-white">
                  <FiCpu className="text-violet-300" size={20} />
                  AI API Key &amp; Model
                </h2>
                <p className="mt-1 max-w-2xl text-sm text-slate-300">
                  Powers the AI business assistant on the server and the purchase scanner.
                  The assistant key is encrypted before it is stored by the ERP.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={testAiConnection}
                  disabled={aiTesting || !aiConfig.apiKey.trim()}
                  className="inline-flex items-center gap-2 rounded-xl border border-violet-400/50 bg-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/20 disabled:opacity-60"
                >
                  {aiTesting ? (
                    <FiLoader className="animate-spin" size={15} />
                  ) : (
                    <FiPower size={15} />
                  )}
                  {aiTesting ? 'Testing…' : 'Test connection'}
                </button>

                {canAiUpdate && (
                  <button
                    type="button"
                    onClick={saveAiConfig}
                    className="inline-flex items-center gap-2 rounded-xl bg-violet-500 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-400"
                  >
                    <FiSave size={15} />
                    Save AI settings
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="grid gap-5 md:grid-cols-2">
              <label className="text-sm text-slate-700">
                <span className="mb-1 block font-medium">Provider</span>
                <select
                  value={aiConfig.provider}
                  onChange={(event) =>
                    setAiConfig((previous) => ({
                      ...previous,
                      provider: event.target.value as 'gemini',
                    }))
                  }
                  disabled={!canAiUpdate}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 disabled:cursor-not-allowed disabled:bg-slate-100"
                >
                  <option value="gemini">Google Gemini</option>
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  Gemini powers business chat; use the Voice tab to configure ElevenLabs speech output.
                </p>
              </label>

              <label className="text-sm text-slate-700">
                <span className="mb-1 block font-medium">Model</span>
                <select
                  value={aiConfig.selectedModel}
                  onChange={(event) =>
                    setAiConfig((previous) => ({
                      ...previous,
                      selectedModel: event.target.value,
                    }))
                  }
                  disabled={!canAiUpdate}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 disabled:cursor-not-allowed disabled:bg-slate-100"
                >
                  {/* If the stored model is not in the list, add it so the user can see what's saved */}
                  {!AI_MODEL_OPTIONS.some((option) => option.value === aiConfig.selectedModel) &&
                    aiConfig.selectedModel.trim() !== '' && (
                      <option value={aiConfig.selectedModel}>
                        {aiConfig.selectedModel} (currently saved)
                      </option>
                    )}
                  {AI_MODEL_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  The assistant automatically disables thinking tokens for 2.5 / 2.0
                  probes so the connection test always sees real text.
                </p>
              </label>

              <label className="text-sm text-slate-700 md:col-span-2">
                <span className="mb-1 block font-medium">API Key</span>
                <div className="relative">
                  <input
                    type={showAiKey ? 'text' : 'password'}
                    value={aiConfig.apiKey}
                    onChange={(event) =>
                      setAiConfig((previous) => ({
                        ...previous,
                        apiKey: event.target.value,
                      }))
                    }
                    disabled={!canAiUpdate}
                    placeholder={aiMaskedKey ? `Key saved in DB: ${aiMaskedKey} (paste new key to update)` : 'Paste Gemini API key (AIzaSy...)'}
                    autoComplete="new-password"
                    spellCheck={false}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pr-10 font-mono text-xs outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 disabled:cursor-not-allowed disabled:bg-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAiKey((previous) => !previous)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    aria-label={showAiKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showAiKey ? <FiEyeOff size={14} /> : <FiEye size={14} />}
                  </button>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Get a key from{' '}
                  <a
                    href="https://aistudio.google.com/app/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-violet-600 underline-offset-2 hover:underline"
                  >
                    Google AI Studio
                  </a>
                  . Saving securely configures server-side AI chat and keeps the scanner preference here (key{' '}
                  <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px]">
                    {BILL_EXTRACT_STORAGE_KEY}
                  </code>
                  ).
                </p>
              </label>
            </div>

            <div className={`mt-4 rounded-lg border p-3 text-xs ${aiServerConfigured ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
              <div className="font-semibold mb-0.5">
                {aiServerConfigured ? '✓ AI Configured in Database (No .env dependency)' : '⚠ AI Not Configured in Database'}
              </div>
              <div>
                {aiServerConfigured
                  ? `Active Model: ${aiConfig.selectedModel || 'gemini-3-flash-preview'}${aiMaskedKey ? ` · Stored Key: ${aiMaskedKey}` : ''}. All assistant chat, voice agent, and insights load directly from database settings.`
                  : 'Enter a Gemini key, pick a model, test the connection, and save directly to the database.'}
              </div>
            </div>

            {aiTestResult && (
              <div
                className={`mt-4 flex items-start gap-2 rounded-lg border p-3 text-xs ${
                  aiTestResult.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {aiTestResult.ok ? (
                  <FiCheckCircle className="mt-0.5 shrink-0" size={14} />
                ) : (
                  <FiAlertCircle className="mt-0.5 shrink-0" size={14} />
                )}
                <span className="break-words">{aiTestResult.message}</span>
              </div>
            )}

            {canAiUpdate && (
              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={clearAiConfig}
                  className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
                >
                  <FiTrash2 size={13} />
                  Clear configuration
                </button>
                <span className="text-xs text-slate-500">
                  Removes the server-side assistant key and this browser’s scanner key.
                </span>
              </div>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <FiShield className="mb-2 text-emerald-600" />
              <h4 className="font-semibold text-slate-800">Assistant key encrypted</h4>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                The assistant sends requests through the ERP server. Its API key is encrypted in application settings and is never returned by the config endpoint.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <FiZap className="mb-2 text-violet-600" />
              <h4 className="font-semibold text-slate-800">Shared with AI scanner</h4>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                The Purchase page reads these settings automatically when you click
                "Scan with AI".
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <FiKey className="mb-2 text-amber-600" />
              <h4 className="font-semibold text-slate-800">Rotate often</h4>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Treat the API key like a password. Revoke and regenerate it in Google AI
                Studio if it ever leaks.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* CONNECTED APPS TAB */}
      {activeTab === 'applications' && (
        <div className="space-y-6">
          <ConnectedAppsSettings />
        </div>
      )}

      {activeTab === 'operations' && (
        <div className="space-y-6">
          <ScheduledJobsPage embedded={true} />
        </div>
      )}

      {/* API + MCP TAB */}
      {activeTab === 'api' && (
        <div className="space-y-6">
          <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 bg-slate-950 px-6 py-4">
              <FiServer className="text-emerald-300" size={18} />
              <h2 className="text-sm font-semibold text-white">
                API Base URL &amp; Endpoints
              </h2>
            </div>

            <div className="px-6 py-4">
              <div className="flex items-center gap-2">
                <code className="flex-1 break-all rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {fullApiUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void copyToClipboard('api-url', fullApiUrl)}
                  className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  title="Copy API URL"
                >
                  {copiedKey === 'api-url' ? (
                    <FiCheck className="text-emerald-500" size={16} />
                  ) : (
                    <FiCopy size={16} />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="bg-slate-950 px-6 py-5">
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                  <div className="mb-1 flex items-center gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                      <FiKey size={18} />
                    </span>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">
                        Model Context Protocol
                      </p>
                      <h2 className="text-xl font-bold text-white">
                        NixaERP MCP Access
                      </h2>
                    </div>
                  </div>

                  <p className="max-w-3xl text-xs text-slate-300">
                    Create dedicated read-only MCP credentials for ChatGPT, Claude and other MCP clients.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void checkMcpStatus()}
                  disabled={mcpStatusLoading}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-300 disabled:opacity-60"
                >
                  {mcpStatusLoading ? (
                    <FiLoader className="animate-spin" size={14} />
                  ) : (
                    <FiRefreshCw size={14} />
                  )}
                  Test MCP API
                </button>
              </div>
            </div>

            <div className="space-y-6 p-6">
              <div className="grid gap-3 md:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-500">MCP</p>
                  <p className="mt-1 text-lg font-semibold text-slate-800">
                    {mcpStatus?.enabled ? 'Enabled' : 'Not checked'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-500">
                    Authentication
                  </p>
                  <p className="mt-1 text-lg font-semibold text-slate-800">
                    {mcpStatus?.authenticated ? 'Authenticated' : 'Not checked'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Mode</p>
                  <p className="mt-1 text-lg font-semibold capitalize text-slate-800">
                    {mcpStatus?.mode || 'read_only'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Version</p>
                  <p className="mt-1 text-lg font-semibold text-slate-800">
                    {mcpStatus?.version || '1.0.0'}
                  </p>
                </div>
              </div>

              <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <FiShield className="mt-0.5 shrink-0 text-amber-600" />
                <div>
                  <p className="font-semibold text-amber-800">Read-only security</p>
                  <p className="mt-1 text-sm text-amber-700">
                    MCP tokens created here receive only{' '}
                    <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">
                      mcp:read
                    </code>
                    . They cannot create, update, delete, make payments, or directly access
                    the database.
                  </p>
                </div>
              </div>

              {canMcpManage && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
                  <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
                    <div>
                      <h3 className="flex items-center gap-2 font-semibold text-slate-800">
                        <FiPlus className="text-emerald-600" />
                        Create MCP token
                      </h3>
                      <p className="mt-1 text-sm text-slate-500">
                        Generate a short-lived credential for one MCP client.
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 grid gap-4 md:grid-cols-[1fr_180px_auto]">
                    <label className="text-sm text-slate-700">
                      <span className="mb-1 block font-medium">Connection name</span>
                      <input
                        type="text"
                        value={mcpName}
                        onChange={(event) => setMcpName(event.target.value)}
                        maxLength={100}
                        placeholder="ChatGPT"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                      />
                    </label>

                    <label className="text-sm text-slate-700">
                      <span className="mb-1 block font-medium">Expires in</span>
                      <select
                        value={mcpExpiresDays}
                        onChange={(event) => setMcpExpiresDays(event.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                      >
                        <option value="7">7 days</option>
                        <option value="30">30 days</option>
                        <option value="60">60 days</option>
                        <option value="90">90 days</option>
                      </select>
                    </label>

                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={() => void generateMcpToken()}
                        disabled={mcpGenerating}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60 md:w-auto"
                      >
                        {mcpGenerating ? (
                          <FiLoader className="animate-spin" size={16} />
                        ) : (
                          <FiKey size={16} />
                        )}
                        {mcpGenerating ? 'Generating...' : 'Generate token'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                <div className="flex gap-3">
                  <FiInfo className="mt-0.5 shrink-0 text-blue-600" />
                  <div>
                    <p className="font-semibold text-blue-800">Current MCP API</p>
                    <div className="mt-2 space-y-1 font-mono text-xs text-blue-700">
                      <div>Status: {fullApiUrl}/mcp/status</div>
                      <div>Context: {fullApiUrl}/mcp/context</div>
                      <div>Tokens: {fullApiUrl}/mcp/tokens</div>
                    </div>
                    <p className="mt-2 text-xs text-blue-700">
                      These are the Laravel MCP authentication endpoints. The remote MCP
                      protocol endpoint will be connected after the TypeScript MCP server
                      is deployed.
                    </p>
                  </div>
                </div>
              </div>

              {canMcpManage && (
                <div>
                  <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <h3 className="font-semibold text-slate-800">Active MCP tokens</h3>
                      <p className="text-sm text-slate-500">
                        Only tokens belonging to your current ERP account are shown.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => void revokeAllMcpTokens()}
                      disabled={mcpRevokingAll || mcpTokens.length === 0}
                      className="inline-flex items-center justify-center gap-2 rounded-lg border border-rose-300 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    >
                      {mcpRevokingAll ? (
                        <FiLoader className="animate-spin" size={14} />
                      ) : (
                        <FiTrash2 size={14} />
                      )}
                      Revoke all
                    </button>
                  </div>

                  {mcpLoading ? (
                    <SkeletonTable />
                  ) : mcpTokens.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                      <FiKey className="mx-auto mb-3 text-slate-300" size={40} />
                      <p className="font-medium text-slate-700">No MCP tokens</p>
                      <p className="mt-1 text-sm text-slate-500">
                        Generate your first token to connect an MCP client.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-hidden rounded-xl border border-slate-200">
                      <div className="hidden grid-cols-[1.5fr_1fr_1fr_1fr_auto] gap-4 bg-slate-50 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 md:grid">
                        <span>Token</span>
                        <span>Ability</span>
                        <span>Created</span>
                        <span>Expires</span>
                        <span>Action</span>
                      </div>

                      <div className="divide-y divide-slate-200">
                        {mcpTokens.map((token) => (
                          <div
                            key={token.id}
                            className="grid gap-3 px-4 py-4 md:grid-cols-[1.5fr_1fr_1fr_1fr_auto] md:items-center md:gap-4"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <FiKey className="text-emerald-600" />
                                <span className="font-medium text-slate-800">
                                  {token.name}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-slate-500">
                                ID: {token.id}
                              </p>
                            </div>

                            <div>
                              <span className="inline-flex rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-700">
                                {token.abilities.join(', ') || 'none'}
                              </span>
                            </div>

                            <div className="text-sm text-slate-600">
                              {token.created_at
                                ? new Date(token.created_at).toLocaleString()
                                : '—'}
                            </div>

                            <div className="text-sm">
                              {token.expires_at ? (
                                <div>
                                  <p className="text-slate-700">
                                    {new Date(token.expires_at).toLocaleString()}
                                  </p>
                                  <p
                                    className={`mt-1 text-xs ${
                                      new Date(token.expires_at).getTime() < Date.now()
                                        ? 'text-rose-600'
                                        : 'text-slate-500'
                                    }`}
                                  >
                                    {new Date(token.expires_at).getTime() < Date.now()
                                      ? 'Expired'
                                      : 'Active'}
                                  </p>
                                </div>
                              ) : (
                                'No expiry'
                              )}
                            </div>

                            <div>
                              <button
                                type="button"
                                onClick={() => void revokeMcpToken(token)}
                                disabled={mcpRevokingId === token.id}
                                className="inline-flex items-center gap-2 rounded-lg border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                              >
                                {mcpRevokingId === token.id ? (
                                  <FiLoader className="animate-spin" size={13} />
                                ) : (
                                  <FiTrash2 size={13} />
                                )}
                                Revoke
                              </button>
                            </div>

                            {token.last_used_at && (
                              <div className="md:col-span-5">
                                <p className="text-xs text-slate-500">
                                  Last used: {new Date(token.last_used_at).toLocaleString()}
                                </p>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <FiShield className="mb-2 text-emerald-600" />
                  <h4 className="font-semibold text-slate-800">User scoped</h4>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Every MCP token belongs to the currently authenticated ERP user.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <FiDatabase className="mb-2 text-blue-600" />
                  <h4 className="font-semibold text-slate-800">No database access</h4>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    MCP communicates through Laravel APIs instead of directly accessing
                    MySQL.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <FiKey className="mb-2 text-violet-600" />
                  <h4 className="font-semibold text-slate-800">Short-lived token</h4>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Tokens are limited to a maximum 90-day lifetime.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 bg-slate-950 px-6 py-4">
              <FiShield className="text-purple-400" size={18} />
              <h2 className="text-sm font-semibold text-white">
                ERP Authentication Credential
              </h2>
            </div>

            <div className="space-y-3 px-6 py-4">
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {!authToken
                    ? 'No ERP token found in storage'
                    : showAuthToken
                      ? authToken
                      : '•'.repeat(Math.min(authToken.length, 40))}
                </code>

                <button
                  type="button"
                  onClick={() => setShowAuthToken((previous) => !previous)}
                  disabled={!authToken}
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                  title={showAuthToken ? 'Hide token' : 'Show token'}
                >
                  {showAuthToken ? <FiEyeOff size={16} /> : <FiEye size={16} />}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    authToken && void copyToClipboard('auth-token', authToken)
                  }
                  disabled={!authToken}
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                  title="Copy token"
                >
                  {copiedKey === 'auth-token' ? (
                    <FiCheck className="text-emerald-500" size={16} />
                  ) : (
                    <FiCopy size={16} />
                  )}
                </button>
              </div>

              <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <FiInfo className="mt-0.5 shrink-0 text-amber-600" />
                <p className="text-xs text-amber-700">
                  This is your normal ERP authentication credential. Do not use the normal
                  ERP token as the MCP credential. Use the dedicated MCP token above.
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 bg-slate-950 px-6 py-4">
              <FiGlobe className="text-amber-400" size={18} />
              <h2 className="text-sm font-semibold text-white">
                API Diagnostics &amp; Quick Links
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3 p-6 sm:grid-cols-2">
              <a
                href={`${fullApiUrl}/status`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <FiDatabase className="text-blue-500" size={16} />
                API Status Endpoint
                <FiExternalLink className="ml-auto text-slate-400" size={14} />
              </a>

              <a
                href={`${fullApiUrl}/mcp/status`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <FiKey className="text-emerald-500" size={16} />
                MCP Status Endpoint
                <FiExternalLink className="ml-auto text-slate-400" size={14} />
              </a>

              <a
                href={`${fullApiUrl}/settings/quickstart`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <FiCode className="text-violet-500" size={16} />
                API Quickstart Guide
                <FiExternalLink className="ml-auto text-slate-400" size={14} />
              </a>

              <button
                type="button"
                onClick={() =>
                  void copyToClipboard('mcp-context-url', `${fullApiUrl}/mcp/context`)
                }
                className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <FiLink className="text-blue-500" size={16} />
                Copy MCP Context URL
                {copiedKey === 'mcp-context-url' ? (
                  <FiCheck className="ml-auto text-emerald-500" size={14} />
                ) : (
                  <FiCopy className="ml-auto text-slate-400" size={14} />
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SECURITY TAB */}
      {activeTab === 'security' && (
        <div className="space-y-6">
          <TwoFactorSettings />
          <UserBanManagement />

          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <FiShield className="mb-2 text-blue-600" />
              <h4 className="font-semibold text-slate-800">TOTP standard</h4>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Works with any RFC 6238 authenticator app: Google Authenticator, Authy,
                1Password, Bitwarden, Microsoft Authenticator.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <FiKey className="mb-2 text-amber-600" />
              <h4 className="font-semibold text-slate-800">Recovery codes</h4>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Each recovery code is single-use and hashed on the server. Store them in a
                password manager — they are your only backup if you lose your device.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <FiDatabase className="mb-2 text-emerald-600" />
              <h4 className="font-semibold text-slate-800">Encrypted secret</h4>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                The TOTP secret is encrypted at rest with your application key. It is never
                returned by the API after enrolment.
              </p>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'whatsapp' && (
        <WhatsAppIntegrationSettings />
      )}

      {activeTab === 'sms' && (
        <Fast2SmsSettings />
      )}

      {activeTab === 'maintenance' && canMaintenanceView && (
        <MaintenanceControlPanel />
      )}

      {/* ADD SETTING MODAL */}
      {showAddModal && canCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl bg-white shadow-2xl dark:bg-slate-900">
            {/* Modal header */}
            <div className="rounded-t-3xl bg-slate-950 px-6 py-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">New Configuration</p>
                  <h2 className="mt-0.5 text-lg font-bold text-white">Add Setting</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <FiX size={18} />
                </button>
              </div>
            </div>

            <div className="space-y-4 p-6">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Key *</label>
                <input
                  type="text"
                  value={newSetting.key}
                  onChange={(event) =>
                    setNewSetting((previous) => ({ ...previous, key: event.target.value }))
                  }
                  maxLength={100}
                  placeholder="maintenance_mode"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Value</label>
                <input
                  type="text"
                  value={newSetting.value}
                  onChange={(event) =>
                    setNewSetting((previous) => ({ ...previous, value: event.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Group</label>
                <select
                  value={newSetting.group}
                  onChange={(event) =>
                    setNewSetting((previous) => ({ ...previous, group: event.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {Object.keys(GROUP_META).map((group) => (
                    <option key={group} value={group}>
                      {group}
                    </option>
                  ))}
                  <option value="other">other</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Description</label>
                <input
                  type="text"
                  value={newSetting.description}
                  onChange={(event) =>
                    setNewSetting((previous) => ({
                      ...previous,
                      description: event.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                <input
                  type="checkbox"
                  checked={newSetting.is_public}
                  onChange={(event) =>
                    setNewSetting((previous) => ({
                      ...previous,
                      is_public: event.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <div>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Public setting</span>
                  <p className="text-[11px] text-slate-500">Exposed to unauthenticated API callers</p>
                </div>
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => void createSetting()}
                disabled={saving.new}
                className="flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60"
              >
                {saving.new && <FiRefreshCw className="animate-spin" size={14} />}
                Create Setting
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MCP TOKEN CREATED MODAL */}
      {createdMcpToken && canMcpManage && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
            <div className="border-b border-emerald-100 bg-emerald-50 px-6 py-5">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                  <FiCheckCircle size={22} />
                </div>

                <div className="flex-1">
                  <h2 className="text-lg font-bold text-emerald-900">
                    MCP token created
                  </h2>
                  <p className="mt-1 text-sm text-emerald-800">
                    Copy this token now. For security, it is not stored in the browser or
                    shown again after this window is closed.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCreatedMcpToken(null);
                    setShowMcpToken(false);
                  }}
                  className="rounded-lg p-2 text-emerald-700 hover:bg-emerald-100"
                >
                  <FiX size={18} />
                </button>
              </div>
            </div>

            <div className="space-y-5 p-6">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-sm font-semibold text-slate-700">
                    Bearer token
                  </label>
                  <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-700">
                    mcp:read
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type={showMcpToken ? 'text' : 'password'}
                    value={createdMcpToken.token}
                    readOnly
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-3 font-mono text-xs"
                    autoComplete="off"
                  />

                  <button
                    type="button"
                    onClick={() => setShowMcpToken((previous) => !previous)}
                    className="rounded-lg border border-slate-200 p-3 text-slate-600 hover:bg-slate-50"
                    title={showMcpToken ? 'Hide token' : 'Show token'}
                  >
                    {showMcpToken ? <FiEyeOff size={17} /> : <FiEye size={17} />}
                  </button>

                  <button
                    type="button"
                    onClick={() => void copyMcpToken()}
                    className="rounded-lg bg-emerald-600 p-3 text-white hover:bg-emerald-700"
                    title="Copy MCP token"
                  >
                    {copiedKey === 'mcp-created-token' ? (
                      <FiCheck size={17} />
                    ) : (
                      <FiCopy size={17} />
                    )}
                  </button>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Name</p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {createdMcpToken.name}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Permission</p>
                  <p className="mt-1 text-sm font-medium text-emerald-700">mcp:read</p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Expires</p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {createdMcpToken.expires_at
                      ? new Date(createdMcpToken.expires_at).toLocaleString()
                      : 'Unknown'}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <div className="flex gap-3">
                  <FiAlertCircle className="mt-0.5 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-semibold text-amber-800">Keep this token private</p>
                    <p className="mt-1 text-xs leading-5 text-amber-700">
                      Never commit it to Git, put it in frontend source code, share it in
                      screenshots, or include it in URLs.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void copyMcpToken()}
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 px-4 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-50"
                >
                  <FiCopy size={15} />
                  Copy token
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCreatedMcpToken(null);
                    setShowMcpToken(false);
                  }}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SettingsPage;