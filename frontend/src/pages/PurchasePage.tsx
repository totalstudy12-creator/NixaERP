// src/pages/PurchasePage.tsx
import React, {
  useEffect, useLayoutEffect, useState, useCallback, useMemo, lazy, Suspense, memo, useRef, startTransition,
} from 'react';
import ReactDOM from 'react-dom';
import {
  FiPlus, FiTrash2, FiDownload, FiEye, FiEdit, FiCheckCircle, FiAlertCircle, FiFilter,
  FiSearch, FiChevronDown, FiPrinter, FiPackage, FiCreditCard, FiCopy, FiMoreVertical,
  FiUpload, FiX, FiTrendingUp, FiTrendingDown, FiCalendar, FiHome, FiCamera, FiCheck,
  FiArrowRight, FiArrowLeft, FiUserPlus, FiDollarSign, FiImage, FiInfo, FiZap,
  FiRefreshCw, FiSave, FiTag, FiPercent, FiSliders, FiPhone, FiMail, FiMapPin, FiHash,
  FiClock,
} from 'react-icons/fi';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient } from '../api';
import { useNotification } from '../components/NotificationContext';
import { addAppLog } from '../services/appLogger';
import InvoicePrint from '../components/InvoicePrint';
import { useFyStore } from '../store/fyStore';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';

const Offcanvas = lazy(() =>
  import('../components/Offcanvas').then((m) => ({ default: m.Offcanvas }))
);

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

interface Supplier {
  id: number; name: string; email?: string | null; phone?: string | null;
  gstin?: string | null; gst_number?: string | null; address?: string | null;
  billing_street?: string | null; billing_city?: string | null; billing_state?: string | null;
}
interface PurchaseItem {
  id?: number; product_id?: number | null; product_name?: string | null;
  hsn_sac_code?: string | null; unit?: string | null;
  quantity?: number | string | null; purchase_price?: number | string | null;
  discount_amount?: number | string | null; discount_percent?: number | string | null;
  gst_slab?: number | string | null; cgst_amount?: number | string | null;
  sgst_amount?: number | string | null; igst_amount?: number | string | null;
  total?: number | string | null;
}
interface PurchasePayment {
  id?: number; amount?: number | string | null; payment_method?: string | null;
  payment_direction?: string | null; transaction_date?: string | null;
  reference_no?: string | null; bank_name?: string | null;
  account_number?: string | null; remarks?: string | null; status?: string | null;
}
interface PurchaseInvoice {
  id: number; purchase_number: string; bill_number?: string | null;
  reference_number?: string | null; supplier_id: number;
  supplier?: Supplier | null;
  grand_total: number | string; paid_amount: number | string;
  subtotal?: number | string | null; tax_amount?: number | string | null;
  order_discount?: number | string | null; packing_charges?: number | string | null;
  shipping_charges?: number | string | null; other_charges?: number | string | null;
  round_off?: number | string | null;
  status: string; payment_status: string;
  purchase_date: string; due_date?: string | null;
  warehouse?: string | null; notes?: string | null; internal_remarks?: string | null;
  created_at?: string | null; updated_at?: string | null;
  items?: PurchaseItem[];
  payments?: PurchasePayment[];
  company_id?: number; company?: { id: number; name: string } | null;
  branch_id?: number | null;
  [key: string]: unknown;
}
interface Company { id: number; name: string }
interface Branch { id: number; company_id: number; name: string }
interface ProductLite {
  id: number; name: string; sku?: string | null; barcode?: string | null;
  purchase_price?: number | string | null; sale_price?: number | string | null;
  tax_rate?: number | string | null; unit?: string | null; hsn_sac_code?: string | null;
}
interface AppLogEntry { module: string; action: string; status: 'success' | 'error' | 'info'; message: string }
interface ApiErrorLike {
  message?: string; status?: number;
  response?: { status?: number; statusText?: string; data?: unknown };
  backendMessage?: string;
  validationErrors?: Record<string, string[]>;
}

interface OCRLineItem {
  description: string; hsn_sac?: string; quantity: number; unit?: string;
  unit_price: number; discount?: number;
  discount_type?: 'percent' | 'amount';
  discount_percent?: number;
  discount_amount?: number;
  tax_rate?: number; total: number; confidence?: number;
}
interface OCRSupplierInfo {
  name: string; gstin?: string; email?: string; phone?: string; address?: string; confidence?: number;
}
interface OCRInvoiceData {
  invoice_number: string; invoice_date: string; due_date?: string;
  supplier: OCRSupplierInfo; items: OCRLineItem[];
  subtotal: number; tax_amount: number; discount_amount: number; grand_total: number;
  currency?: string; notes?: string; overall_confidence?: number; is_interstate?: boolean;

  // New bill-format fields
  packing_charges?: number;
  packing_tax?: number;
  packing_apply_type?: 'before_tax' | 'after_tax';
  tcs_percent?: number;
  tcs_amount?: number;
  round_off?: number;
  bill_discount_type?: 'percent' | 'amount';
  bill_discount_value?: number;
  bill_discount_apply_type?: 'before_tax' | 'after_tax';
  cgst_total?: number;
  sgst_total?: number;
  igst_total?: number;
}
interface LineItemDraft {
  id: string; description: string; hsn_sac?: string; quantity: number; unit?: string;
  unit_price: number; tax_rate: number;
  discount_type: 'percent' | 'amount'; discount_percent: number; discount_amount: number;
  total: number; action: 'existing' | 'new' | 'skip';
  matched_product_id: number | null; matched_product_name: string | null;
}
interface PaymentDraft {
  id: string; amount: number; payment_method: string;
  payment_direction: 'inward' | 'outward';
  reference_no: string; transaction_date: string; remarks: string;
}

type OCRStep = 'upload' | 'verify' | 'charges' | 'overview';
type DatePreset = 'today' | '7d' | '30d' | 'month' | 'all' | 'custom';

const OCR_STEPS: Array<{ key: OCRStep; label: string }> = [
  { key: 'upload',   label: 'Upload' },
  { key: 'verify',   label: 'Verify & Map' },
  { key: 'charges',  label: 'Charges & Payments' },
  { key: 'overview', label: 'Overview' },
];

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const PAYMENT_STATUS_OPTIONS = [
  { value: 'all', label: 'All payment states' },
  { value: 'Paid', label: 'Fully paid' },
  { value: 'Partial', label: 'Partially paid' },
  { value: 'Unpaid', label: 'Unpaid' },
] as const;

const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'Draft', label: 'Draft' },
  { value: 'Ordered', label: 'Ordered' },
  { value: 'Received', label: 'Received' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Cancelled', label: 'Cancelled' },
] as const;

const TABLE_COLUMN_COUNT = 10;
const CACHE_TTL_MS = 300_000;
const SEARCH_DEBOUNCE_MS = 350;
const TABLE_HEAD_CLASS = 'text-[11px] font-semibold uppercase tracking-wide text-slate-500';
const OCR_MAX_BYTES = 10 * 1024 * 1024;
const OCR_ACCEPT = '.png,.jpg,.jpeg,.webp,.pdf,image/*,application/pdf';
const FILTERS_EXPANDED_KEY = 'purchase_filters_expanded_v1';

const PAYMENT_METHOD_OPTIONS = [
  { value: 'cash',          label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cheque',        label: 'Cheque' },
  { value: 'UPI',           label: 'UPI' },
  { value: 'other',         label: 'Other' },
] as const;

const GST_SLABS = [0, 5, 12, 18, 28] as const;

/* ------------------------------------------------------------------ */
/* Cookie helpers (alias memory)                                       */
/* ------------------------------------------------------------------ */

const COOKIE_ALIAS_KEY = 'purchase_ocr_aliases_v2';
const COOKIE_MAX_AGE_DAYS = 400;

function setCookie(name: string, value: string, days = COOKIE_MAX_AGE_DAYS): void {
  try {
    const expires = new Date(Date.now() + days * 864e5).toUTCString();
    const secure = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax${secure}`;
  } catch { /* ignore */ }
}

function getCookie(name: string): string | null {
  try {
    const key = encodeURIComponent(name);
    const parts = document.cookie ? document.cookie.split(/;\s*/) : [];
    for (const part of parts) {
      if (!part) continue;
      const [rawK, ...rest] = part.split('=');
      if (!rawK) continue;
      try {
        const decodedK = decodeURIComponent(rawK.trim());
        if (decodedK === name || rawK.trim() === key) {
          return decodeURIComponent(rest.join('='));
        }
      } catch {
        // Skip malformed individual cookie without breaking remaining reads
        continue;
      }
    }
    return null;
  } catch { return null; }
}

/* ------------------------------------------------------------------ */
/* Alias memory (cookies) — product / supplier / unit / hsn mapping    */
/* ------------------------------------------------------------------ */

interface AliasBundle {
  /** normalized OCR description → product id */
  products: Record<string, number>;
  /** normalized OCR description + hsn → product id */
  productHsn: Record<string, number>;
  /** normalized supplier name → supplier id */
  suppliers: Record<string, number>;
  /** normalized supplier gstin → supplier id */
  supplierGstin: Record<string, number>;
  /** unit aliases: raw unit string → canonical unit (e.g. "pcs." → "PCS") */
  units: Record<string, string>;
  /** description → hsn */
  hsn: Record<string, string>;
  updatedAt: number;
}

const EMPTY_ALIASES: AliasBundle = {
  products: {}, productHsn: {}, suppliers: {}, supplierGstin: {}, units: {}, hsn: {}, updatedAt: 0,
};

function normalizeName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function loadAliases(): AliasBundle {
  const raw = getCookie(COOKIE_ALIAS_KEY);
  if (!raw) return { ...EMPTY_ALIASES };
  try {
    const parsed = JSON.parse(raw) as Partial<AliasBundle>;
    return {
      products:      { ...(parsed.products || {}) },
      productHsn:    { ...(parsed.productHsn || {}) },
      suppliers:     { ...(parsed.suppliers || {}) },
      supplierGstin: { ...(parsed.supplierGstin || {}) },
      units:         { ...(parsed.units || {}) },
      hsn:           { ...(parsed.hsn || {}) },
      updatedAt: parsed.updatedAt ?? 0,
    };
  } catch { return { ...EMPTY_ALIASES }; }
}

function saveAliases(next: AliasBundle): void {
  next.updatedAt = Date.now();
  // Safe trimming to avoid cookie size truncation (~3.5 KB budget)
  const trimMap = (m: Record<string, unknown>, limit: number): Record<string, unknown> => {
    const entries = Object.entries(m);
    if (entries.length <= limit) return m;
    return Object.fromEntries(entries.slice(entries.length - limit));
  };

  let limit = 80;
  let compact: AliasBundle = {
    products: trimMap(next.products, limit) as Record<string, number>,
    productHsn: trimMap(next.productHsn, limit) as Record<string, number>,
    suppliers: trimMap(next.suppliers, 40) as Record<string, number>,
    supplierGstin: trimMap(next.supplierGstin, 40) as Record<string, number>,
    units: trimMap(next.units, 30) as Record<string, string>,
    hsn: trimMap(next.hsn, 40) as Record<string, string>,
    updatedAt: next.updatedAt,
  };

  let json = JSON.stringify(compact);
  // Ensure total size is under 3500 bytes to stay well clear of 4KB browser limit
  while (json.length > 3500 && limit > 10) {
    limit = Math.floor(limit * 0.7);
    compact = {
      products: trimMap(compact.products, limit) as Record<string, number>,
      productHsn: trimMap(compact.productHsn, limit) as Record<string, number>,
      suppliers: trimMap(compact.suppliers, Math.max(5, Math.floor(limit / 2))) as Record<string, number>,
      supplierGstin: trimMap(compact.supplierGstin, Math.max(5, Math.floor(limit / 2))) as Record<string, number>,
      units: trimMap(compact.units, 20) as Record<string, string>,
      hsn: trimMap(compact.hsn, Math.max(5, Math.floor(limit / 2))) as Record<string, string>,
      updatedAt: compact.updatedAt,
    };
    json = JSON.stringify(compact);
  }

  if (json.length <= 3800) {
    setCookie(COOKIE_ALIAS_KEY, json);
  }
}

function rememberSupplierAlias(name: string, gstin: string | undefined, id: number): void {
  if (!id) return;
  const a = loadAliases();
  const key = normalizeName(name || '');
  if (key) a.suppliers[key] = id;
  if (gstin) {
    const g = String(gstin || '').trim().toUpperCase();
    if (g) a.supplierGstin[g] = id;
  }
  saveAliases(a);
}

function rememberProductAlias(
  description: string, hsn: string | undefined, unit: string | undefined, id: number,
): void {
  if (!id) return;
  const a = loadAliases();
  const key = normalizeName(description || '');
  if (key) a.products[key] = id;
  if (key && hsn) a.productHsn[`${key}|${String(hsn || '').trim().toUpperCase()}`] = id;
  if (key && hsn && !a.hsn[key]) a.hsn[key] = String(hsn || '').trim().toUpperCase();
  if (unit) {
    const u = String(unit || '').trim().toUpperCase();
    if (u && !a.units[u]) a.units[u] = u;
  }
  saveAliases(a);
}

function rememberUnitAlias(rawUnit: string, canonical: string): void {
  const raw = String(rawUnit || '').trim().toUpperCase();
  const canon = String(canonical || '').trim().toUpperCase();
  const a = loadAliases();
  if (!raw) return;
  if (!canon) {
    delete a.units[raw];
  } else {
    a.units[raw] = canon;
  }
  saveAliases(a);
}

function recallSupplierId(name: string, gstin?: string): number | null {
  const a = loadAliases();
  if (gstin) {
    const g = String(gstin || '').trim().toUpperCase();
    if (g && a.supplierGstin[g]) return a.supplierGstin[g];
  }
  const key = normalizeName(name || '');
  return key && a.suppliers[key] ? a.suppliers[key] : null;
}

function recallProductId(description: string, hsn?: string): number | null {
  const a = loadAliases();
  const key = normalizeName(description || '');
  if (!key) return null;
  if (hsn) {
    const composite = `${key}|${String(hsn || '').trim().toUpperCase()}`;
    if (a.productHsn[composite]) return a.productHsn[composite];
  }
  return a.products[key] ?? null;
}

function recallHsn(description: string): string | null {
  const a = loadAliases();
  const key = normalizeName(description || '');
  return key && a.hsn[key] ? a.hsn[key] : null;
}

function recallUnit(rawUnit: string): string | null {
  const a = loadAliases();
  const u = (rawUnit || '').trim().toUpperCase();
  return u && a.units[u] ? a.units[u] : null;
}

/* ------------------------------------------------------------------ */
/* Safe helpers + production-safe error handling                       */
/* ------------------------------------------------------------------ */

const IS_PROD = (() => {
  try {
    return Boolean((import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD);
  } catch { return false; }
})();

function sanitizeMessage(raw: unknown): string {
  const str = typeof raw === 'string' ? raw : raw == null ? '' : String(raw);
  if (!str) return '';

  let cleaned = str;

  cleaned = cleaned
    .replace(/\[object \([^)]*\)\]/g, '')
    .replace(/Stack trace:[\s\S]*/i, '')
    .replace(/at\s+[^\n]+\([^\n]+\)/g, '')
    .replace(/[A-Z]:\\[^\s"']+/g, '')
    .replace(/\/(?:var|usr|home|opt)\/[^\s"']+/g, '')
    .replace(/SQLSTATE\[[^\]]+\][^\n]*/gi, '')
    .replace(/Illuminate\\\\[A-Za-z\\\\]+/g, '')
    .replace(/App\\\\[A-Za-z\\\\]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const looksLikeException =
    /TypeError|ErrorException|QueryException|ValidationException|Fatal error|Uncaught|Stack trace|SQLSTATE/i.test(cleaned);

  if (IS_PROD || looksLikeException) {
    if (looksLikeException || cleaned.length > 240) {
      return 'A server error occurred. Please try again or contact support if the problem persists.';
    }
  }

  return cleaned;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === 'object' && error !== null) {
    const e = error as ApiErrorLike;

    if (e.validationErrors) {
      const first = Object.values(e.validationErrors).flat().filter(Boolean)[0];
      if (first) return sanitizeMessage(first) || fallback;
    }

    const status = e.status ?? e.response?.status;
    if (status) {
      switch (status) {
        case 401: return 'Your session has expired. Please sign in again.';
        case 403: return 'You do not have permission to perform this action.';
        case 404: return 'The requested resource was not found.';
        case 419: return 'Your session has expired. Please refresh the page.';
        case 429: return 'Too many requests. Please slow down and try again.';
        case 500:
        case 502:
        case 503:
        case 504: return 'The server is temporarily unavailable. Please try again shortly.';
      }
    }

    const backendMsg = (e.response?.data as { message?: string } | undefined)?.message;
    const candidate = e.backendMessage || backendMsg || e.message;
    const sanitized = sanitizeMessage(candidate);
    if (sanitized) return sanitized;
  }

  if (error instanceof Error && error.message) {
    const sanitized = sanitizeMessage(error.message);
    if (sanitized) return sanitized;
  }

  return fallback;
}

function getDetailedError(error: unknown): string {
  if (!error) return 'Unknown error';
  if (typeof error === 'string') return sanitizeMessage(error) || 'Unknown error';

  const e = error as ApiErrorLike;
  const parts: string[] = [];

  const status = e.status ?? e.response?.status;
  if (status !== undefined) parts.push(`HTTP ${status}`);
  if (e.response?.statusText) parts.push(e.response.statusText);

  const msg = e.backendMessage
    || (e.response?.data as { message?: string } | undefined)?.message
    || e.message;
  const sanitized = sanitizeMessage(msg);
  if (sanitized) parts.push(sanitized);

  if (e.validationErrors) {
    const messages = Object.entries(e.validationErrors)
      .map(([field, errs]) => `${field}: ${Array.isArray(errs) ? errs.join(', ') : String(errs)}`)
      .join('; ');
    if (messages) parts.push(sanitizeMessage(messages));
  }

  return parts.filter(Boolean).join(' · ') || 'Unknown error';
}

function safeLog(entry: AppLogEntry): void { try { addAppLog(entry); } catch { /* no-op */ } }
function safeNum(value: unknown): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  return Number.isFinite(n) ? n : 0;
}
function safeNumOrUndefined(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = typeof value === 'number' ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : undefined;
}
function safeStr(value: unknown, fallback = ''): string {
  if (value == null) return fallback;
  return String(value);
}
function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
function uid(prefix = 'id'): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}-${crypto.randomUUID()}`;
    }
  } catch { /* ignore */ }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
function unwrapList<T>(response: unknown): T[] {
  if (Array.isArray(response)) return response as T[];
  if (response && typeof response === 'object' && Array.isArray((response as { data?: unknown }).data)) {
    return (response as { data: T[] }).data;
  }
  return [];
}
function escapeCsvField(value: unknown): string {
  const raw = String(value ?? '');
  const dangerous = /^[=+\-@\t\r]/.test(raw);
  const safe = dangerous ? `\t${raw}` : raw;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
function formatCurrency(value: unknown): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 2,
  }).format(safeNum(value));
}
function normalizeDateInput(value: unknown): string {
  if (!value) return '';
  const str = String(value).trim();
  if (!str) return '';

  // Already ISO: YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (or with 2-digit year)
  const dmyMatch = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
  if (dmyMatch) {
    let day = parseInt(dmyMatch[1], 10);
    let month = parseInt(dmyMatch[2], 10);
    let year = parseInt(dmyMatch[3], 10);
    if (year < 100) year += year > 70 ? 1900 : 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // DD Mon YYYY (e.g., "15 Jan 2026", "15-Jan-2026")
  const monMatch = str.match(/^(\d{1,2})[\s\-\/]([A-Za-z]{3,9})[\s\-\/](\d{2,4})$/);
  if (monMatch) {
    const day = parseInt(monMatch[1], 10);
    let year = parseInt(monMatch[3], 10);
    if (year < 100) year += year > 70 ? 1900 : 2000;
    const months: Record<string, string> = {
      jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
      jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
    };
    const monKey = monMatch[2].slice(0, 3).toLowerCase();
    if (months[monKey] && day >= 1 && day <= 31) {
      return `${year}-${months[monKey]}-${String(day).padStart(2, '0')}`;
    }
  }

  // JS Date fallback
  const d = new Date(str);
  if (!Number.isNaN(d.getTime())) {
    const y = d.getFullYear();
    if (y >= 1970 && y <= 2100) {
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }

  return '';
}

function formatDate(value: unknown): string {
  if (!value) return '—';
  const str = typeof value === 'string' ? value.trim() : String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [year, month, day] = str.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
  }
  const date = new Date(str);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function formatDateTime(value: unknown): string {
  if (!value) return '—';
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(d);
}

function getLocalToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMonthStart(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

function getMonthEnd(): string {
  const now = new Date();
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

function getDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toBackendPaymentMethod(input: string): string {
  const v = String(input || '').trim().toLowerCase();
  if (v === 'cash') return 'cash';
  if (v === 'bank transfer' || v === 'bank_transfer') return 'bank_transfer';
  if (v === 'cheque' || v === 'check') return 'cheque';
  if (v === 'upi') return 'UPI';
  return 'other';
}

function effectiveItemDiscount(it: LineItemDraft): number {
  const base = it.quantity * it.unit_price;
  if (it.discount_type === 'percent') {
    return round2(Math.min(base, base * Math.min(100, Math.max(0, it.discount_percent)) / 100));
  }
  return round2(Math.min(base, Math.max(0, it.discount_amount)));
}

function effectiveItemGst(it: LineItemDraft): number {
  return Math.max(0, Math.min(100, it.tax_rate));
}

/* ------------------------------------------------------------------ */
/* Cache hook                                                          */
/* ------------------------------------------------------------------ */

interface CacheEntry<T> { data: T; timestamp: number }
const cache = new Map<string, CacheEntry<unknown>>();

function useApiCache<T>(key: string, fetcher: () => Promise<T>, ttlMs = CACHE_TTL_MS) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const fetcherRef = useRef(fetcher);

  useEffect(() => { fetcherRef.current = fetcher; }, [fetcher]);

  const fetchData = useCallback(
    async (skipCache = false) => {
      const requestId = ++requestIdRef.current;
      if (!skipCache) {
        const entry = cache.get(key);
        if (entry && Date.now() - entry.timestamp < ttlMs) {
          if (!mountedRef.current || requestId !== requestIdRef.current) return;
          setData(entry.data as T); setLoading(false); setError(null); return;
        }
      }
      setLoading(true); setError(null);
      try {
        const res = await fetcherRef.current();
        if (!mountedRef.current || requestId !== requestIdRef.current) return;
        const result = Array.isArray(res) ? res : ((res as { data?: T })?.data ?? ([] as unknown as T));
        cache.set(key, { data: result, timestamp: Date.now() });
        setData(result as T);
      } catch (err: unknown) {
        if (!mountedRef.current || requestId !== requestIdRef.current) return;
        setError(getErrorMessage(err, 'Failed to load'));
      } finally {
        if (mountedRef.current && requestId === requestIdRef.current) setLoading(false);
      }
    },
    [key, ttlMs]
  );

  useEffect(() => {
    mountedRef.current = true;
    void fetchData(true);
    const handleUpdate = () => void fetchData(true);
    window.addEventListener('purchases_updated', handleUpdate);
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      window.removeEventListener('purchases_updated', handleUpdate);
    };
  }, [fetchData]);

  const refresh = useCallback(() => { cache.delete(key); return fetchData(true); }, [fetchData, key]);
  return { data, loading, error, refresh };
}

/* ------------------------------------------------------------------ */
/* Shared table head + skeletons + stat card                           */
/* ------------------------------------------------------------------ */

function TableHeadLabel({
  children, sortable = false, onClick, align = 'left',
}: {
  children: React.ReactNode; sortable?: boolean; onClick?: () => void; align?: 'left' | 'right';
}) {
  const alignClass = align === 'right' ? 'justify-end' : '';
  if (sortable && onClick) {
    return (
      <button type="button" onClick={onClick} className={`inline-flex items-center gap-1 ${alignClass} ${TABLE_HEAD_CLASS} transition hover:text-slate-800`}>
        {children}
      </button>
    );
  }
  return <span className={`inline-flex items-center gap-1 ${alignClass} ${TABLE_HEAD_CLASS}`}>{children}</span>;
}

const StatCardSkeleton = memo(() => (
  <div className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-4">
    <div className="h-10 w-10 shrink-0 animate-pulse rounded-xl bg-slate-200" />
    <div className="flex-1 space-y-2">
      <div className="h-3 w-20 animate-pulse rounded bg-slate-200" />
      <div className="h-6 w-24 animate-pulse rounded bg-slate-200" />
    </div>
  </div>
));
StatCardSkeleton.displayName = 'StatCardSkeleton';

type Accent = 'indigo' | 'emerald' | 'rose' | 'amber' | 'violet' | 'teal';

const StatCard = memo(({
  icon: Icon, label, value, accent = 'indigo', prefix, hint, updating,
}: {
  icon: React.ElementType; label: string; value: string | number; accent?: Accent; prefix?: string; hint?: string; updating?: boolean;
}) => {
  const accents: Record<Accent, { bg: string; icon: string; ring: string }> = {
    indigo: { bg: 'bg-indigo-50', icon: 'text-indigo-600', ring: 'ring-indigo-500/10' },
    emerald: { bg: 'bg-emerald-50', icon: 'text-emerald-600', ring: 'ring-emerald-500/10' },
    rose: { bg: 'bg-rose-50', icon: 'text-rose-600', ring: 'ring-rose-500/10' },
    amber: { bg: 'bg-amber-50', icon: 'text-amber-600', ring: 'ring-amber-500/10' },
    violet: { bg: 'bg-violet-50', icon: 'text-violet-600', ring: 'ring-violet-500/10' },
    teal: { bg: 'bg-teal-50', icon: 'text-teal-600', ring: 'ring-teal-500/10' },
  };
  const style = accents[accent];
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300/80 hover:shadow-[0_8px_24px_-12px_rgba(15,23,42,0.15)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            {label}
            {updating && (
              <span className="inline-flex h-3 w-3 animate-spin items-center justify-center rounded-full border border-slate-300 border-t-transparent" />
            )}
          </p>
          <p className="mt-2 truncate text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{prefix}{value}</p>
          {hint && <p className="mt-1.5 text-xs text-slate-500 truncate">{hint}</p>}
        </div>
        <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${style.bg} ring-1 ${style.ring}`}>
          <Icon size={18} className={style.icon} />
        </div>
      </div>
      <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-gradient-to-br from-slate-100/70 to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
    </div>
  );
});
StatCard.displayName = 'StatCard';

function purchaseStatusBadge(status?: string | null) {
  const value = String(status ?? 'Draft').toLowerCase();
  const config: Record<string, { label: string; className: string; dot: string }> = {
    received: { label: 'Received', className: 'border-emerald-200/70 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
    partially_received: { label: 'Partially Received', className: 'border-sky-200/70 bg-sky-50 text-sky-700', dot: 'bg-sky-500' },
    ordered: { label: 'Ordered', className: 'border-indigo-200/70 bg-indigo-50 text-indigo-700', dot: 'bg-indigo-500' },
    pending: { label: 'Pending', className: 'border-amber-200/70 bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
    draft: { label: 'Draft', className: 'border-slate-200 bg-slate-50 text-slate-600', dot: 'bg-slate-400' },
    cancelled: { label: 'Cancelled', className: 'border-rose-200/70 bg-rose-50 text-rose-700', dot: 'bg-rose-500' },
    completed: { label: 'Completed', className: 'border-emerald-200/70 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  };
  const selected = config[value] ?? { label: status || 'Draft', className: 'border-slate-200 bg-slate-50 text-slate-600', dot: 'bg-slate-400' };
  return (
    <Badge variant="outline" className={`gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${selected.className}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${selected.dot}`} />
      {selected.label}
    </Badge>
  );
}

function purchasePaymentBadge(status?: string | null) {
  const value = String(status ?? 'Unpaid').toLowerCase();
  const config: Record<string, { label: string; className: string; dot: string }> = {
    paid: { label: 'Fully Paid', className: 'border-emerald-200/70 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
    partial: { label: 'Partial', className: 'border-sky-200/70 bg-sky-50 text-sky-700', dot: 'bg-sky-500' },
    unpaid: { label: 'Unpaid', className: 'border-rose-200/70 bg-rose-50 text-rose-700', dot: 'bg-rose-500' },
    overdue: { label: 'Overdue', className: 'border-rose-300 bg-rose-100 text-rose-800', dot: 'bg-rose-600' },
  };
  const selected = config[value] ?? { label: status || 'Unpaid', className: 'border-slate-200 bg-slate-50 text-slate-600', dot: 'bg-slate-400' };
  return (
    <Badge variant="outline" className={`gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${selected.className}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${selected.dot}`} />
      {selected.label}
    </Badge>
  );
}

function NativeSelect({
  value, onChange, options, disabled, ariaLabel, className = '',
}: {
  value: string; onChange: (value: string) => void; options: { value: string; label: string }[];
  disabled?: boolean; ariaLabel: string; className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <select
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
      >
        {options.map((option) => (<option key={option.value} value={option.value}>{option.label}</option>))}
      </select>
      <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Action Dropdown                                                     */
/* ------------------------------------------------------------------ */

const MENU_WIDTH = 200; const MENU_HEIGHT = 260; const MENU_MARGIN = 8;

const ActionDropdown = memo(({
  row, onPrint, onRecordPayment, onDuplicate, onDelete,
}: {
  row: PurchaseInvoice;
  onPrint: (p: PurchaseInvoice) => void;
  onRecordPayment: (p: PurchaseInvoice) => void;
  onDuplicate: (p: PurchaseInvoice) => void;
  onDelete: (p: PurchaseInvoice) => void;
}) => {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});

  const toggle = useCallback(() => {
    startTransition(() => {
      setOpen((prev) => !prev);
    });
  }, []);

  useLayoutEffect(() => {
    if (open && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const left = Math.min(Math.max(MENU_MARGIN, rect.right - MENU_WIDTH), window.innerWidth - MENU_WIDTH - MENU_MARGIN);
      const top = rect.bottom + MENU_HEIGHT <= window.innerHeight - MENU_MARGIN ? rect.bottom + 4 : Math.max(MENU_MARGIN, rect.top - MENU_HEIGHT - 4);
      setMenuStyle({ position: 'fixed', left, top, width: MENU_WIDTH, zIndex: 9999 });
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node) && buttonRef.current && !buttonRef.current.contains(e.target as Node)) {
        startTransition(() => setOpen(false));
      }
    };
    const onScrollOrResize = () => startTransition(() => setOpen(false));
    document.addEventListener('mousedown', handler);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handler);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open]);

  const closeAndAct = useCallback((action: () => void) => { startTransition(() => setOpen(false)); action(); }, []);

  return (
    <>
      <button ref={buttonRef} onClick={toggle}
        aria-label={`Actions for ${row.purchase_number}`} aria-haspopup="menu" aria-expanded={open}
        className={`grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 ${open ? 'bg-slate-100 text-slate-700' : ''}`}
        title="More actions">
        <FiMoreVertical size={16} />
      </button>
      {open && ReactDOM.createPortal(
        <div ref={menuRef} role="menu" style={menuStyle}
          className="animate-fadeIn overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl shadow-slate-900/10">
          <Link to={`/purchases/${row.id}`}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-800 transition hover:bg-slate-50"
            onClick={() => closeAndAct(() => {})}>
            <FiEye size={16} className="text-indigo-600" /> View Full Page
          </Link>
          <Link to={`/purchases/${row.id}/edit`}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-50"
            onClick={() => closeAndAct(() => {})}>
            <FiEdit size={16} className="text-slate-400" /> Edit
          </Link>
          <button onClick={() => closeAndAct(() => onDuplicate(row))}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-50">
            <FiCopy size={16} className="text-slate-400" /> Duplicate
          </button>
          <div className="my-1 border-t border-slate-100" />
          <button onClick={() => closeAndAct(() => onPrint(row))}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-50">
            <FiPrinter size={16} className="text-slate-400" /> Print (A4)
          </button>
          <button onClick={() => closeAndAct(() => onRecordPayment(row))}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-50">
            <FiCreditCard size={16} className="text-slate-400" /> Record Payment
          </button>
          <div className="my-1 border-t border-slate-100" />
          <button onClick={() => closeAndAct(() => onDelete(row))}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-rose-600 transition hover:bg-rose-50">
            <FiTrash2 size={16} /> Delete
          </button>
        </div>, document.body
      )}
    </>
  );
});
ActionDropdown.displayName = 'ActionDropdown';

/* ------------------------------------------------------------------ */
/* CSV parser + import helpers                                         */
/* ------------------------------------------------------------------ */

function parseCSV(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length === 0) return [];
  const parseLine = (line: string): string[] => {
    const result: string[] = [];
    let current = ''; let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') { if (inQuotes && line[i + 1] === '"') { current += '"'; i++; } else { inQuotes = !inQuotes; } }
      else if (char === ',' && !inQuotes) { result.push(current); current = ''; }
      else { current += char; }
    }
    result.push(current);
    return result;
  };
  const headers = parseLine(lines[0]).map((h) => h.trim().toLowerCase());
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseLine(lines[i]);
    if (values.length !== headers.length) continue;
    const row: Record<string, string> = {};
    headers.forEach((header, idx) => { row[header] = values[idx].trim(); });
    rows.push(row);
  }
  return rows;
}

function extractId(obj: unknown, depth = 0): number | null {
  if (depth > 4 || obj == null) return null;
  if (typeof obj === 'number') return Number.isFinite(obj) ? obj : null;
  if (typeof obj === 'string' && /^\d+$/.test(obj)) return parseInt(obj, 10);
  if (Array.isArray(obj)) { for (const item of obj) { const id = extractId(item, depth + 1); if (id) return id; } return null; }
  if (typeof obj === 'object') {
    const record = obj as Record<string, unknown>;
    if ('id' in record) {
      const idVal = record.id;
      if (typeof idVal === 'number') return idVal;
      if (typeof idVal === 'string' && /^\d+$/.test(idVal)) return parseInt(idVal, 10);
    }
    if ('data' in record && record.data && typeof record.data === 'object' && !Array.isArray(record.data)) {
      const dataId = extractId(record.data, depth + 1); if (dataId) return dataId;
    }
    for (const key of Object.keys(record)) {
      if (key.toLowerCase().includes('id')) {
        const val = record[key];
        if (typeof val === 'number') return val;
        if (typeof val === 'string' && /^\d+$/.test(val)) return parseInt(val, 10);
      }
    }
    for (const key of Object.keys(record)) {
      const val = record[key];
      if (val && typeof val === 'object') { const id = extractId(val, depth + 1); if (id) return id; }
    }
  }
  return null;
}

async function resolveSupplier(
  row: Record<string, unknown>, knownSuppliers: Supplier[], setSuppliers: (list: Supplier[]) => void
): Promise<number | null> {
  if (row.supplier_id && !isNaN(Number(row.supplier_id))) return Number(row.supplier_id);
  if (!row.supplier_name) return null;
  let allSuppliers = knownSuppliers;
  if (allSuppliers.length === 0) {
    try {
      const res = await apiClient.request('GET', '/suppliers');
      allSuppliers = unwrapList<Supplier>(res);
      setSuppliers(allSuppliers);
    } catch { /* silent */ }
  }
  const email = String(row.supplier_email ?? '').toLowerCase();
  const name = String(row.supplier_name ?? '').toLowerCase();
  const matched = allSuppliers.find(
    (s) => (email && s.email?.toLowerCase() === email) || s.name.toLowerCase() === name
  );
  if (matched) return matched.id;
  try {
    const newSupplier = await apiClient.request('POST', '/suppliers', {
      name: row.supplier_name,
      email: row.supplier_email || undefined,
    });
    return extractId(newSupplier);
  } catch { return null; }
}

/* ==================================================================
 * ERP-compatible payload builders
 * ================================================================== */

function buildSupplierPayload(input: {
  name: string; gstin?: string; email?: string; phone?: string; address?: string;
  companyId: number; branchId: number | null; type?: string;
}): Record<string, unknown> {
  const name = input.name.trim();
  const addr = (input.address || '').trim();
  return {
    name,
    type: input.type || 'supplier',
    company_type: '',
    email: (input.email || '').trim(),
    contact_no: (input.phone || '').trim(),
    contact_person: '',
    gst_number: (input.gstin || '').trim().toUpperCase(),
    registration_type: '',
    pan: '',
    billing_street: addr,
    billing_landmark: '',
    billing_city: '',
    billing_state: '',
    billing_country: 'India',
    billing_pincode: '',
    shipping_street: addr,
    shipping_landmark: '',
    shipping_city: '',
    shipping_state: '',
    shipping_country: 'India',
    shipping_pincode: '',
    is_active: true,
    company_id: input.companyId,
    branch_id: input.branchId,
  };
}

interface BuildPurchaseInput {
  purchaseNumber: string;
  supplierId: number;
  purchaseDate: string;
  dueDate: string | null;
  companyId: number;
  branchId: number | null;
  status: string;
  warehouse: string;
  items: LineItemDraft[];
  isInterstate: boolean;
  payments: PaymentDraft[];
  generalDiscountType: 'percent' | 'amount';
  generalDiscountPercent: number;
  generalDiscountAmount: number;
  generalDiscountApplyType: 'before_tax' | 'after_tax';
  packingCharges: number;
  packingApplyType: 'before_tax' | 'after_tax';
  tcsPercent: number;
  roundOff: number;
  taxableSubtotal: number;
  itemTaxTotal: number;
  packingTax: number;
  grandTotal: number;
  paidAmount: number;
  paymentStatus: string;
}

function buildPurchasePayload(input: BuildPurchaseInput): Record<string, unknown> {
  const activeItems = input.items.filter((i) => i.action !== 'skip');

  return {
    purchase_number: input.purchaseNumber.trim(),
    bill_number: input.purchaseNumber.trim(),
    supplier_id: input.supplierId,
    purchase_date: input.purchaseDate,
    due_date: input.dueDate,
    company_id: input.companyId,
    branch_id: input.branchId !== undefined ? input.branchId : null,
    status: (input.status || 'Ordered').toLowerCase(),
    warehouse: input.warehouse || 'Main Warehouse',

    general_discount_type: input.generalDiscountType,
    general_discount_percent: input.generalDiscountType === 'percent' ? input.generalDiscountPercent : 0,
    general_discount_amount: input.generalDiscountType === 'amount' ? input.generalDiscountAmount : 0,
    general_discount_apply_type: input.generalDiscountApplyType,
    packing_charges: round2(input.packingCharges),
    packing_apply_type: input.packingApplyType,
    tcs_percent: round2(input.tcsPercent),
    round_off: round2(input.roundOff),

    order_discount: 0,
    shipping_charges: 0,
    other_charges: 0,

    notes: 'Imported via AI OCR',
    internal_remarks: '',

    items: activeItems.map((i) => {
      const gst = effectiveItemGst(i);
      const qty = Number(i.quantity) || 0;
      const rate = Number(i.unit_price) || 0;
      const discType = i.discount_type;
      const discPct = discType === 'percent' ? Math.min(100, Math.max(0, i.discount_percent)) : 0;
      const discAmt = discType === 'amount' ? Math.max(0, i.discount_amount) : 0;
      return {
        product_id: i.action === 'existing' && i.matched_product_id ? i.matched_product_id : null,
        product_name: (i.description || 'Item').trim(),
        hsn_sac_code: i.hsn_sac || '',
        unit: i.unit || 'PCS',
        quantity: qty,
        purchase_price: rate,
        discount_type: discType,
        discount_percent: discPct,
        discount_amount: discAmt,
        gst_slab: gst,
        is_inter_state: input.isInterstate,
        cgst_percent: input.isInterstate ? 0 : gst / 2,
        sgst_percent: input.isInterstate ? 0 : gst / 2,
        igst_percent: input.isInterstate ? gst : 0,
      };
    }),

    payments: input.payments
      .filter((p) => Number(p.amount) > 0)
      .map((p) => ({
        amount: round2(Number(p.amount)),
        payment_method: toBackendPaymentMethod(p.payment_method),
        payment_direction: p.payment_direction || 'outward',
        transaction_date: p.transaction_date || getLocalToday(),
        reference_no: p.reference_no || '',
        bank_name: '',
        account_number: '',
        remarks: p.remarks || '',
        company_id: input.companyId,
        branch_id: input.branchId !== undefined ? input.branchId : null,
      })),

    total_amount: round2(input.grandTotal),
    tax_amount: round2(input.itemTaxTotal + input.packingTax),
    discount_amount: round2(
      input.generalDiscountType === 'amount'
        ? input.generalDiscountAmount
        : (input.taxableSubtotal * input.generalDiscountPercent) / 100
    ),

    grand_total: round2(input.grandTotal),
    paid_amount: round2(input.paidAmount),
    payment_status: input.paymentStatus,
  };
}

/* ==================================================================
 * Post-create verification
 * ================================================================== */

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface CreateResult { success: boolean; data?: unknown; verified?: boolean; error?: string }

async function findPurchaseByNumber(purchaseNumber: string): Promise<PurchaseInvoice | null> {
  if (!purchaseNumber.trim()) return null;
  cache.delete('purchase-invoices');
  try {
    const res = await apiClient.getPurchaseInvoices();
    const list = unwrapList<PurchaseInvoice>(res);
    const needle = purchaseNumber.trim().toLowerCase();
    return list.find(
      (p) =>
        String(p.purchase_number || '').toLowerCase() === needle ||
        String(p.bill_number || '').toLowerCase() === needle
    ) ?? null;
  } catch { return null; }
}

async function createPurchaseWithVerification(
  payload: Record<string, unknown>, purchaseNumber: string
): Promise<CreateResult> {
  try {
    let response: unknown;
    if (typeof (apiClient as { createPurchaseInvoice?: unknown }).createPurchaseInvoice === 'function') {
      response = await (apiClient as { createPurchaseInvoice: (p: unknown) => Promise<unknown> }).createPurchaseInvoice(payload);
    } else {
      response = await apiClient.request('POST', '/purchase-invoices', payload);
    }
    return { success: true, data: response };
  } catch (err: unknown) {
    const detailed = getDetailedError(err);
    const status = (err as { status?: number; response?: { status?: number } })?.status
      ?? (err as { response?: { status?: number } })?.response?.status;
    console.warn('[OCR] POST /purchase-invoices failed:', detailed, '(status', status, ') — verifying with exponential backoff…');
    // Exponential retry backoff: 0.8s -> 1.5s -> 2.5s -> 4s
    const backoffDelays = [800, 1500, 2500, 4000];
    for (const delay of backoffDelays) {
      await sleep(delay);
      const found = await findPurchaseByNumber(purchaseNumber);
      if (found) return { success: true, data: found, verified: true };
    }
    return { success: false, error: getErrorMessage(err, 'Failed to create purchase.') };
  }
}

/* ==================================================================
 * Gemini Vision OCR — enhanced for all Indian bill formats
 * ================================================================== */

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash';

const GEMINI_MODEL_FALLBACKS = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-3.5-flash',
  'gemini-1.5-flash',
  'gemini-1.5-flash-latest',
  'gemini-1.5-pro',
] as const;

function isGeminiApiKey(key: string): boolean {
  const k = (key || '').trim();
  if (!k) return false;
  if (/^AIza[0-9A-Za-z_\-]{30,}$/.test(k)) return true;
  if (/^AQ\.[0-9A-Za-z_\-]{20,}$/.test(k))   return true;
  return false;
}

function isGeminiOAuthToken(key: string): boolean {
  return /^ya29\.[0-9A-Za-z_\-]+$/.test((key || '').trim());
}

type GeminiAuthKind = 'apiKey' | 'oauth' | 'none' | 'unknown';

function detectAuthKind(key: string): GeminiAuthKind {
  if (!key) return 'none';
  if (isGeminiApiKey(key)) return 'apiKey';
  if (isGeminiOAuthToken(key)) return 'oauth';
  return 'unknown';
}

/**
 * Enhanced prompt — learns packing charges, discounts, TCS, round-off,
 * line-level discounts, GST split, and works on any Indian bill format.
 */
const GEMINI_OCR_PROMPT = `You are an expert Indian GST Accounting AI system specialized in extracting structured financial data from ANY Indian supplier bill format.

SUPPORTED DOCUMENT TYPES:
- Tax invoices (GST, with CGST/SGST or IGST breakdown)
- Kaccha bills / cash memos / handwritten receipts (Hinglish, Devanagari, mixed)
- Packing slips and delivery challans with amounts
- Purchase orders with prices
- Hotel / restaurant bills, transport receipts, courier bills
- Wholesale / retail invoices with line-level discount columns
- Bills with "Packing Charges", "Packing & Forwarding", "Freight", "Cartage", "Labour", "Loading"
- Bills with bill-level discount (Cash Discount / Special Discount / CD%)
- Bills with TCS (Tax Collected at Source)
- Bills with Round Off lines (₹ +0.45 / -0.30)

CRITICAL EXTRACTION RULES:

1. SUPPLIER / VENDOR
   - Extract name, GSTIN (15-char alphanumeric), phone, email, full address.
   - Supplier name is usually the letterhead / top of bill.

2. INVOICE IDENTITY
   - invoice_number: bill/invoice number (also "Bill No", "Inv No", "Vch No", "Receipt No").
   - invoice_date & due_date: return ISO YYYY-MM-DD. Convert DD/MM/YYYY or DD-MM-YY correctly (India uses day-first).
   - If a date is illegible, set it to null.

3. LINE ITEMS
   For EACH line, extract:
   - description (raw text, keep abbreviations like "PCS", "NOS", "KG", "BOX")
   - product_name (cleaned, if different)
   - hsn_sac (HSN for goods, SAC for services)
   - quantity, unit, rate (unit_price)
   - taxable_amount = qty × rate (before line discount)
   - discount (if any): set discount_type = "percent" OR "amount" and discount_value accordingly
   - gst_rate (0 / 5 / 12 / 18 / 28). If a bill has separate CGST%+SGST%, the GST rate is their sum.
   - cgst_amount, sgst_amount, igst_amount if printed
   - amount / total = taxable - discount + gst (final line total)
   - confidence (0-1)

4. BILL-LEVEL CHARGES (VERY IMPORTANT)
   - packing_charges: any "Packing", "P&F", "Forwarding", "Cartage", "Freight", "Loading", "Labour", "Coolie" amount
   - packing_tax: GST on those charges if billed separately (else 0)
   - packing_apply_type: "before_tax" if packing is part of taxable value, else "after_tax"
   - tcs_percent / tcs_amount: TCS if shown (usually 0.1% or 1%)
   - round_off: signed round-off value (e.g. +0.45 or -0.30). If the bill shows a "Round Off" line, capture it.
   - shipping_charges: separate from packing if shown distinctly

5. BILL-LEVEL DISCOUNT
   - bill_discount_type: "percent" or "amount"
   - bill_discount_value: numeric value
   - bill_discount_apply_type: "before_tax" if discount applied to taxable value, else "after_tax"

6. GST TOTALS
   - taxable_subtotal: sum of taxable line values (before bill discount, after line discount)
   - total_cgst, total_sgst, total_igst: printed totals
   - tax_amount / total_tax: sum of all tax
   - grand_total: final amount payable (after discount, packing, TCS, round off)

7. INTRASTATE vs INTERSTATE
   - If the bill has CGST + SGST → is_interstate = false
   - If the bill has IGST → is_interstate = true
   - If unsure, look at supplier GSTIN state code vs customer GSTIN state code.

8. MATH VALIDATION (CRITICAL)
   - taxable_amount ≈ qty × rate
   - line total ≈ taxable − line discount + line gst
   - subtotal = Σ line taxable
   - tax = Σ line gst
   - grand_total ≈ subtotal − bill discount + tax + packing + packing_tax + TCS + round_off
   - If math doesn't match, trust the PRINTED grand total and adjust the largest uncertain field.

9. DO NOT HALLUCINATE
   - If a value is illegible or missing, set it to null.
   - Provide confidence < 0.60 for guessed fields.

Return ONLY valid JSON matching the schema. No prose. No markdown. No code fences.`;

const GEMINI_OCR_SCHEMA = {
  type: 'OBJECT',
  properties: {
    invoice_number: { type: 'STRING', nullable: true },
    invoice_date: { type: 'STRING', nullable: true },
    due_date: { type: 'STRING', nullable: true },
    vendor_gstin: { type: 'STRING', nullable: true },
    customer_gstin: { type: 'STRING', nullable: true },
    is_interstate: { type: 'BOOLEAN', nullable: true },
    party_name: { type: 'STRING', nullable: true },
    supplier_name: { type: 'STRING', nullable: true },
    supplier_email: { type: 'STRING', nullable: true },
    supplier_phone: { type: 'STRING', nullable: true },
    supplier_address: { type: 'STRING', nullable: true },
    supplier_confidence: { type: 'NUMBER' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          description: { type: 'STRING', nullable: true },
          product_name: { type: 'STRING', nullable: true },
          hsn_sac: { type: 'STRING', nullable: true },
          quantity: { type: 'NUMBER', nullable: true },
          unit: { type: 'STRING', nullable: true },
          unit_price: { type: 'NUMBER', nullable: true },
          rate: { type: 'NUMBER', nullable: true },
          taxable_amount: { type: 'NUMBER', nullable: true },
          discount_type: { type: 'STRING', nullable: true },
          discount_value: { type: 'NUMBER', nullable: true },
          discount: { type: 'NUMBER', nullable: true },
          gst_rate: { type: 'NUMBER', nullable: true },
          cgst_amount: { type: 'NUMBER', nullable: true },
          sgst_amount: { type: 'NUMBER', nullable: true },
          igst_amount: { type: 'NUMBER', nullable: true },
          amount: { type: 'NUMBER', nullable: true },
          total: { type: 'NUMBER', nullable: true },
          confidence: { type: 'NUMBER' },
        },
      },
    },
    subtotal: { type: 'NUMBER', nullable: true },
    taxable_subtotal: { type: 'NUMBER', nullable: true },
    total_cgst: { type: 'NUMBER', nullable: true },
    total_sgst: { type: 'NUMBER', nullable: true },
    total_igst: { type: 'NUMBER', nullable: true },
    tax_amount: { type: 'NUMBER', nullable: true },
    total_tax: { type: 'NUMBER', nullable: true },
    discount_amount: { type: 'NUMBER', nullable: true },
    discount: { type: 'NUMBER', nullable: true },
    bill_discount_type: { type: 'STRING', nullable: true },
    bill_discount_value: { type: 'NUMBER', nullable: true },
    bill_discount_apply_type: { type: 'STRING', nullable: true },
    packing_charges: { type: 'NUMBER', nullable: true },
    packing_tax: { type: 'NUMBER', nullable: true },
    packing_apply_type: { type: 'STRING', nullable: true },
    shipping_charges: { type: 'NUMBER', nullable: true },
    tcs_percent: { type: 'NUMBER', nullable: true },
    tcs_amount: { type: 'NUMBER', nullable: true },
    round_off: { type: 'NUMBER', nullable: true },
    grand_total: { type: 'NUMBER', nullable: true },
    total_confidence: { type: 'NUMBER' },
    payment_method: { type: 'STRING', nullable: true },
    payment_amount: { type: 'NUMBER', nullable: true },
    notes: { type: 'STRING', nullable: true },
  },
};

function readGeminiConfig(): {
  apiKey: string;
  model: string;
  source: string;
  authKind: GeminiAuthKind;
} {
  let apiKey = '';
  let model = '';
  let source = '';

  try {
    const stored = window.localStorage.getItem('bill_extract_settings');
    if (stored) {
      const parsed = JSON.parse(stored) as { apiKey?: string; selectedModel?: string };
      if (parsed.apiKey) {
        apiKey = String(parsed.apiKey).trim();
        source = 'Settings → AI';
      }
      if (parsed.selectedModel) {
        model = String(parsed.selectedModel).trim();
      }
    }
  } catch { /* ignore */ }

  if (!model) model = DEFAULT_GEMINI_MODEL;

  const authKind = detectAuthKind(apiKey);

  if (typeof console !== 'undefined') {
    console.info(
      `[Gemini] source=${source || 'NONE'} model=${model} present=${Boolean(apiKey)} kind=${authKind}`
    );
  }

  return { apiKey, model, source, authKind };
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('File reading failed. File may be corrupted.'));
    reader.readAsDataURL(file);
  });
}

interface OCRErrorInfo {
  kind: 'auth' | 'quota' | 'model' | 'payload' | 'network' | 'parse' | 'blocked' | 'server' | 'unknown';
  message: string;
  canRetry: boolean;
  canSwitchModel: boolean;
  status?: number;
}

function classifyOCRError(error: unknown): OCRErrorInfo {
  const msg = error instanceof Error ? error.message : String(error || '');
  const lower = msg.toLowerCase();

  if (
    lower.includes('not configured') ||
    lower.includes('does not look like') ||
    lower.includes('not a recognized')
  ) {
    return { kind: 'auth', message: msg, canRetry: false, canSwitchModel: false };
  }
  if (lower.includes('api key') || lower.includes('authentication') || lower.includes('unauthorized') || lower.includes('401')) {
    return { kind: 'auth', message: msg, canRetry: false, canSwitchModel: false };
  }
  if (lower.includes('quota') || lower.includes('rate limit') || lower.includes('429')) {
    return { kind: 'quota', message: 'API quota or rate limit reached. Wait a moment and retry.', canRetry: true, canSwitchModel: true };
  }
  if (lower.includes('permission') || lower.includes('403')) {
    return { kind: 'auth', message: msg, canRetry: false, canSwitchModel: false };
  }
  if (lower.includes('model') && (lower.includes('not found') || lower.includes('404') || lower.includes('unavailable'))) {
    return { kind: 'model', message: msg, canRetry: true, canSwitchModel: true };
  }
  if (lower.includes('network') || lower.includes('failed to fetch') || lower.includes('timeout')) {
    return { kind: 'network', message: msg, canRetry: true, canSwitchModel: true };
  }
  if (lower.includes('parse') || lower.includes('json')) {
    return { kind: 'parse', message: 'The AI returned an unreadable response. Try a clearer photo or retry.', canRetry: true, canSwitchModel: true };
  }
  if (lower.includes('refused') || lower.includes('block')) {
    return { kind: 'blocked', message: msg, canRetry: false, canSwitchModel: true };
  }
  if (lower.includes('http error 5') || lower.includes('server')) {
    return { kind: 'server', message: msg, canRetry: true, canSwitchModel: true };
  }
  if (lower.includes('invalid api payload') || lower.includes('unsupported image')) {
    return { kind: 'payload', message: msg, canRetry: false, canSwitchModel: false };
  }
  return { kind: 'unknown', message: msg || 'OCR extraction failed.', canRetry: true, canSwitchModel: true };
}

async function extractWithGemini(file: File, modelOverride?: string, signal?: AbortSignal): Promise<OCRInvoiceData> {
  const { apiKey, model: configuredModel, authKind, source } = readGeminiConfig();
  const model = modelOverride || configuredModel;

  // Early validation of file types
  const lowerName = file.name.toLowerCase();
  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(lowerName);
  const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');

  if (!isImage && !isPdf) {
    throw new Error('Unsupported file format. Please upload a PNG, JPG, WEBP, or PDF invoice.');
  }

  if (!apiKey) {
    throw new Error(
      'Gemini credential is not configured. Open Settings → AI and paste your Gemini API key.'
    );
  }

  if (authKind === 'unknown') {
    throw new Error(
      `The saved credential (source: ${source || 'unknown'}) ` +
      'is not a recognized Google API key. Gemini API keys look like "AIzaSy…" or "AQ.Ab8RN6…". ' +
      'Please replace it in Settings → AI.'
    );
  }

  const base64 = await fileToBase64(file);
  const rawMime = file.type || (isPdf ? 'application/pdf' : 'image/jpeg');

  // Direct endpoint: Use 'x-goog-api-key' header to avoid leaking key into query strings or Referer headers
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authKind === 'oauth') {
    headers.Authorization = `Bearer ${apiKey}`;
  } else {
    headers['x-goog-api-key'] = apiKey;
  }

  const payload = {
    contents: [{
      role: 'user',
      parts: [
        { text: GEMINI_OCR_PROMPT },
        {
          inlineData: {
            mimeType: rawMime,
            data: base64.includes('base64,') ? base64.split('base64,')[1] : base64,
          },
        },
      ],
    }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: GEMINI_OCR_SCHEMA,
    },
  };

  // 60-second AbortController timeout
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(), 60000);

  const abortHandler = () => timeoutController.abort();
  if (signal) {
    signal.addEventListener('abort', abortHandler, { once: true });
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: timeoutController.signal,
    });
  } catch (networkErr: unknown) {
    if (signal?.aborted) {
      throw new Error('OCR extraction cancelled by user.');
    }
    if (timeoutController.signal.aborted) {
      throw new Error('Gemini OCR request timed out after 60 seconds. Please try a clearer image or retry.');
    }
    throw new Error(
      `Network request to Gemini failed: ${networkErr instanceof Error ? networkErr.message : 'unknown error'}. Check your internet connection.`
    );
  } finally {
    clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', abortHandler);
    }
  }

  if (!response.ok) {
    if (response.status === 400) {
      throw new Error('Invalid API payload or unsupported image format. Please verify the image file.');
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error('Gemini rejected the credential. Please verify your API key in Settings → AI.');
    }
    if (response.status === 429) {
      throw new Error('API quota or rate limit reached. Please wait a moment and try again.');
    }
    if (response.status === 404) {
      throw new Error(`Model "${model}" was not found on the Gemini API (v1beta), or the credential was rejected.`);
    }
    if (response.status >= 500) {
      throw new Error(`Server returned HTTP Error ${response.status}. This is temporary — please retry.`);
    }
    throw new Error(`Server returned HTTP Error ${response.status}.`);
  }

  const result = await response.json();
  if (!result.candidates || result.candidates.length === 0) {
    const reason = result?.promptFeedback?.blockReason;
    throw new Error(
      reason
        ? `AI engine refused to process this image (${reason}).`
        : 'AI Engine did not return any candidate response. Image might be unreadable.'
    );
  }

  const rawText = result.candidates[0]?.content?.parts?.[0]?.text;
  if (!rawText) throw new Error('AI payload response text is empty.');

  let parsed: unknown;
  try {
    const cleanedJson = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
    parsed = JSON.parse(cleanedJson);
  } catch {
    throw new Error('Failed to parse structured JSON from AI output.');
  }
  return normalizeOCRResponse(parsed);
}

function normalizeOCRResponse(raw: unknown): OCRInvoiceData {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const root = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<string, unknown>;
  const supplier = (root.supplier && typeof root.supplier === 'object' ? root.supplier : {}) as Record<string, unknown>;
  const rawItems = Array.isArray(root.items) ? (root.items as Record<string, unknown>[]) : [];

  const items: OCRLineItem[] = rawItems.map((it) => {
    const qty = safeNum(it.quantity) || 1;
    const unitPrice = safeNum(it.unit_price ?? it.rate ?? it.price);
    const total = safeNum(it.total ?? it.amount);

    const rawDiscType = safeStr(it.discount_type).toLowerCase();
    const discType: 'percent' | 'amount' | undefined =
      rawDiscType === 'percent' || rawDiscType === '%' ? 'percent'
      : rawDiscType === 'amount' || rawDiscType === 'value' ? 'amount'
      : undefined;
    const discVal = safeNum(it.discount_value ?? it.discount);

    return {
      description: safeStr(it.description || it.name || it.product_name, ''),
      hsn_sac: safeStr(it.hsn_sac || it.hsn || it.sac, '') || undefined,
      quantity: qty,
      unit: safeStr(it.unit || it.uom, '') || undefined,
      unit_price: unitPrice,
      discount: discVal || undefined,
      discount_type: discType,
      discount_percent: discType === 'percent' ? discVal : undefined,
      discount_amount: discType === 'amount' ? discVal : undefined,
      tax_rate: safeNumOrUndefined(it.gst_rate ?? it.tax_rate),
      total,
      confidence: safeNumOrUndefined(it.confidence),
    };
  });

  const billDiscTypeRaw = safeStr(root.bill_discount_type).toLowerCase();
  const billDiscType: 'percent' | 'amount' | undefined =
    billDiscTypeRaw === 'percent' || billDiscTypeRaw === '%' ? 'percent'
    : billDiscTypeRaw === 'amount' ? 'amount'
    : undefined;

  const packApplyRaw = safeStr(root.packing_apply_type).toLowerCase();
  const packApply: 'before_tax' | 'after_tax' | undefined =
    packApplyRaw === 'before_tax' ? 'before_tax'
    : packApplyRaw === 'after_tax' ? 'after_tax'
    : undefined;

  const billDiscApplyRaw = safeStr(root.bill_discount_apply_type).toLowerCase();
  const billDiscApply: 'before_tax' | 'after_tax' | undefined =
    billDiscApplyRaw === 'before_tax' ? 'before_tax'
    : billDiscApplyRaw === 'after_tax' ? 'after_tax'
    : undefined;

  return {
    invoice_number: safeStr(root.invoice_number || root.bill_number || root.invoice_no),
    invoice_date: normalizeDateInput(root.invoice_date || root.date) || getLocalToday(),
    due_date: normalizeDateInput(root.due_date) || undefined,
    supplier: {
      name: safeStr(supplier.name || root.supplier_name || root.party_name),
      gstin: safeStr(supplier.gstin || root.vendor_gstin || root.gstin) || undefined,
      email: safeStr(supplier.email || root.supplier_email) || undefined,
      phone: safeStr(supplier.phone || root.supplier_phone) || undefined,
      address: safeStr(supplier.address || root.supplier_address) || undefined,
      confidence: safeNumOrUndefined(supplier.confidence || root.supplier_confidence),
    },
    items: items.length ? items : [{ description: '', quantity: 1, unit_price: 0, total: 0 }],
    subtotal: safeNum(root.subtotal ?? root.taxable_subtotal),
    tax_amount: safeNum(root.tax_amount ?? root.total_tax),
    discount_amount: safeNum(root.discount_amount ?? root.discount),
    grand_total: safeNum(root.grand_total ?? root.total_amount ?? root.total),
    currency: safeStr(root.currency || 'INR'),
    notes: safeStr(root.notes) || undefined,
    overall_confidence: safeNumOrUndefined(root.total_confidence ?? root.confidence),
    is_interstate: typeof root.is_interstate === 'boolean' ? (root.is_interstate as boolean) : undefined,

    // enhanced bill-format fields — safeNumOrUndefined ensures 0 is not collapsed to undefined
    packing_charges: safeNumOrUndefined(root.packing_charges),
    packing_tax: safeNumOrUndefined(root.packing_tax),
    packing_apply_type: packApply,
    tcs_percent: safeNumOrUndefined(root.tcs_percent),
    tcs_amount: safeNumOrUndefined(root.tcs_amount),
    round_off: safeNumOrUndefined(root.round_off),
    bill_discount_type: billDiscType,
    bill_discount_value: safeNumOrUndefined(root.bill_discount_value),
    bill_discount_apply_type: billDiscApply,
    cgst_total: safeNumOrUndefined(root.total_cgst),
    sgst_total: safeNumOrUndefined(root.total_sgst),
    igst_total: safeNumOrUndefined(root.total_igst),
  };
}

function scoreSupplierMatch(name: string, gstin: string | undefined, s: Supplier): number {
  let score = 0;
  const n1 = normalizeName(name); const n2 = normalizeName(s.name);
  if (n1 && n2) {
    if (n1 === n2) score += 60;
    else if (n2.includes(n1) || n1.includes(n2)) score += 35;
    else {
      const wordsA = new Set(n1.split(' ')); const wordsB = n2.split(' ');
      const overlap = wordsB.filter((w) => wordsA.has(w)).length;
      score += Math.min(30, overlap * 10);
    }
  }
  const sGst = (s.gstin || s.gst_number || '').toUpperCase();
  if (gstin && sGst && String(gstin || '').toUpperCase() === sGst) score += 100;
  return score;
}

function scoreProductMatch(item: OCRLineItem, p: ProductLite): number {
  let score = 0;
  const n1 = normalizeName(item.description); const n2 = normalizeName(p.name);
  if (n1 && n2) {
    if (n1 === n2) score += 60;
    else if (n2.includes(n1) || n1.includes(n2)) score += 35;
    else {
      const wordsA = new Set(n1.split(' ')); const wordsB = n2.split(' ');
      const overlap = wordsB.filter((w) => wordsA.has(w)).length;
      score += Math.min(30, overlap * 8);
    }
  }
  if (item.hsn_sac && p.hsn_sac_code && item.hsn_sac === p.hsn_sac_code) score += 40;
  return score;
}

/* ==================================================================
 * Legacy CSV / JSON import modal
 * ================================================================== */

interface ImportModalProps { isOpen: boolean; onClose: () => void; onImported: () => void }
type ImportRow = Record<string, unknown>;

const PurchaseImportModal = memo(({ isOpen, onClose, onImported }: ImportModalProps) => {
  const { showSuccess, showError } = useNotification();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [parsedRows, setParsedRows] = useState<ImportRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState({ current: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [defaultCompanyId, setDefaultCompanyId] = useState('');
  const [defaultBranchId, setDefaultBranchId] = useState('');
  const [loadingCompanies, setLoadingCompanies] = useState(false);
  const [loadingBranches, setLoadingBranches] = useState(false);

  const [previewPage, setPreviewPage] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isImporting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isImporting, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoadingCompanies(true);
    apiClient.getCompanies()
      .then((res: unknown) => {
        if (!active) return;
        const list = unwrapList<Company>(res);
        setCompanies(list);
        if (list.length > 0) setDefaultCompanyId(String(list[0].id));
      })
      .catch(() => {})
      .finally(() => { if (active) setLoadingCompanies(false); });
    apiClient.request('GET', '/suppliers')
      .then((res: unknown) => { if (active) setSuppliers(unwrapList<Supplier>(res)); })
      .catch(() => {});
    return () => { active = false; };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setParsedRows([]); setFileName(''); setError(null);
      setImportProgress({ current: 0, total: 0 });
      setCompanies([]); setBranches([]); setSuppliers([]);
      setDefaultCompanyId(''); setDefaultBranchId(''); setPreviewPage(0);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!defaultCompanyId) { setBranches([]); setDefaultBranchId(''); return; }
    let active = true;
    setLoadingBranches(true);
    apiClient.getBranchesByCompany(Number(defaultCompanyId))
      .then((res: unknown) => {
        if (!active) return;
        const list = unwrapList<Branch>(res);
        setBranches(list);
        setDefaultBranchId(list.length > 0 ? String(list[0].id) : '');
      })
      .catch(() => { if (active) { setBranches([]); setDefaultBranchId(''); } })
      .finally(() => { if (active) setLoadingBranches(false); });
    return () => { active = false; };
  }, [defaultCompanyId]);

  const handleFile = useCallback((file: File) => {
    setError(null); setParsedRows([]); setFileName(file.name); setPreviewPage(0);
    const extension = file.name.split('.').pop()?.toLowerCase();
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = (e.target?.result as string) ?? '';
      try {
        if (extension === 'json') {
          const data = JSON.parse(text);
          if (!Array.isArray(data)) throw new Error('JSON file must contain an array of purchase objects.');
          setParsedRows(data as ImportRow[]);
        } else if (extension === 'csv') { setParsedRows(parseCSV(text)); }
        else { throw new Error('Unsupported file type. Please upload .csv or .json.'); }
      } catch (err: unknown) { setError(getErrorMessage(err, 'Failed to parse file.')); setParsedRows([]); }
    };
    reader.onerror = () => setError('Failed to read file.');
    reader.readAsText(file);
  }, []);

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  };

  const downloadTemplate = (type: 'csv' | 'json') => {
    if (type === 'csv') {
      const headers = [
        'purchase_number', 'supplier_id', 'supplier_name', 'supplier_email',
        'purchase_date', 'due_date', 'grand_total', 'paid_amount', 'status',
        'payment_status', 'warehouse', 'company_id', 'branch_id',
        'payment_amount', 'payment_method', 'payment_reference', 'payment_date',
        'payment_notes', 'payment_direction'
      ];
      const sampleRow = [
        'PO-2024-001', '1', 'ABC Supplies', 'supplier@abc.com',
        '2024-01-15', '2024-02-15', '1000.00', '500.00', 'Ordered',
        'Partial', 'Main Warehouse', '1', '1',
        '500.00', 'Bank Transfer', 'REF001', '2024-01-15',
        'Partial payment', 'outward'
      ];
      const csvContent = headers.map(escapeCsvField).join(',') + '\n' + sampleRow.map(escapeCsvField).join(',');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'purchase_template.csv'; a.click();
      URL.revokeObjectURL(url);
    } else {
      const jsonData = [{
        purchase_number: 'PO-2024-001', supplier_id: 1, supplier_name: 'ABC Supplies',
        supplier_email: 'supplier@abc.com', purchase_date: '2024-01-15', due_date: '2024-02-15',
        grand_total: 1000.0, paid_amount: 500.0, status: 'Ordered', payment_status: 'Partial',
        warehouse: 'Main Warehouse', company_id: 1, branch_id: 1,
        items: [{ product_id: 1, quantity: 1, unit_price: 1000.0, total: 1180.0 }],
        payments: [{ amount: 500.0, payment_method: 'Bank Transfer', reference: 'REF001', payment_date: '2024-01-15', notes: 'Partial payment', payment_direction: 'outward', company_id: 1, branch_id: 1 }],
      }];
      const blob = new Blob([JSON.stringify(jsonData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'purchase_template.json'; a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleImport = async () => {
    if (parsedRows.length === 0) { setError('No data to import.'); return; }
    const firstRow = parsedRows[0];
    const keys = Object.keys(firstRow).map((k) => k.toLowerCase());
    const missing = ['purchase_number', 'grand_total'].filter((f) => !keys.includes(f));
    if (missing.length > 0) { setError(`Missing required columns: ${missing.join(', ')}`); return; }
    if (!defaultCompanyId) { setError('Please select a default company.'); return; }

    setIsImporting(true);
    setImportProgress({ current: 0, total: parsedRows.length });
    let successCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < parsedRows.length; i++) {
      const row = parsedRows[i];
      const normalizedRow: Record<string, unknown> = {};
      Object.keys(row).forEach((key) => { normalizedRow[key.toLowerCase()] = row[key]; });
      try {
        const supplierId = await resolveSupplier(normalizedRow, suppliers, setSuppliers);
        if (!supplierId) throw new Error('Supplier not found and could not be created.');
        const companyId = normalizedRow.company_id ? Number(normalizedRow.company_id) : Number(defaultCompanyId);
        const branchId = normalizedRow.branch_id ? Number(normalizedRow.branch_id) : defaultBranchId ? Number(defaultBranchId) : 1;
        const grandTotal = safeNum(normalizedRow.grand_total);
        const paidAmount = safeNum(normalizedRow.paid_amount);
        const status = String(normalizedRow.status || 'Ordered');
        const paymentStatus = String(normalizedRow.payment_status || (paidAmount >= grandTotal ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Unpaid'));

        const payload: Record<string, unknown> = {
          purchase_number: normalizedRow.purchase_number,
          bill_number: normalizedRow.purchase_number,
          supplier_id: supplierId,
          purchase_date: normalizedRow.purchase_date || getLocalToday(),
          due_date: normalizedRow.due_date || null,
          grand_total: grandTotal,
          paid_amount: paidAmount,
          status,
          payment_status: paymentStatus,
          warehouse: normalizedRow.warehouse || 'Main Warehouse',
          company_id: companyId,
          branch_id: branchId,
          items: Array.isArray(normalizedRow.items)
            ? (normalizedRow.items as Record<string, unknown>[]).map((item) => ({
                product_id: Number(item.product_id) || null,
                product_name: item.product_name || '',
                quantity: Number(item.quantity || 1),
                purchase_price: Number(item.purchase_price || item.unit_price || 0),
                total: Number(item.total || safeNum(item.quantity) * safeNum(item.purchase_price)),
              }))
            : [],
        };
        Object.keys(payload).forEach((key) => payload[key] === undefined && delete payload[key]);

        let newPurchaseResponse: unknown;
        if (typeof (apiClient as { createPurchaseInvoice?: unknown }).createPurchaseInvoice === 'function') {
          newPurchaseResponse = await (apiClient as { createPurchaseInvoice: (p: unknown) => Promise<unknown> }).createPurchaseInvoice(payload);
        } else {
          newPurchaseResponse = await apiClient.request('POST', '/purchase-invoices', payload);
        }
        const newPurchaseId = extractId(newPurchaseResponse);
        if (!newPurchaseId) throw new Error('Purchase created but ID extraction failed.');
        successCount++;
      } catch (err: unknown) { errors.push(`Row ${i + 1}: ${getDetailedError(err)}`); }
      setImportProgress({ current: i + 1, total: parsedRows.length });
    }

    setIsImporting(false);
    if (successCount > 0) {
      showSuccess('Import completed', `${successCount} purchase(s) created.`);
      safeLog({ module: 'Purchases', action: 'Import', status: 'success', message: `Imported ${successCount} purchases from ${fileName}` });
      onImported();
    }
    if (errors.length > 0) {
      const summary = errors.slice(0, 5).join('; ');
      showError('Some rows failed', summary);
      setError(summary);
    } else if (successCount === parsedRows.length) { onClose(); }
  };

  if (!isOpen) return null;

  const totalPages = Math.ceil(parsedRows.length / 10);
  const currentPreviewRows = parsedRows.slice(previewPage * 10, (previewPage + 1) * 10);

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto" role="dialog" aria-modal="true" tabIndex={-1}>
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={onClose} />
        <div className="animate-fadeIn relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-500/10">
                <FiUpload size={18} />
              </div>
              <div>
                <h2 className="text-lg font-bold tracking-tight text-slate-900">Import Purchases</h2>
                <p className="text-xs text-slate-500">Upload a CSV or JSON file to bulk create purchases.</p>
              </div>
            </div>
            <button onClick={onClose} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
              <FiX size={18} />
            </button>
          </div>

          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Default Company *</label>
              <div className="relative">
                <select value={defaultCompanyId} onChange={(e) => setDefaultCompanyId(e.target.value)} disabled={loadingCompanies}
                  className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 shadow-sm outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                  <option value="">Select Company</option>
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Default Branch</label>
              <div className="relative">
                <select value={defaultBranchId} onChange={(e) => setDefaultBranchId(e.target.value)} disabled={loadingBranches || !defaultCompanyId}
                  className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 shadow-sm outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400">
                  <option value="">Select Branch</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              </div>
            </div>
          </div>

          <div className="mb-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-xs text-slate-600">
            <p className="mb-2 font-semibold text-slate-700">File format requirements</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>CSV or JSON file.</li>
              <li>Required columns: <code className="rounded bg-slate-100 px-1">purchase_number</code>, <code className="rounded bg-slate-100 px-1">grand_total</code></li>
              <li>Supplier: <code className="rounded bg-slate-100 px-1">supplier_id</code> or <code className="rounded bg-slate-100 px-1">supplier_name</code></li>
            </ul>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-3">
            <input ref={fileInputRef} type="file" accept=".csv,.json" onChange={onFileChange} className="hidden" />
            <button onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white transition hover:bg-slate-800">
              <FiUpload size={16} /> Choose File
            </button>
            <span className="truncate text-sm text-slate-500">{fileName || 'No file selected'}</span>
          </div>

          <div className="mb-4 flex flex-wrap gap-4">
            <button onClick={() => downloadTemplate('csv')} className="text-sm font-medium text-indigo-600 underline-offset-2 hover:underline">Download CSV template</button>
            <button onClick={() => downloadTemplate('json')} className="text-sm font-medium text-indigo-600 underline-offset-2 hover:underline">Download JSON template</button>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-sm text-rose-700">
              <FiAlertCircle className="mt-0.5 shrink-0" size={16} />
              <span className="break-words">{error}</span>
            </div>
          )}

          {parsedRows.length > 0 && (
            <div className="mb-4 space-y-2">
              <div className="max-h-64 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr>
                      {Object.keys(parsedRows[0]).slice(0, 8).map((key) => (
                        <th key={key} className="px-2 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">{key}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {currentPreviewRows.map((row, idx) => (
                      <tr key={idx} className="border-t border-slate-100">
                        {Object.values(row).slice(0, 8).map((value, i) => (
                          <td key={i} className="max-w-[150px] truncate px-2 py-1.5 text-xs">
                            {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {totalPages > 1 && (
                <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                  <span>Page {previewPage + 1} of {totalPages} ({parsedRows.length} rows total)</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={previewPage === 0}
                      onClick={() => setPreviewPage((p) => Math.max(0, p - 1))}
                      className="rounded border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={previewPage >= totalPages - 1}
                      onClick={() => setPreviewPage((p) => Math.min(totalPages - 1, p + 1))}
                      className="rounded border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {isImporting && (
            <div className="mb-4">
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <FiPackage className="animate-spin" size={16} />
                Importing… {importProgress.current}/{importProgress.total}
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div className="h-2 rounded-full bg-indigo-600 transition-all"
                  style={{ width: `${importProgress.total > 0 ? (importProgress.current / importProgress.total) * 100 : 0}%` }} />
              </div>
            </div>
          )}

          <div className="mt-6 flex justify-end gap-3">
            <button onClick={onClose} disabled={isImporting}
              className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50">
              Cancel
            </button>
            <button onClick={handleImport} disabled={parsedRows.length === 0 || isImporting}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50">
              {isImporting ? 'Importing…' : 'Import Purchases'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
PurchaseImportModal.displayName = 'PurchaseImportModal';

/* ==================================================================
 * Purchase OCR Wizard — with cookie-backed alias learning
 * ================================================================== */

interface PurchaseOCRModalProps { isOpen: boolean; onClose: () => void; onImported: () => void }

const PurchaseOCRModal = memo(({ isOpen, onClose, onImported }: PurchaseOCRModalProps) => {
  const { showSuccess, showError } = useNotification();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [step, setStep] = useState<OCRStep>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<OCRErrorInfo | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [envWarning, setEnvWarning] = useState<string | null>(null);
  const [geminiModel, setGeminiModel] = useState<string>('');
  const [geminiSource, setGeminiSource] = useState<string>('');

  const [extracted, setExtracted] = useState<OCRInvoiceData | null>(null);

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<ProductLite[]>([]);
  const [supplierMode, setSupplierMode] = useState<'existing' | 'new'>('new');
  const [matchedSupplierId, setMatchedSupplierId] = useState<number | null>(null);
  const [items, setItems] = useState<LineItemDraft[]>([]);
  const [loadingMappings, setLoadingMappings] = useState(false);

  const [payments, setPayments] = useState<PaymentDraft[]>([]);

  const [generalDiscountType, setGeneralDiscountType] = useState<'percent' | 'amount'>('percent');
  const [generalDiscountPercent, setGeneralDiscountPercent] = useState<number>(0);
  const [generalDiscountAmountInput, setGeneralDiscountAmountInput] = useState<number>(0);
  const [generalDiscountApplyType, setGeneralDiscountApplyType] = useState<'before_tax' | 'after_tax'>('before_tax');
  const [packingCharges, setPackingCharges] = useState<number>(0);
  const [packingApplyType, setPackingApplyType] = useState<'before_tax' | 'after_tax'>('after_tax');
  const [tcsPercent, setTcsPercent] = useState<number>(0);
  const [autoRoundOff, setAutoRoundOff] = useState<boolean>(true);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [companyId, setCompanyId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [purchaseStatus, setPurchaseStatus] = useState<string>('Ordered');
  const [warehouse, setWarehouse] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitDiagnostics, setSubmitDiagnostics] = useState<Record<string, unknown> | null>(null);

  const cancelOCR = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setOcrLoading(false);
  }, []);

  const resetAll = useCallback(() => {
    cancelOCR();
    setStep('upload'); setFile(null); setOcrLoading(false); setOcrError(null); setDragOver(false);
    if (previewUrl) { URL.revokeObjectURL(previewUrl); setPreviewUrl(null); }
    setExtracted(null); setSupplierMode('new'); setMatchedSupplierId(null); setItems([]); setPayments([]);
    setCompanyId(''); setBranchId(''); setPurchaseStatus('Ordered'); setWarehouse(''); setSubmitting(false);
    setGeneralDiscountType('percent'); setGeneralDiscountPercent(0); setGeneralDiscountAmountInput(0);
    setGeneralDiscountApplyType('before_tax');
    setPackingCharges(0); setPackingApplyType('after_tax'); setTcsPercent(0); setAutoRoundOff(true);
    setSubmitError(null); setSubmitDiagnostics(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  }, [cancelOCR, previewUrl]);

  useEffect(() => {
    if (!isOpen) { const t = window.setTimeout(resetAll, 200); return () => window.clearTimeout(t); }
  }, [isOpen, resetAll]);

  const refreshConfig = useCallback(() => {
    const { apiKey, model, source, authKind } = readGeminiConfig();
    setGeminiModel(model);
    setGeminiSource(source);

    if (!apiKey) {
      setEnvWarning('Gemini credential not found. Open Settings → AI and paste your Gemini API key.');
    } else if (authKind === 'unknown') {
      setEnvWarning(
        `The saved credential is not a recognized Google API key. ` +
        'Gemini API keys look like "AIzaSy…" or "AQ.Ab8RN6…". Please replace it in Settings → AI.'
      );
    } else if (authKind === 'oauth') {
      setEnvWarning(
        'You are using an OAuth access token (starts with "ya29."). These expire quickly and are not ' +
        'recommended for browser use. Please use a regular API key from Settings → AI instead.'
      );
    } else {
      setEnvWarning(null);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    refreshConfig();
    window.addEventListener('storage', refreshConfig);
    return () => window.removeEventListener('storage', refreshConfig);
  }, [isOpen, refreshConfig]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        if (ocrLoading) {
          cancelOCR();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting, ocrLoading, cancelOCR, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    apiClient.getCompanies()
      .then((res) => {
        if (!active) return;
        const list = unwrapList<Company>(res);
        setCompanies(list);
        if (list.length === 1) setCompanyId(String(list[0].id));
      })
      .catch(() => {});
    return () => { active = false; };
  }, [isOpen]);

  useEffect(() => {
    if (!companyId) { setBranches([]); setBranchId(''); return; }
    let active = true;
    apiClient.getBranchesByCompany(Number(companyId))
      .then((res) => {
        if (!active) return;
        const list = unwrapList<Branch>(res);
        setBranches(list);
        if (list.length === 1) setBranchId(String(list[0].id));
      })
      .catch(() => { if (active) setBranches([]); });
    return () => { active = false; };
  }, [companyId]);

  /** Apply extracted bill-level fields to wizard state with full reset of prior values */
  const hydrateFromExtracted = useCallback((data: OCRInvoiceData) => {
    // Packing
    setPackingCharges(typeof data.packing_charges === 'number' ? Math.max(0, data.packing_charges) : 0);
    setPackingApplyType(data.packing_apply_type || 'after_tax');

    // TCS
    setTcsPercent(typeof data.tcs_percent === 'number' ? Math.max(0, data.tcs_percent) : 0);

    // Bill discount
    if (typeof data.bill_discount_value === 'number') {
      const t = data.bill_discount_type || (data.bill_discount_value <= 100 ? 'percent' : 'amount');
      setGeneralDiscountType(t);
      if (t === 'percent') {
        setGeneralDiscountPercent(data.bill_discount_value);
        setGeneralDiscountAmountInput(0);
      } else {
        setGeneralDiscountAmountInput(data.bill_discount_value);
        setGeneralDiscountPercent(0);
      }
    } else {
      setGeneralDiscountType('percent');
      setGeneralDiscountPercent(0);
      setGeneralDiscountAmountInput(0);
    }
    setGeneralDiscountApplyType(data.bill_discount_apply_type || 'before_tax');

    // Round-off
    setAutoRoundOff(true);
  }, []);

  const runOCR = useCallback(async (f: File, modelOverride?: string) => {
    setOcrLoading(true);
    setOcrError(null);

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    const configured = readGeminiConfig().model;
    const candidates = modelOverride
      ? [modelOverride]
      : Array.from(new Set([configured, ...GEMINI_MODEL_FALLBACKS]));

    let lastError: unknown = null;

    for (const model of candidates) {
      if (abortController.signal.aborted) break;
      try {
        const data = await extractWithGemini(f, model, abortController.signal);
        if (abortController.signal.aborted) return;

        setExtracted(data);

        // Build drafts — apply aliases so product mapping is instant
        setItems(data.items.map((it) => {
          const aliasUnit = recallUnit(it.unit || '');
          const aliasHsn = !it.hsn_sac ? recallHsn(it.description) : null;

          // Discount normalization
          let discType: 'percent' | 'amount' = 'percent';
          let discPct = 0;
          let discAmt = 0;
          if (it.discount_type === 'amount') {
            discType = 'amount'; discAmt = it.discount_amount ?? it.discount ?? 0;
          } else if (it.discount_type === 'percent') {
            discType = 'percent'; discPct = it.discount_percent ?? it.discount ?? 0;
          } else if (typeof it.discount === 'number' && it.discount > 0) {
            if (it.discount <= 100) { discType = 'percent'; discPct = it.discount; }
            else { discType = 'amount'; discAmt = it.discount; }
          }

          return {
            id: uid('item'),
            description: it.description,
            hsn_sac: it.hsn_sac || aliasHsn || undefined,
            quantity: it.quantity,
            unit: it.unit || aliasUnit || undefined,
            unit_price: it.unit_price,
            tax_rate: it.tax_rate ?? 0,
            discount_type: discType,
            discount_percent: discPct,
            discount_amount: discAmt,
            total: it.total,
            action: 'new' as const,
            matched_product_id: null,
            matched_product_name: null,
          };
        }));

        hydrateFromExtracted(data);

        setGeminiModel(model);
        setStep('verify');
        showSuccess('Scan complete', `Extracted ${data.items.length} line item(s) via ${model}.`);
        setOcrLoading(false);
        return;
      } catch (err: unknown) {
        if (abortController.signal.aborted) {
          setOcrLoading(false);
          return;
        }
        lastError = err;
        const info = classifyOCRError(err);

        if (info.kind !== 'model') {
          setOcrError(info);
          setOcrLoading(false);
          return;
        }
        // Spaced retry backoff to avoid quota burns
        await sleep(500);
      }
    }

    if (!abortController.signal.aborted) {
      setOcrError(classifyOCRError(lastError));
      setOcrLoading(false);
    }
  }, [showSuccess, hydrateFromExtracted]);

  const handleFile = useCallback((f: File) => {
    if (!f) return;
    if (f.size > OCR_MAX_BYTES) { showError('File too large', 'Maximum size is 10 MB.'); return; }
    const lower = f.name.toLowerCase();
    const isImage = f.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(lower);
    const isPdf = f.type === 'application/pdf' || lower.endsWith('.pdf');
    if (!isImage && !isPdf) {
      showError('Unsupported file', 'Please upload a PNG, JPG, WEBP, or PDF invoice.');
      return;
    }
    setFile(f);
    if (isImage) {
      setPreviewUrl(URL.createObjectURL(f));
    } else {
      setPreviewUrl(null);
    }
    void runOCR(f);
  }, [runOCR, showError]);

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) handleFile(f);
  };

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault(); setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) handleFile(f);
  };

  const retryWithSameModel = useCallback(() => {
    if (file) void runOCR(file);
  }, [file, runOCR]);

  const retryWithAlternateModel = useCallback(() => {
    if (!file) return;
    const list = GEMINI_MODEL_FALLBACKS as readonly string[];
    const idx = list.indexOf(geminiModel);
    const next = list[(idx + 1) % list.length] || DEFAULT_GEMINI_MODEL;
    setGeminiModel(next);
    showSuccess('Switching model', `Retrying with ${next}…`);
    void runOCR(file, next);
  }, [file, geminiModel, runOCR, showSuccess]);

  const skipOCR = useCallback(() => {
    setExtracted({
      invoice_number: '', invoice_date: getLocalToday(),
      supplier: { name: '' },
      items: [{ description: '', quantity: 1, unit_price: 0, total: 0 }],
      subtotal: 0, tax_amount: 0, discount_amount: 0, grand_total: 0, currency: 'INR',
    });
    setItems([{
      id: uid('item'),
      description: '',
      quantity: 1,
      unit_price: 0,
      tax_rate: 0,
      discount_type: 'percent',
      discount_percent: 0,
      discount_amount: 0,
      total: 0,
      action: 'new',
      matched_product_id: null,
      matched_product_name: null,
    }]);
    setStep('verify');
  }, []);

  useEffect(() => {
    if (step !== 'verify') return;
    if (suppliers.length > 0 && products.length > 0) return;
    let active = true;
    setLoadingMappings(true);
    Promise.allSettled([
      suppliers.length === 0 ? apiClient.request('GET', '/suppliers') : Promise.resolve(null),
      products.length === 0 ? apiClient.getAllProducts() : Promise.resolve(null),
    ]).then(([supRes, prodRes]) => {
      if (!active) return;
      if (supRes.status === 'fulfilled' && supRes.value) setSuppliers(unwrapList<Supplier>(supRes.value));
      if (prodRes.status === 'fulfilled' && prodRes.value) setProducts(unwrapList<ProductLite>(prodRes.value));
    }).finally(() => { if (active) setLoadingMappings(false); });
    return () => { active = false; };
  }, [step, suppliers.length, products.length]);

  // Supplier matching using cookie aliases first
  useEffect(() => {
    if (!extracted) return;
    if (suppliers.length === 0) return;
    const supplierName = extracted.supplier.name;
    const supplierGstin = extracted.supplier.gstin;

    const remembered = recallSupplierId(supplierName, supplierGstin);
    if (remembered && suppliers.some((s) => s.id === remembered)) {
      setMatchedSupplierId(remembered);
      setSupplierMode('existing');
      return;
    }

    if (supplierName || supplierGstin) {
      let best: { id: number; score: number } | null = null;
      for (const s of suppliers) {
        const score = scoreSupplierMatch(supplierName, supplierGstin, s);
        if (!best || score > best.score) best = { id: s.id, score };
      }
      if (best && best.score >= 50) {
        setMatchedSupplierId(best.id); setSupplierMode('existing');
        if (supplierName) rememberSupplierAlias(supplierName, supplierGstin, best.id);
      } else {
        setMatchedSupplierId(null); setSupplierMode('new');
      }
    }
  }, [extracted, suppliers]);

  // Product matching using cookie aliases first
  useEffect(() => {
    if (!extracted) return;
    if (products.length === 0) return;
    const aliasesToRemember: Array<{ description: string; hsn?: string; unit?: string; productId: number }> = [];

    setItems((prev) => prev.map((draft) => {
      const it = extracted.items.find((x) => x.description === draft.description) || {
        description: draft.description,
        hsn_sac: draft.hsn_sac,
        quantity: draft.quantity,
        unit_price: draft.unit_price,
        total: draft.total,
      } as OCRLineItem;

      const remembered = recallProductId(it.description, it.hsn_sac);
      if (remembered) {
        const product = products.find((p) => p.id === remembered);
        if (product) {
          return {
            ...draft,
            action: 'existing' as const,
            matched_product_id: product.id,
            matched_product_name: product.name,
            hsn_sac: draft.hsn_sac || product.hsn_sac_code || undefined,
            unit: draft.unit || product.unit || undefined,
          };
        }
      }

      let best: { id: number; name: string; score: number } | null = null;
      for (const p of products) {
        const score = scoreProductMatch(it, p);
        if (!best || score > best.score) best = { id: p.id, name: p.name, score };
      }
      const matched = best && best.score >= 40 ? best : null;
      if (matched && it.description) {
        aliasesToRemember.push({ description: it.description, hsn: it.hsn_sac, unit: it.unit, productId: matched.id });
      }

      return {
        ...draft,
        action: matched ? ('existing' as const) : ('new' as const),
        matched_product_id: matched ? matched.id : null,
        matched_product_name: matched ? matched.name : null,
      };
    }));

    for (const a of aliasesToRemember) {
      rememberProductAlias(a.description, a.hsn, a.unit, a.productId);
    }
  }, [extracted, products]);

  const itemSubtotal = useMemo(
    () => round2(items.filter((i) => i.action !== 'skip').reduce((s, i) => s + i.quantity * i.unit_price, 0)),
    [items]
  );

  const itemDiscountTotal = useMemo(
    () => round2(items.filter((i) => i.action !== 'skip').reduce((s, i) => s + effectiveItemDiscount(i), 0)),
    [items]
  );

  const taxableBeforeBillDiscount = useMemo(
    () => round2(Math.max(0, itemSubtotal - itemDiscountTotal)),
    [itemSubtotal, itemDiscountTotal]
  );

  const itemTaxTotal = useMemo(
    () => round2(items.filter((i) => i.action !== 'skip').reduce((s, i) => {
      const base = Math.max(0, i.quantity * i.unit_price - effectiveItemDiscount(i));
      return s + base * (effectiveItemGst(i) / 100);
    }, 0)),
    [items]
  );

  const effectiveTaxRate = taxableBeforeBillDiscount > 0 ? itemTaxTotal / taxableBeforeBillDiscount : 0;

  const generalDiscountAmount = useMemo(() => {
    const raw = generalDiscountType === 'percent'
      ? taxableBeforeBillDiscount * Math.min(100, Math.max(0, generalDiscountPercent)) / 100
      : Math.max(0, generalDiscountAmountInput);
    return round2(Math.min(taxableBeforeBillDiscount, raw));
  }, [generalDiscountType, generalDiscountPercent, generalDiscountAmountInput, taxableBeforeBillDiscount]);

  const discountedTaxable = generalDiscountApplyType === 'before_tax'
    ? round2(Math.max(0, taxableBeforeBillDiscount - generalDiscountAmount))
    : taxableBeforeBillDiscount;

  const taxAfterBillDiscount = useMemo(() => {
    if (generalDiscountApplyType === 'after_tax') return itemTaxTotal;
    if (taxableBeforeBillDiscount <= 0) return 0;
    const factor = discountedTaxable / taxableBeforeBillDiscount;
    return round2(itemTaxTotal * factor);
  }, [generalDiscountApplyType, itemTaxTotal, taxableBeforeBillDiscount, discountedTaxable]);

  const packingTax = packingApplyType === 'before_tax'
    ? round2(Math.max(0, packingCharges) * effectiveTaxRate)
    : 0;

  const totalTaxWithPacking = round2(taxAfterBillDiscount + packingTax);
  const afterTaxGeneralDiscount = generalDiscountApplyType === 'after_tax' ? generalDiscountAmount : 0;

  const totalBeforeTcs = useMemo(() => round2(Math.max(0,
    discountedTaxable
    + (packingApplyType === 'before_tax' ? Math.max(0, packingCharges) : 0)
    + totalTaxWithPacking
    - afterTaxGeneralDiscount
    + (packingApplyType === 'after_tax' ? Math.max(0, packingCharges) : 0)
  )), [discountedTaxable, packingApplyType, packingCharges, totalTaxWithPacking, afterTaxGeneralDiscount]);

  const tcsAmount = round2(totalBeforeTcs * Math.min(100, Math.max(0, tcsPercent)) / 100);
  const totalBeforeRoundOff = round2(totalBeforeTcs + tcsAmount);

  const roundOffDelta = useMemo(
    () => (autoRoundOff ? round2(Math.round(totalBeforeRoundOff) - totalBeforeRoundOff) : 0),
    [autoRoundOff, totalBeforeRoundOff]
  );

  const draftGrandTotal = useMemo(
    () => round2(Math.max(0, totalBeforeRoundOff + roundOffDelta)),
    [totalBeforeRoundOff, roundOffDelta]
  );

  const totalPaid = useMemo(
    () => round2(payments.reduce((s, p) => s + safeNum(p.amount), 0)),
    [payments]
  );
  const remaining = Math.max(0, round2(draftGrandTotal - totalPaid));

  const handleBack = useCallback(() => {
    const order: OCRStep[] = ['upload', 'verify', 'charges', 'overview'];
    const idx = order.indexOf(step);
    if (idx > 0) setStep(order[idx - 1]);
  }, [step]);

  const handleNext = useCallback(() => {
    const order: OCRStep[] = ['upload', 'verify', 'charges', 'overview'];
    const idx = order.indexOf(step);
    if (idx < order.length - 1) setStep(order[idx + 1]);
  }, [step]);

  const updateItemField = useCallback((id: string, patch: Partial<LineItemDraft>) => {
    setItems((prev) => prev.map((it) => {
      if (it.id !== id) return it;
      const next = { ...it, ...patch };
      // Remember alias when a product is matched manually
      if (patch.matched_product_id && (patch.action === 'existing' || next.action === 'existing')) {
        rememberProductAlias(next.description, next.hsn_sac, next.unit, patch.matched_product_id);
      }
      // Remember unit alias when manually edited
      if (patch.unit && patch.unit.trim()) {
        rememberUnitAlias(patch.unit, patch.unit);
      }
      return next;
    }));
  }, []);

  const removeItem = useCallback((id: string) => { setItems((prev) => prev.filter((it) => it.id !== id)); }, []);

  const addBlankItem = useCallback(() => {
    setItems((prev) => [...prev, {
      id: uid('item'), description: '', quantity: 1, unit_price: 0, tax_rate: 0,
      discount_type: 'percent', discount_percent: 0, discount_amount: 0, total: 0,
      action: 'new', matched_product_id: null, matched_product_name: null,
    }]);
  }, []);

  const addPayment = useCallback((preset?: Partial<PaymentDraft>) => {
    setPayments((prev) => [...prev, {
      id: uid('pay'), amount: 0, payment_method: 'bank_transfer', payment_direction: 'outward',
      reference_no: `PAY-${Date.now()}`, transaction_date: getLocalToday(), remarks: '', ...preset,
    }]);
  }, []);

  const removePayment = useCallback((id: string) => { setPayments((prev) => prev.filter((p) => p.id !== id)); }, []);
  const updatePayment = useCallback((id: string, patch: Partial<PaymentDraft>) => {
    setPayments((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }, []);

  const canSubmit = useMemo(() => {
    if (!extracted) return false;
    if (!companyId) return false;
    if (!extracted.invoice_number.trim()) return false;
    if (supplierMode === 'existing' && !matchedSupplierId) return false;
    if (supplierMode === 'new' && !extracted.supplier.name.trim()) return false;
    if (items.filter((i) => i.action !== 'skip').length === 0) return false;
    return true;
  }, [extracted, companyId, supplierMode, matchedSupplierId, items]);

  const handleSubmit = useCallback(async () => {
    if (!extracted || !canSubmit || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    setSubmitDiagnostics(null);

    const diagnostics: Record<string, unknown> = {};
    const numericCompanyId = Number(companyId);
    const numericBranchId = branchId ? Number(branchId) : 1;
    const purchaseNumber = extracted.invoice_number.trim();

    try {
      let supplierId: number | null = null;

      if (supplierMode === 'existing' && matchedSupplierId) {
        supplierId = matchedSupplierId;
        if (extracted.supplier.name) rememberSupplierAlias(extracted.supplier.name, extracted.supplier.gstin, matchedSupplierId);
      } else {
        const supplierPayload = buildSupplierPayload({
          name: extracted.supplier.name,
          gstin: extracted.supplier.gstin,
          email: extracted.supplier.email,
          phone: extracted.supplier.phone,
          address: extracted.supplier.address,
          companyId: numericCompanyId,
          branchId: numericBranchId,
        });
        diagnostics.supplierPayload = supplierPayload;

        try {
          const createdSupplier = await apiClient.request('POST', '/suppliers', supplierPayload);
          supplierId = extractId(createdSupplier);
          diagnostics.supplierCreated = { id: supplierId };
          if (supplierId && extracted.supplier.name) {
            rememberSupplierAlias(extracted.supplier.name, extracted.supplier.gstin, supplierId);
          }
        } catch (supErr) {
          diagnostics.supplierError = getDetailedError(supErr);

          let fallback = suppliers.find(
            (s) => s.name.toLowerCase() === extracted.supplier.name.toLowerCase()
          );
          if (!fallback && suppliers.length > 0) fallback = suppliers[0];

          if (fallback) {
            supplierId = fallback.id;
            diagnostics.supplierFallback = { id: fallback.id, name: fallback.name };
          } else {
            throw new Error(
              `Could not create supplier "${extracted.supplier.name}" and no existing suppliers available.`
            );
          }
        }
      }

      if (!supplierId) throw new Error('Could not resolve a supplier ID.');
      diagnostics.resolvedSupplierId = supplierId;

      // Persist alias for all mapped products
      for (const it of items) {
        if (it.action === 'existing' && it.matched_product_id) {
          rememberProductAlias(it.description, it.hsn_sac, it.unit, it.matched_product_id);
        }
      }

      const paymentStatus = totalPaid >= draftGrandTotal ? 'Paid' : totalPaid > 0 ? 'Partial' : 'Unpaid';

      const purchasePayload = buildPurchasePayload({
        purchaseNumber,
        supplierId,
        purchaseDate: extracted.invoice_date || getLocalToday(),
        dueDate: extracted.due_date || null,
        companyId: numericCompanyId,
        branchId: numericBranchId,
        status: purchaseStatus,
        warehouse,
        items,
        isInterstate: extracted.is_interstate ?? true,
        payments,
        generalDiscountType,
        generalDiscountPercent,
        generalDiscountAmount: generalDiscountAmountInput,
        generalDiscountApplyType,
        packingCharges: round2(packingCharges),
        packingApplyType,
        tcsPercent,
        roundOff: round2(roundOffDelta),
        taxableSubtotal: round2(taxableBeforeBillDiscount),
        itemTaxTotal: round2(itemTaxTotal),
        packingTax: round2(packingTax),
        grandTotal: draftGrandTotal,
        paidAmount: totalPaid,
        paymentStatus,
      });

      diagnostics.purchasePayload = purchasePayload;

      const createResult = await createPurchaseWithVerification(purchasePayload, purchaseNumber);
      diagnostics.createResult = createResult;

      if (!createResult.success) throw new Error(createResult.error || 'Failed to create purchase.');

      let purchaseId = extractId(createResult.data);
      if (!purchaseId) {
        const found = await findPurchaseByNumber(purchaseNumber);
        if (found) { purchaseId = found.id; diagnostics.purchaseIdRecovered = found.id; }
      }
      if (!purchaseId) throw new Error('Purchase created but no ID available.');
      diagnostics.purchaseId = purchaseId;

      const paymentResults: Array<{ ok: boolean; error?: string; amount: number }> = [];
      const validPayments = payments.filter((p) => Number(p.amount) > 0);

      for (let idx = 0; idx < validPayments.length; idx++) {
        const p = validPayments[idx];
        const roundedAmount = round2(Number(p.amount));
        const reference = p.reference_no || `PAY-${purchaseId}-${idx + 1}`;

        try {
          await apiClient.request('POST', '/payments', {
            company_id: numericCompanyId,
            branch_id: numericBranchId,
            invoice_id: purchaseId,
            reference_no: reference,
            ledger_reference: reference,
            amount: roundedAmount,
            payment_method: toBackendPaymentMethod(p.payment_method),
            status: 'completed',
            payment_direction: p.payment_direction || 'outward',
            transaction_date: p.transaction_date || getLocalToday(),
            bank_name: '',
            account_number: '',
            remarks: p.remarks || '',
          });
          paymentResults.push({ ok: true, amount: roundedAmount });
        } catch (err) {
          paymentResults.push({ ok: false, amount: roundedAmount, error: getDetailedError(err) });
        }
      }
      diagnostics.paymentResults = paymentResults;

      const failedPayments = paymentResults.filter((r) => !r.ok).length;

      const verifiedNote = createResult.verified ? ' (verified via fallback)' : '';
      showSuccess(
        'Purchase created',
        `${purchaseNumber || 'Purchase'} saved${verifiedNote}` +
          (totalPaid > 0 ? ` · ₹${round2(totalPaid).toLocaleString('en-IN')} paid` : '') +
          (failedPayments > 0 ? ` (${failedPayments} payment(s) failed)` : '')
      );

      safeLog({
        module: 'Purchases',
        action: 'OCR Import',
        status: 'success',
        message: `Created purchase ${purchaseNumber} with ${items.filter((i) => i.action !== 'skip').length} item(s)`,
      });

      onImported();
      onClose();
    } catch (err: unknown) {
      const userMsg = getErrorMessage(err, 'Failed to save purchase.');
      console.error('[OCR] Save failed:', err, diagnostics);
      setSubmitError(userMsg);
      setSubmitDiagnostics(diagnostics);
      showError('Save failed', userMsg);
    } finally {
      setSubmitting(false);
    }
  }, [
    extracted, canSubmit, submitting, supplierMode, matchedSupplierId, suppliers, items,
    taxableBeforeBillDiscount, itemTaxTotal, packingTax, draftGrandTotal, totalPaid,
    purchaseStatus, warehouse, companyId, branchId, payments,
    generalDiscountType, generalDiscountPercent, generalDiscountAmountInput, generalDiscountApplyType,
    packingCharges, packingApplyType, tcsPercent, roundOffDelta,
    showSuccess, showError, onImported, onClose,
  ]);

  if (!isOpen) return null;

  const stepIndex = OCR_STEPS.findIndex((s) => s.key === step);
  const createResult = submitDiagnostics?.createResult as { verified?: boolean; success?: boolean } | undefined;

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto" role="dialog" aria-modal="true" tabIndex={-1}>
      <div className="flex min-h-full items-start justify-center p-3 sm:p-6">
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={onClose} />
        <div className="animate-fadeIn relative w-full max-w-6xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm">
                <FiZap size={18} />
              </div>
              <div>
                <h2 className="text-base font-bold tracking-tight text-slate-900">AI Purchase Scan</h2>
                <p className="text-xs text-slate-500">
                  Powered by Gemini{geminiModel ? ` · ${geminiModel}` : ''}{geminiSource ? ` · key from ${geminiSource}` : ''}
                </p>
              </div>
            </div>
            <button onClick={onClose}
              className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close">
              <FiX size={18} />
            </button>
          </div>

          {envWarning && (
            <div className="border-b border-amber-200 bg-amber-50 px-5 py-3 sm:px-6">
              <div className="flex items-start gap-2 text-xs text-amber-800">
                <FiAlertCircle className="mt-0.5 shrink-0" size={14} />
                <span>{envWarning}</span>
              </div>
            </div>
          )}

          <div className="border-b border-slate-100 bg-slate-50/60 px-5 py-3 sm:px-6">
            <ol className="flex items-center gap-1 sm:gap-2" aria-label="OCR Wizard Steps" aria-live="polite">
              {OCR_STEPS.map((s, idx) => {
                const isActive = idx === stepIndex;
                const isDone = idx < stepIndex;
                return (
                  <li key={s.key} className="flex min-w-0 flex-1 items-center gap-1 sm:gap-2">
                    <button type="button" onClick={() => { if (idx < stepIndex) setStep(s.key); }} disabled={idx > stepIndex}
                      className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left transition sm:px-3 ${
                        isActive ? 'bg-white shadow-sm ring-1 ring-indigo-500/20'
                          : idx <= stepIndex ? 'hover:bg-white/70' : 'cursor-not-allowed opacity-60'
                      }`}>
                      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                        isDone ? 'bg-emerald-500 text-white' : isActive ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-500'
                      }`}>
                        {isDone ? <FiCheck size={12} /> : idx + 1}
                      </span>
                      <span className={`truncate text-xs font-semibold ${isActive ? 'text-slate-900' : 'text-slate-500'}`}>{s.label}</span>
                    </button>
                    {idx < OCR_STEPS.length - 1 && (
                      <span className={`hidden h-px w-3 shrink-0 sm:block ${idx < stepIndex ? 'bg-emerald-300' : 'bg-slate-200'}`} />
                    )}
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="max-h-[calc(100vh-260px)] overflow-y-auto px-5 py-5 sm:px-6">
            {step === 'upload' && (
              <div className="space-y-5">
                <div
                  onDrop={onDrop}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={(e) => { e.preventDefault(); setDragOver(false); }}
                  className={`rounded-2xl border-2 border-dashed p-6 text-center transition sm:p-10 ${
                    dragOver ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 bg-slate-50/60'
                  }`}>
                  <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
                    <FiImage className="text-indigo-500" size={22} />
                  </div>
                  <p className="mt-4 text-sm font-semibold text-slate-800">Drop supplier invoice here</p>
                  <p className="mt-1 text-xs text-slate-500">PNG, JPG, WEBP or PDF · up to 10 MB</p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                    <input ref={fileInputRef} type="file" accept={OCR_ACCEPT} className="hidden" onChange={onFileChange} />
                    <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFileChange} />
                    <button type="button" onClick={() => fileInputRef.current?.click()} disabled={ocrLoading}
                      className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50">
                      <FiUpload size={15} /> Browse files
                    </button>
                    <button type="button" onClick={() => cameraInputRef.current?.click()} disabled={ocrLoading}
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50">
                      <FiCamera size={15} /> Use camera
                    </button>
                  </div>
                  {previewUrl && (
                    <div className="mx-auto mt-4 max-w-xs overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
                      <img src={previewUrl} alt="Uploaded invoice preview" className="mx-auto max-h-36 w-auto rounded-lg object-contain" />
                    </div>
                  )}
                  {file && (
                    <div className="mx-auto mt-4 flex max-w-sm items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-xs">
                      <span className="truncate font-medium text-slate-700">{file.name}</span>
                      <span className="shrink-0 text-slate-400">{(file.size / 1024).toFixed(1)} KB</span>
                    </div>
                  )}
                </div>

                {ocrLoading && (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4" aria-live="polite">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <FiZap className="animate-pulse text-indigo-600" size={18} />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-indigo-900">Gemini is reading your invoice…</p>
                          <p className="text-xs text-indigo-700/80">Extracting line items, GST, packing, discounts &amp; round-off.</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={cancelOCR}
                        className="shrink-0 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 shadow-sm transition hover:bg-indigo-100">
                        Cancel Scan
                      </button>
                    </div>
                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-indigo-100">
                      <div className="h-full w-1/2 animate-pulse rounded-full bg-indigo-500" />
                    </div>
                  </div>
                )}

                {ocrError && !ocrLoading && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                    <div className="flex items-start gap-2">
                      <FiAlertCircle className="mt-0.5 shrink-0" size={16} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">Automatic extraction unavailable</p>
                        <p className="mt-0.5 break-words text-xs text-amber-700">{ocrError.message}</p>
                        <p className="mt-0.5 text-[10px] uppercase tracking-wide text-amber-600">Kind: {ocrError.kind}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {ocrError.canRetry && file && (
                            <button type="button" onClick={retryWithSameModel}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700">
                              <FiRefreshCw size={12} /> Retry
                            </button>
                          )}
                          {ocrError.canSwitchModel && file && (
                            <button type="button" onClick={retryWithAlternateModel}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-800 hover:bg-amber-100">
                              <FiSliders size={12} /> Try alternate model
                            </button>
                          )}
                          <button type="button" onClick={skipOCR}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700">
                            <FiEdit size={12} /> Enter manually
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs text-slate-600">
                  <FiInfo className="mt-0.5 shrink-0 text-slate-400" size={14} />
                  <span>Tip: Supplier &amp; product aliases are saved in cookies for 400 days — future scans from the same supplier auto-map instantly.</span>
                </div>
              </div>
            )}

            {step === 'verify' && extracted && (
              <div className="space-y-5">
                {typeof extracted.overall_confidence === 'number' && (
                  <div className={`flex items-center gap-2 rounded-xl border p-3 text-xs ${
                    extracted.overall_confidence >= 0.75 ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : extracted.overall_confidence >= 0.5 ? 'border-amber-200 bg-amber-50 text-amber-800'
                        : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}>
                    <FiZap size={14} />
                    <span className="font-semibold">OCR confidence: {(extracted.overall_confidence * 100).toFixed(0)}%</span>
                    <span className="opacity-70">· Please review and map all fields before continuing</span>
                  </div>
                )}

                {(extracted.packing_charges || extracted.tcs_amount || extracted.round_off || extracted.bill_discount_value) && (
                  <div className="rounded-xl border border-violet-200 bg-violet-50/70 p-3 text-xs text-violet-800">
                    <p className="mb-1 flex items-center gap-1.5 font-semibold">
                      <FiZap size={12} /> Auto-detected extras
                    </p>
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      {extracted.packing_charges ? (
                        <span className="rounded-md bg-white px-2 py-0.5 font-medium">
                          Packing: {formatCurrency(extracted.packing_charges)}
                          {extracted.packing_apply_type ? ` · ${extracted.packing_apply_type.replace('_', ' ')}` : ''}
                        </span>
                      ) : null}
                      {extracted.tcs_percent ? (
                        <span className="rounded-md bg-white px-2 py-0.5 font-medium">TCS {extracted.tcs_percent}%</span>
                      ) : null}
                      {extracted.bill_discount_value ? (
                        <span className="rounded-md bg-white px-2 py-0.5 font-medium">
                          Bill discount {extracted.bill_discount_value}
                          {extracted.bill_discount_type === 'percent' ? '%' : ''}
                        </span>
                      ) : null}
                      {typeof extracted.round_off === 'number' && extracted.round_off !== 0 ? (
                        <span className="rounded-md bg-white px-2 py-0.5 font-medium">
                          Round off {extracted.round_off > 0 ? '+' : ''}{extracted.round_off}
                        </span>
                      ) : null}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Invoice #</label>
                    <input type="text" value={extracted.invoice_number}
                      onChange={(e) => setExtracted({ ...extracted, invoice_number: e.target.value })}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Invoice Date</label>
                    <input type="date" value={extracted.invoice_date}
                      onChange={(e) => setExtracted({ ...extracted, invoice_date: e.target.value })}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Due Date</label>
                    <input type="date" value={extracted.due_date ?? ''}
                      onChange={(e) => setExtracted({ ...extracted, due_date: e.target.value || undefined })}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10" />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                      <FiHome size={14} className="text-indigo-500" /> Supplier
                    </h3>
                    <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                      <button type="button" onClick={() => setSupplierMode('existing')}
                        className={`rounded-md px-2.5 py-1 font-semibold transition ${supplierMode === 'existing' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
                        Match existing
                      </button>
                      <button type="button" onClick={() => setSupplierMode('new')}
                        className={`rounded-md px-2.5 py-1 font-semibold transition ${supplierMode === 'new' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
                        Create new
                      </button>
                    </div>
                  </div>

                  {loadingMappings && (
                    <div className="mb-2 flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs text-indigo-800">
                      <FiRefreshCw className="animate-spin" size={12} /> Loading suppliers &amp; products…
                    </div>
                  )}

                  {supplierMode === 'existing' ? (
                    <div className="space-y-3">
                      <div className="relative">
                        <select value={matchedSupplierId ?? ''}
                          onChange={(e) => {
                            const id = e.target.value ? Number(e.target.value) : null;
                            setMatchedSupplierId(id);
                            if (id && extracted.supplier.name) rememberSupplierAlias(extracted.supplier.name, extracted.supplier.gstin, id);
                          }}
                          className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                          <option value="">Select supplier…</option>
                          {suppliers.map((s) => (
                            <option key={s.id} value={s.id}>{s.name}{s.gstin ? ` · ${s.gstin}` : ''}</option>
                          ))}
                        </select>
                        <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                      </div>
                      {matchedSupplierId && (
                        <p className="flex items-center gap-1 text-[11px] text-emerald-600">
                          <FiCheckCircle size={11} /> Alias saved in cookie for future scans.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-2">
                      <div>
                        <span className="block font-semibold uppercase tracking-wide text-slate-400">Name</span>
                        <input type="text" value={extracted.supplier.name}
                          onChange={(e) => setExtracted({ ...extracted, supplier: { ...extracted.supplier, name: e.target.value } })}
                          className="mt-0.5 h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10" />
                      </div>
                      <div>
                        <span className="block font-semibold uppercase tracking-wide text-slate-400">GSTIN</span>
                        <input type="text" value={extracted.supplier.gstin ?? ''}
                          onChange={(e) => setExtracted({ ...extracted, supplier: { ...extracted.supplier, gstin: e.target.value.toUpperCase() || undefined } })}
                          className="mt-0.5 h-8 w-full rounded-md border border-slate-200 bg-white px-2 font-mono text-xs outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10" />
                      </div>
                      <div>
                        <span className="block font-semibold uppercase tracking-wide text-slate-400">Email</span>
                        <input type="email" value={extracted.supplier.email ?? ''}
                          onChange={(e) => setExtracted({ ...extracted, supplier: { ...extracted.supplier, email: e.target.value || undefined } })}
                          className="mt-0.5 h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10" />
                      </div>
                      <div>
                        <span className="block font-semibold uppercase tracking-wide text-slate-400">Phone</span>
                        <input type="tel" value={extracted.supplier.phone ?? ''}
                          onChange={(e) => setExtracted({ ...extracted, supplier: { ...extracted.supplier, phone: e.target.value || undefined } })}
                          className="mt-0.5 h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10" />
                      </div>
                      <div className="sm:col-span-2 flex items-center gap-2 text-emerald-700">
                        <FiUserPlus size={13} />
                        A new supplier will be created automatically when you save.
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white">
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                      <FiTag size={14} className="text-indigo-500" /> Line items ({items.filter((i) => i.action !== 'skip').length} / {items.length})
                    </h3>
                    <button type="button" onClick={addBlankItem}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      <FiPlus size={12} /> Add row
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[1080px] text-sm">
                      <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-3 py-2 text-left">Description</th>
                          <th className="px-2 py-2 text-right">Qty</th>
                          <th className="px-2 py-2 text-right">Rate</th>
                          <th className="px-2 py-2 text-right">Disc</th>
                          <th className="px-2 py-2 text-center">GST %</th>
                          <th className="px-2 py-2 text-left">Action</th>
                          <th className="px-2 py-2 text-left">Match / new</th>
                          <th className="px-2 py-2 text-right">Line total</th>
                          <th className="w-10" />
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((it) => {
                          const base = it.quantity * it.unit_price;
                          const disc = effectiveItemDiscount(it);
                          const taxable = base - disc;
                          const lineTotal = taxable * (1 + effectiveItemGst(it) / 100);
                          return (
                            <tr key={it.id} className="border-t border-slate-100">
                              <td className="px-3 py-2">
                                <input type="text" value={it.description}
                                  onChange={(e) => updateItemField(it.id, { description: e.target.value })}
                                  className="w-full rounded-md border border-transparent bg-transparent px-1 py-1 text-sm outline-none transition hover:border-slate-200 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10"
                                  placeholder="Item description" />
                                {it.hsn_sac && <span className="block px-1 text-[10px] text-slate-400">HSN {it.hsn_sac}</span>}
                              </td>
                              <td className="px-2 py-2">
                                <input type="number" min="0.001" step="0.001" value={it.quantity}
                                  onChange={(e) => updateItemField(it.id, { quantity: Math.max(0, parseFloat(e.target.value) || 0) })}
                                  className="w-16 rounded-md border border-transparent bg-transparent px-1 py-1 text-right text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10" />
                              </td>
                              <td className="px-2 py-2">
                                <input type="number" min="0" step="0.01" value={it.unit_price}
                                  onChange={(e) => updateItemField(it.id, { unit_price: Math.max(0, parseFloat(e.target.value) || 0) })}
                                  className="w-20 rounded-md border border-transparent bg-transparent px-1 py-1 text-right text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10" />
                              </td>
                              <td className="px-2 py-2">
                                <div className="flex items-center justify-end gap-1">
                                  <select value={it.discount_type}
                                    onChange={(e) => updateItemField(it.id, { discount_type: e.target.value as 'percent' | 'amount' })}
                                    className="bg-transparent text-[10px] outline-none">
                                    <option value="percent">%</option>
                                    <option value="amount">₹</option>
                                  </select>
                                  {it.discount_type === 'percent' ? (
                                    <input type="number" min="0" max="100" step="0.01" value={it.discount_percent}
                                      onChange={(e) => updateItemField(it.id, { discount_percent: Math.max(0, Math.min(100, parseFloat(e.target.value) || 0)) })}
                                      className="w-12 rounded-md border border-transparent bg-transparent px-1 py-1 text-right text-xs tabular-nums outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10" />
                                  ) : (
                                    <input type="number" min="0" step="0.01" value={it.discount_amount}
                                      onChange={(e) => updateItemField(it.id, { discount_amount: Math.max(0, parseFloat(e.target.value) || 0) })}
                                      className="w-16 rounded-md border border-transparent bg-transparent px-1 py-1 text-right text-xs tabular-nums outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10" />
                                  )}
                                </div>
                              </td>
                              <td className="px-2 py-2 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  <select value={GST_SLABS.includes(it.tax_rate as typeof GST_SLABS[number]) ? it.tax_rate : -1}
                                    onChange={(e) => {
                                      const v = Number(e.target.value);
                                      updateItemField(it.id, { tax_rate: v === -1 ? it.tax_rate : v });
                                    }}
                                    className="bg-transparent text-xs outline-none">
                                    {GST_SLABS.map((s) => <option key={s} value={s}>{s}%</option>)}
                                    <option value={-1}>Custom</option>
                                  </select>
                                  {!GST_SLABS.includes(it.tax_rate as typeof GST_SLABS[number]) && (
                                    <input type="number" min="0" max="100" step="0.01" value={it.tax_rate}
                                      onChange={(e) => updateItemField(it.id, { tax_rate: Math.max(0, Math.min(100, parseFloat(e.target.value) || 0)) })}
                                      className="w-14 rounded-md border border-slate-200 bg-white px-1 py-1 text-right text-xs tabular-nums outline-none" />
                                  )}
                                </div>
                              </td>
                              <td className="px-2 py-2">
                                <select value={it.action}
                                  onChange={(e) => {
                                    const val = e.target.value as LineItemDraft['action'];
                                    updateItemField(it.id, {
                                      action: val,
                                      matched_product_id: val === 'existing' ? it.matched_product_id : null,
                                      matched_product_name: val === 'existing' ? it.matched_product_name : null,
                                    });
                                  }}
                                  className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10">
                                  <option value="existing">Match</option>
                                  <option value="new">New</option>
                                  <option value="skip">Skip</option>
                                </select>
                              </td>
                              <td className="px-2 py-2">
                                {it.action === 'existing' ? (
                                  <div className="relative">
                                    <select value={it.matched_product_id ?? ''}
                                      onChange={(e) => {
                                        const id = e.target.value ? Number(e.target.value) : null;
                                        const p = products.find((x) => x.id === id);
                                        updateItemField(it.id, {
                                          matched_product_id: id,
                                          matched_product_name: p?.name ?? null,
                                        });
                                      }}
                                      className="h-9 w-full appearance-none rounded-lg border border-slate-200 bg-white px-2 pr-7 text-xs font-medium outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10">
                                      <option value="">Select product…</option>
                                      {products.map((p) => (
                                        <option key={p.id} value={p.id}>{p.name}{p.sku ? ` · ${p.sku}` : ''}</option>
                                      ))}
                                    </select>
                                    <FiChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" size={12} />
                                  </div>
                                ) : it.action === 'new' ? (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
                                    <FiUserPlus size={11} /> Free-text
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-500">Skipped</span>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-2 py-2 text-right text-sm font-semibold tabular-nums text-slate-800">
                                {formatCurrency(lineTotal)}
                              </td>
                              <td className="px-2 py-2">
                                <button type="button" onClick={() => removeItem(it.id)}
                                  className="grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                  aria-label="Remove item">
                                  <FiTrash2 size={14} />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {items.length === 0 && (
                          <tr><td colSpan={9} className="px-3 py-8 text-center text-xs text-slate-400">
                            No line items. Click "Add row" or go back to re-scan.
                          </td></tr>
                        )}
                      </tbody>
                      <tfoot className="bg-slate-50">
                        <tr>
                          <td colSpan={7} className="px-3 py-2 text-right text-xs font-medium text-slate-500">Subtotal</td>
                          <td className="px-3 py-2 text-right text-sm font-semibold tabular-nums text-slate-800">{formatCurrency(itemSubtotal)}</td>
                          <td />
                        </tr>
                        {itemDiscountTotal > 0 && (
                          <tr>
                            <td colSpan={7} className="px-3 py-2 text-right text-xs font-medium text-slate-500">Item discount</td>
                            <td className="px-3 py-2 text-right text-sm font-semibold tabular-nums text-rose-600">-{formatCurrency(itemDiscountTotal)}</td>
                            <td />
                          </tr>
                        )}
                        <tr>
                          <td colSpan={7} className="px-3 py-2 text-right text-xs font-medium text-slate-500">Tax</td>
                          <td className="px-3 py-2 text-right text-sm font-semibold tabular-nums text-slate-800">{formatCurrency(itemTaxTotal)}</td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {step === 'charges' && (
              <div className="space-y-5">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <FiDollarSign size={14} className="text-indigo-500" /> Discounts &amp; charges
                  </h3>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          <FiPercent size={11} className="mr-1 inline" /> Bill discount
                        </label>
                        <select value={generalDiscountType}
                          onChange={(e) => setGeneralDiscountType(e.target.value as 'percent' | 'amount')}
                          className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-semibold">
                          <option value="percent">%</option>
                          <option value="amount">₹</option>
                        </select>
                      </div>
                      <input
                        type="number" min="0" step="0.01"
                        value={generalDiscountType === 'percent' ? generalDiscountPercent : generalDiscountAmountInput}
                        onChange={(e) => {
                          const v = Math.max(0, parseFloat(e.target.value) || 0);
                          if (generalDiscountType === 'percent') setGeneralDiscountPercent(Math.min(100, v));
                          else setGeneralDiscountAmountInput(v);
                        }}
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm tabular-nums outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10"
                      />
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">Apply</span>
                        <select value={generalDiscountApplyType}
                          onChange={(e) => setGeneralDiscountApplyType(e.target.value as 'before_tax' | 'after_tax')}
                          className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-semibold">
                          <option value="before_tax">Before tax</option>
                          <option value="after_tax">After tax</option>
                        </select>
                      </div>
                      <p className="text-right text-xs font-semibold text-rose-600">-{formatCurrency(generalDiscountAmount)}</p>
                    </div>

                    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                      <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <FiPackage size={11} className="mr-1 inline" /> Packing charges
                      </label>
                      <input type="number" min="0" step="0.01" value={packingCharges}
                        onChange={(e) => setPackingCharges(Math.max(0, parseFloat(e.target.value) || 0))}
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm tabular-nums outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10"
                      />
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">Apply</span>
                        <select value={packingApplyType}
                          onChange={(e) => setPackingApplyType(e.target.value as 'before_tax' | 'after_tax')}
                          className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-semibold">
                          <option value="before_tax">Before tax</option>
                          <option value="after_tax">After tax</option>
                        </select>
                      </div>
                      <p className="text-right text-xs text-slate-500">Tax {formatCurrency(packingTax)}</p>
                    </div>

                    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                      <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">TCS %</label>
                      <input type="number" min="0" max="100" step="0.01" value={tcsPercent}
                        onChange={(e) => setTcsPercent(Math.max(0, Math.min(100, parseFloat(e.target.value) || 0)))}
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm tabular-nums outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10"
                      />
                      <p className="text-right text-xs text-slate-500">= {formatCurrency(tcsAmount)}</p>
                    </div>

                    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                      <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Round-off</label>
                      <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                        <button type="button" role="switch" aria-checked={autoRoundOff}
                          onClick={() => setAutoRoundOff((v) => !v)}
                          className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${autoRoundOff ? 'bg-indigo-600' : 'bg-slate-300'}`}>
                          <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${autoRoundOff ? 'translate-x-5' : 'translate-x-0'}`} />
                        </button>
                        <span className="text-xs text-slate-700">Auto round to nearest ₹1</span>
                        <span className={`ml-auto text-xs font-bold tabular-nums ${roundOffDelta < 0 ? 'text-rose-600' : roundOffDelta > 0 ? 'text-emerald-600' : 'text-slate-700'}`}>
                          {roundOffDelta >= 0 ? '+' : ''}{formatCurrency(roundOffDelta)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-4">
                  <div className="rounded-lg bg-white p-3 shadow-sm">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Taxable</p>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-slate-900">{formatCurrency(taxableBeforeBillDiscount)}</p>
                  </div>
                  <div className="rounded-lg bg-white p-3 shadow-sm">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Item tax</p>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-slate-900">{formatCurrency(itemTaxTotal)}</p>
                  </div>
                  <div className="rounded-lg bg-white p-3 shadow-sm">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Packing GST</p>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-slate-900">{formatCurrency(packingTax)}</p>
                  </div>
                  <div className="rounded-lg bg-white p-3 shadow-sm">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-600">Grand total</p>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-indigo-600">{formatCurrency(draftGrandTotal)}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-white p-3 shadow-sm">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Grand total</p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">{formatCurrency(draftGrandTotal)}</p>
                  </div>
                  <div className="rounded-lg bg-white p-3 shadow-sm">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-600">Paid so far</p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums text-emerald-600">{formatCurrency(totalPaid)}</p>
                  </div>
                  <div className="rounded-lg bg-white p-3 shadow-sm">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-rose-600">Balance</p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums text-rose-600">{formatCurrency(remaining)}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => addPayment({ amount: remaining })} disabled={remaining <= 0}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50">
                    <FiCheck size={13} /> Pay full amount
                  </button>
                  <button type="button" onClick={() => addPayment()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50">
                    <FiPlus size={13} /> Add partial payment
                  </button>
                  <span className="text-xs text-slate-400">You can also skip and record payments later.</span>
                </div>

                {payments.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
                    <FiDollarSign className="mx-auto text-slate-400" size={24} />
                    <p className="mt-2 text-sm font-medium text-slate-700">No payments added</p>
                    <p className="mt-1 text-xs text-slate-500">Add a payment now, or leave it and record it later.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {payments.map((p, idx) => (
                      <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Payment #{idx + 1}</span>
                          <button type="button" onClick={() => removePayment(p.id)}
                            className="grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            aria-label="Remove payment">
                            <FiTrash2 size={14} />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          <input type="number" min="0" step="0.01" value={p.amount}
                            onChange={(e) => updatePayment(p.id, { amount: Math.max(0, parseFloat(e.target.value) || 0) })}
                            placeholder="Amount"
                            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm tabular-nums outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10" />
                          <div className="relative">
                            <select value={p.payment_method}
                              onChange={(e) => updatePayment(p.id, { payment_method: e.target.value })}
                              className="h-9 w-full appearance-none rounded-lg border border-slate-200 bg-white px-3 pr-8 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10">
                              {PAYMENT_METHOD_OPTIONS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                            </select>
                            <FiChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" size={12} />
                          </div>
                          <div className="relative">
                            <select value={p.payment_direction}
                              onChange={(e) => updatePayment(p.id, { payment_direction: e.target.value as 'inward' | 'outward' })}
                              className="h-9 w-full appearance-none rounded-lg border border-slate-200 bg-white px-3 pr-8 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10">
                              <option value="outward">Outward · paid to supplier</option>
                              <option value="inward">Inward · refund / receipt</option>
                            </select>
                            <FiChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" size={12} />
                          </div>
                          <input type="text" value={p.reference_no}
                            onChange={(e) => updatePayment(p.id, { reference_no: e.target.value })}
                            placeholder="Reference no."
                            className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10" />
                          <input type="date" value={p.transaction_date}
                            onChange={(e) => updatePayment(p.id, { transaction_date: e.target.value })}
                            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10" />
                          <input type="text" value={p.remarks}
                            onChange={(e) => updatePayment(p.id, { remarks: e.target.value })}
                            placeholder="Remarks"
                            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {step === 'overview' && extracted && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Company *</label>
                    <div className="relative">
                      <select value={companyId} onChange={(e) => setCompanyId(e.target.value)}
                        className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                        <option value="">Select company…</option>
                        {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                      <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Branch</label>
                    <div className="relative">
                      <select value={branchId} onChange={(e) => setBranchId(e.target.value)} disabled={!companyId}
                        className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400">
                        <option value="">No branch</option>
                        {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                      </select>
                      <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Status</label>
                    <div className="relative">
                      <select value={purchaseStatus} onChange={(e) => setPurchaseStatus(e.target.value)}
                        className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                        {STATUS_OPTIONS.filter((o) => o.value !== 'all').map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                      <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                    </div>
                  </div>
                </div>

                <input type="text" value={warehouse} onChange={(e) => setWarehouse(e.target.value)}
                  placeholder="Warehouse (optional · defaults to 'Main Warehouse')"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10" />

                <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <FiPackage size={12} /> Purchase
                    </h4>
                    <dl className="space-y-1.5 text-sm">
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Invoice #</dt>
                        <dd className="truncate font-semibold text-slate-800">{extracted.invoice_number || '—'}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Date</dt>
                        <dd className="font-medium text-slate-800">{formatDate(extracted.invoice_date)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Items</dt>
                        <dd className="font-medium text-slate-800">{items.filter((i) => i.action !== 'skip').length}</dd>
                      </div>
                    </dl>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <FiHome size={12} /> Supplier
                    </h4>
                    <dl className="space-y-1.5 text-sm">
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Name</dt>
                        <dd className="truncate font-semibold text-slate-800">
                          {supplierMode === 'existing'
                            ? suppliers.find((s) => s.id === matchedSupplierId)?.name || '—'
                            : extracted.supplier.name || '—'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Mode</dt>
                        <dd className="font-medium text-slate-800">{supplierMode === 'existing' ? 'Matched' : 'New'}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">GSTIN</dt>
                        <dd className="truncate font-mono text-xs text-slate-700">{extracted.supplier.gstin || '—'}</dd>
                      </div>
                    </dl>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <FiDollarSign size={12} /> Money
                    </h4>
                    <dl className="space-y-1.5 text-sm">
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Subtotal</dt>
                        <dd className="font-medium tabular-nums text-slate-800">{formatCurrency(itemSubtotal)}</dd>
                      </div>
                      {itemDiscountTotal > 0 && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Item discount</dt>
                          <dd className="font-medium tabular-nums text-rose-600">-{formatCurrency(itemDiscountTotal)}</dd>
                        </div>
                      )}
                      {generalDiscountAmount > 0 && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Bill discount</dt>
                          <dd className="font-medium tabular-nums text-rose-600">-{formatCurrency(generalDiscountAmount)}</dd>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Item tax</dt>
                        <dd className="font-medium tabular-nums text-slate-800">{formatCurrency(itemTaxTotal)}</dd>
                      </div>
                      {(packingCharges > 0 || packingTax > 0) && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Packing</dt>
                          <dd className="font-medium tabular-nums text-slate-800">{formatCurrency(packingCharges)} + GST {formatCurrency(packingTax)}</dd>
                        </div>
                      )}
                      {tcsAmount > 0 && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">TCS</dt>
                          <dd className="font-medium tabular-nums text-slate-800">{formatCurrency(tcsAmount)}</dd>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Round off</dt>
                        <dd className={`font-medium tabular-nums ${roundOffDelta < 0 ? 'text-rose-600' : roundOffDelta > 0 ? 'text-emerald-600' : 'text-slate-800'}`}>
                          {roundOffDelta >= 0 ? '+' : ''}{formatCurrency(roundOffDelta)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2 border-t border-slate-100 pt-1.5">
                        <dt className="font-semibold text-slate-700">Grand</dt>
                        <dd className="font-bold tabular-nums text-slate-900">{formatCurrency(draftGrandTotal)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-emerald-600">Paid</dt>
                        <dd className="font-semibold tabular-nums text-emerald-600">{formatCurrency(totalPaid)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-rose-600">Balance</dt>
                        <dd className="font-semibold tabular-nums text-rose-600">{formatCurrency(remaining)}</dd>
                      </div>
                    </dl>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white">
                  <div className="border-b border-slate-100 px-4 py-2.5">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Items to save</h4>
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-3 py-2 text-left">Item</th>
                          <th className="px-3 py-2 text-right">Qty</th>
                          <th className="px-3 py-2 text-right">Rate</th>
                          <th className="px-3 py-2 text-right">Disc</th>
                          <th className="px-3 py-2 text-right">GST</th>
                          <th className="px-3 py-2 text-right">Total</th>
                          <th className="px-3 py-2 text-left">Maps to</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.filter((i) => i.action !== 'skip').map((it) => {
                          const base = it.quantity * it.unit_price;
                          const disc = effectiveItemDiscount(it);
                          const taxable = base - disc;
                          const lineTotal = taxable * (1 + effectiveItemGst(it) / 100);
                          return (
                            <tr key={it.id} className="border-t border-slate-100">
                              <td className="px-3 py-2 text-slate-700">{it.description}</td>
                              <td className="px-3 py-2 text-right tabular-nums text-slate-700">{it.quantity}</td>
                              <td className="px-3 py-2 text-right tabular-nums text-slate-700">{formatCurrency(it.unit_price)}</td>
                              <td className="px-3 py-2 text-right tabular-nums text-rose-600">
                                {disc > 0 ? `-${formatCurrency(disc)}` : '—'}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums text-slate-700">{effectiveItemGst(it)}%</td>
                              <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
                                {formatCurrency(lineTotal)}
                              </td>
                              <td className="px-3 py-2 text-xs">
                                {it.action === 'existing' ? `Product #${it.matched_product_id}` : 'Free-text item'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {!canSubmit && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                    <div className="flex items-start gap-2">
                      <FiAlertCircle className="mt-0.5 shrink-0" size={13} />
                      <div>
                        <p className="font-semibold">Cannot save yet</p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4">
                          {!companyId && <li>Select a company</li>}
                          {!extracted.invoice_number.trim() && <li>Invoice number is required</li>}
                          {supplierMode === 'existing' && !matchedSupplierId && <li>Select a supplier</li>}
                          {supplierMode === 'new' && !extracted.supplier.name.trim() && <li>Supplier name is required</li>}
                          {items.filter((i) => i.action !== 'skip').length === 0 && <li>Add at least one item</li>}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}

                {submitError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
                    <div className="flex items-start gap-2">
                      <FiAlertCircle className="mt-0.5 shrink-0" size={14} />
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="font-semibold text-rose-900">Save failed</p>
                        <p className="break-words">{submitError}</p>

                        {createResult && (
                          <p className={`rounded px-2 py-1 text-[11px] font-semibold ${
                            createResult.verified ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                          }`}>
                            {createResult.verified
                              ? '✓ Purchase verified via fallback lookup — it WAS created on the server.'
                              : '✗ Purchase not found on the server — it was NOT created.'}
                          </p>
                        )}

                        {!IS_PROD && submitDiagnostics && (
                          <details className="mt-2 rounded-lg bg-white/70 p-2">
                            <summary className="cursor-pointer font-semibold text-rose-900">
                              Show diagnostics (dev only)
                            </summary>
                            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-950 p-2 font-mono text-[10px] text-rose-100">
{JSON.stringify(submitDiagnostics, null, 2)}
                            </pre>
                          </details>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 sm:px-6">
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={handleBack} disabled={stepIndex === 0 || submitting} className="h-9 rounded-xl text-xs">
                <FiArrowLeft className="mr-1.5" size={13} /> Back
              </Button>
              <Button variant="ghost" onClick={onClose} disabled={submitting}
                className="h-9 rounded-xl text-xs text-slate-500 hover:text-slate-800">
                Cancel
              </Button>
            </div>

            <div className="flex items-center gap-2">
              {step !== 'overview' && step !== 'upload' && (
                <Button onClick={handleNext} disabled={submitting}
                  className="h-9 rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800">
                  Next <FiArrowRight className="ml-1.5" size={13} />
                </Button>
              )}
              {step === 'overview' && (
                <Button onClick={handleSubmit} disabled={!canSubmit || submitting}
                  className="h-9 rounded-xl bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700">
                  {submitting ? (
                    <><FiRefreshCw className="mr-1.5 animate-spin" size={13} /> Saving…</>
                  ) : (
                    <><FiSave className="mr-1.5" size={13} /> Save purchase</>
                  )}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
PurchaseOCRModal.displayName = 'PurchaseOCRModal';

/* ==================================================================
 * Purchase Detail Panel (Offcanvas body) — FULL details
 * ================================================================== */

interface PurchaseDetailPanelProps {
  purchase: PurchaseInvoice;
  onEdit: () => void;
  onPrint: () => void;
  onRecordPayment: () => void;
  onDelete: () => void;
}

const PurchaseDetailPanel = memo(({
  purchase, onEdit, onPrint, onRecordPayment, onDelete,
}: PurchaseDetailPanelProps) => {
  const supplier = purchase.supplier;
  const items = purchase.items ?? [];
  const payments = purchase.payments ?? [];

  const grandTotal = safeNum(purchase.grand_total);
  const paid = safeNum(purchase.paid_amount);
  const due = Math.max(0, grandTotal - paid);
  const subtotal = safeNum(purchase.subtotal);
  const tax = safeNum(purchase.tax_amount);
  const billDiscount = safeNum(purchase.order_discount);
  const packing = safeNum(purchase.packing_charges);
  const shipping = safeNum(purchase.shipping_charges);
  const other = safeNum(purchase.other_charges);
  const roundOff = safeNum(purchase.round_off);

  const supplierGstin = supplier?.gstin || supplier?.gst_number || null;
  const supplierAddress = [supplier?.billing_street, supplier?.billing_city, supplier?.billing_state]
    .filter(Boolean).join(', ') || supplier?.address || null;

  const statusColor: Record<string, string> = {
    Draft: 'border-slate-200 bg-slate-50 text-slate-700',
    Ordered: 'border-indigo-200/70 bg-indigo-50 text-indigo-700',
    Received: 'border-cyan-200/70 bg-cyan-50 text-cyan-700',
    Completed: 'border-emerald-200/70 bg-emerald-50 text-emerald-700',
    Cancelled: 'border-rose-200/70 bg-rose-50 text-rose-700',
  };
  const paymentColor: Record<string, string> = {
    Paid: 'border-emerald-200/70 bg-emerald-50 text-emerald-700',
    Partial: 'border-sky-200/70 bg-sky-50 text-sky-700',
    Unpaid: 'border-rose-200/70 bg-rose-50 text-rose-700',
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-bold tracking-tight text-slate-900">
            {purchase.purchase_number}
          </h3>
          <p className="mt-0.5 truncate text-sm text-slate-500">
            {supplier?.name || 'Unknown supplier'}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-400">Internal ID #{purchase.id}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline" className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusColor[purchase.status] || 'border-slate-200 bg-slate-50 text-slate-600'}`}>
            {purchase.status || '—'}
          </Badge>
          <Badge variant="outline" className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${paymentColor[purchase.payment_status] || 'border-slate-200 bg-slate-50 text-slate-600'}`}>
            {purchase.payment_status || '—'}
          </Badge>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Total</p>
          <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">{formatCurrency(grandTotal)}</p>
        </div>
        <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700/80">Paid</p>
          <p className="mt-0.5 text-sm font-bold tabular-nums text-emerald-700">{formatCurrency(paid)}</p>
        </div>
        <div className={`rounded-xl border p-2.5 ${due > 0 ? 'border-rose-200/70 bg-rose-50/60' : 'border-emerald-200/70 bg-emerald-50/60'}`}>
          <p className={`text-[10px] font-semibold uppercase tracking-wide ${due > 0 ? 'text-rose-700/80' : 'text-emerald-700/80'}`}>Due</p>
          <p className={`mt-0.5 text-sm font-bold tabular-nums ${due > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
            {formatCurrency(due)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <InfoRow icon={FiHash} label="Bill #" value={purchase.bill_number || '—'} mono />
        <InfoRow icon={FiHash} label="Reference" value={purchase.reference_number || '—'} mono />
        <InfoRow icon={FiCalendar} label="Purchase date" value={formatDate(purchase.purchase_date)} />
        <InfoRow icon={FiCalendar} label="Due date" value={purchase.due_date ? formatDate(purchase.due_date) : '—'} />
        <InfoRow icon={FiHome} label="Company" value={purchase.company?.name || '—'} />
        <InfoRow icon={FiPackage} label="Warehouse" value={purchase.warehouse || '—'} />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <FiUserPlus size={12} /> Supplier
        </h4>
        <div className="space-y-1.5">
          <p className="text-sm font-semibold text-slate-800">{supplier?.name || '—'}</p>
          {supplier?.email && (
            <p className="flex items-center gap-1.5 text-xs text-slate-600">
              <FiMail size={11} className="text-slate-400" /> {supplier.email}
            </p>
          )}
          {supplier?.phone && (
            <p className="flex items-center gap-1.5 text-xs text-slate-600">
              <FiPhone size={11} className="text-slate-400" /> {supplier.phone}
            </p>
          )}
          {supplierGstin && (
            <p className="flex items-center gap-1.5 font-mono text-xs text-slate-600">
              <FiHash size={11} className="text-slate-400" /> {supplierGstin}
            </p>
          )}
          {supplierAddress && (
            <p className="flex items-start gap-1.5 text-xs text-slate-600">
              <FiMapPin size={11} className="mt-0.5 shrink-0 text-slate-400" />
              <span>{supplierAddress}</span>
            </p>
          )}
        </div>
      </div>

      {items.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-3 py-2">
            <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <FiTag size={12} /> Items ({items.length})
            </h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-1.5 text-left">Product</th>
                  <th className="px-2 py-1.5 text-right">Qty</th>
                  <th className="px-2 py-1.5 text-right">Rate</th>
                  <th className="px-2 py-1.5 text-right">Tax</th>
                  <th className="px-2 py-1.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, idx) => {
                  const qty = safeNum(it.quantity);
                  const rate = safeNum(it.purchase_price);
                  const lineTotal = safeNum(it.total) || qty * rate;
                  const lineTax = safeNum(it.cgst_amount) + safeNum(it.sgst_amount) + safeNum(it.igst_amount);
                  return (
                    <tr key={it.id ?? idx} className="border-t border-slate-100">
                      <td className="px-3 py-1.5">
                        <p className="font-medium text-slate-800">{it.product_name || 'Item'}</p>
                        {it.hsn_sac_code && <p className="text-[10px] text-slate-400">HSN {it.hsn_sac_code}</p>}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-700">
                        {qty} {it.unit ? <span className="text-slate-400">{it.unit}</span> : null}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-700">{formatCurrency(rate)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">
                        {lineTax > 0 ? formatCurrency(lineTax) : '—'}
                        {it.gst_slab ? <span className="ml-1 text-[10px] text-slate-400">({it.gst_slab}%)</span> : null}
                      </td>
                      <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-slate-900">
                        {formatCurrency(lineTotal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <FiDollarSign size={12} /> Breakdown
        </h4>
        <dl className="space-y-1 text-xs">
          <BreakdownRow label="Subtotal" value={formatCurrency(subtotal)} />
          {billDiscount > 0 && <BreakdownRow label="Bill discount" value={`-${formatCurrency(billDiscount)}`} accent="rose" />}
          <BreakdownRow label="Tax" value={formatCurrency(tax)} />
          {packing > 0 && <BreakdownRow label="Packing" value={formatCurrency(packing)} />}
          {shipping > 0 && <BreakdownRow label="Shipping" value={formatCurrency(shipping)} />}
          {other > 0 && <BreakdownRow label="Other charges" value={formatCurrency(other)} />}
          {roundOff !== 0 && (
            <BreakdownRow label="Round off" value={`${roundOff >= 0 ? '+' : ''}${formatCurrency(roundOff)}`} accent={roundOff < 0 ? 'rose' : 'emerald'} />
          )}
          <div className="mt-1 flex items-center justify-between border-t border-slate-100 pt-1.5">
            <dt className="font-semibold text-slate-700">Grand total</dt>
            <dd className="font-bold tabular-nums text-slate-900">{formatCurrency(grandTotal)}</dd>
          </div>
        </dl>
      </div>

      {payments.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-3 py-2">
            <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <FiCreditCard size={12} /> Payments ({payments.length})
            </h4>
          </div>
          <div className="divide-y divide-slate-100">
            {payments.map((p, idx) => (
              <div key={p.id ?? idx} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-700">
                    {p.reference_no || `Payment #${idx + 1}`}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {formatDate(p.transaction_date)} · {p.payment_method || 'method'} · {p.payment_direction === 'inward' ? 'inward' : 'outward'}
                  </p>
                </div>
                <span className={`shrink-0 text-xs font-bold tabular-nums ${p.payment_direction === 'inward' ? 'text-sky-600' : 'text-emerald-700'}`}>
                  {p.payment_direction === 'inward' ? '-' : '+'}{formatCurrency(p.amount)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {(purchase.notes || purchase.internal_remarks) && (
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <FiInfo size={12} /> Notes
          </h4>
          {purchase.notes && <p className="whitespace-pre-wrap text-xs text-slate-700">{purchase.notes}</p>}
          {purchase.internal_remarks && (
            <p className="mt-2 whitespace-pre-wrap text-xs italic text-slate-500">{purchase.internal_remarks}</p>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
          <span className="text-slate-400">Created</span>
          <p className="font-medium text-slate-700">{formatDateTime(purchase.created_at)}</p>
        </div>
        <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
          <span className="text-slate-400">Updated</span>
          <p className="font-medium text-slate-700">{formatDateTime(purchase.updated_at)}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 pt-1">
        <Link to={`/purchases/${purchase.id}`} className="col-span-2 flex h-9 items-center justify-center rounded-xl bg-indigo-600 text-xs font-semibold text-white transition hover:bg-indigo-700 shadow-sm">
          <FiEye className="mr-1.5" size={13} /> Open Full Purchase Page →
        </Link>
        <Button size="sm" className="h-9 rounded-xl bg-slate-900 text-xs hover:bg-slate-800" onClick={onEdit}>
          <FiEdit className="mr-1.5" size={13} /> Edit
        </Button>
        <Button size="sm" variant="outline" className="h-9 rounded-xl text-xs" onClick={onPrint}>
          <FiPrinter className="mr-1.5" size={13} /> Print (A4)
        </Button>
        <Button size="sm" variant="outline" className="h-9 rounded-xl text-xs" onClick={onRecordPayment} disabled={due <= 0}>
          <FiCreditCard className="mr-1.5" size={13} /> Record payment
        </Button>
        <Button size="sm" variant="outline" className="h-9 rounded-xl border-rose-200 text-xs text-rose-600 hover:bg-rose-50" onClick={onDelete}>
          <FiTrash2 className="mr-1.5" size={13} /> Delete
        </Button>
      </div>
    </div>
  );
});
PurchaseDetailPanel.displayName = 'PurchaseDetailPanel';

function InfoRow({ icon: Icon, label, value, mono }: { icon: React.ElementType; label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
      <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        <Icon size={10} /> {label}
      </p>
      <p className={`mt-0.5 truncate text-xs font-medium text-slate-800 ${mono ? 'font-mono' : ''}`}>{value}</p>
    </div>
  );
}

function BreakdownRow({ label, value, accent }: { label: string; value: string; accent?: 'rose' | 'emerald' }) {
  const accentClass = accent === 'rose' ? 'text-rose-600' : accent === 'emerald' ? 'text-emerald-600' : 'text-slate-800';
  return (
    <div className="flex items-center justify-between">
      <dt className="text-slate-500">{label}</dt>
      <dd className={`tabular-nums ${accentClass}`}>{value}</dd>
    </div>
  );
}

/* ==================================================================
 * Main PurchasePage
 * ================================================================== */

export function PurchasePage() {
  const navigate = useNavigate();
  const { showSuccess, showError } = useNotification();

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterPaymentStatus, setFilterPaymentStatus] = useState('all');
  const [filterCompanyId, setFilterCompanyId] = useState<number | undefined>(undefined);
  const [filterDateFrom, setFilterDateFrom] = useState(getMonthStart());
  const [filterDateTo, setFilterDateTo] = useState(getMonthEnd());
  const [datePreset, setDatePreset] = useState<DatePreset>('month');

  const [filtersExpanded, setFiltersExpanded] = useState<boolean>(() => {
    try {
      const stored = window.localStorage.getItem(FILTERS_EXPANDED_KEY);
      if (stored !== null) return stored === 'true';
    } catch { /* ignore */ }
    if (typeof window !== 'undefined') return window.innerWidth >= 1024;
    return true;
  });

  useEffect(() => {
    try { window.localStorage.setItem(FILTERS_EXPANDED_KEY, String(filtersExpanded)); } catch { /* ignore */ }
  }, [filtersExpanded]);

  const [isViewPanelOpen, setIsViewPanelOpen] = useState(false);
  const [viewingPurchase, setViewingPurchase] = useState<PurchaseInvoice | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [printInvoice, setPrintInvoice] = useState<PurchaseInvoice | null>(null);
  const printTriggered = useRef(false);

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [payingPurchase, setPayingPurchase] = useState<PurchaseInvoice | null>(null);
  const [payAmt, setPayAmt] = useState('');
  const [payMethod, setPayMethod] = useState('bank_transfer');
  const [payDirection, setPayDirection] = useState<'inward' | 'outward'>('outward');
  const [paySubmitting, setPaySubmitting] = useState(false);

  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isOCROpen, setIsOCROpen] = useState(false);
  const [companies, setCompanies] = useState<Company[]>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    apiClient.getCompanies()
      .then((res: unknown) => { if (active) setCompanies(unwrapList<Company>(res)); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const selectedFy = useFyStore((s) => s.selectedFy);
  const { data: purchases, loading, error, refresh } =
    useApiCache<PurchaseInvoice[]>(`purchase-invoices-${selectedFy}`, () => apiClient.getPurchaseInvoices({ per_page: 500, financial_year: selectedFy !== 'All Time' ? selectedFy : undefined }));

  const [sortBy, setSortBy] = useState<'purchase_number' | 'purchase_date' | 'grand_total' | 'id'>('purchase_date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [rowsPerPage, setRowsPerPage] = useState<number>(15);

  const handleSort = (field: 'purchase_number' | 'purchase_date' | 'grand_total' | 'id') => {
    if (sortBy === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('desc');
    }
  };

  const sortIcon = (field: string) => {
    if (sortBy !== field) return null;
    return <span className="ml-1 text-[10px] text-indigo-600 font-bold">{sortDir === 'asc' ? '▲' : '▼'}</span>;
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        document.querySelector<HTMLInputElement>('[data-purchase-search]')?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const filteredPurchases = useMemo(() => {
    if (!purchases) return [];
    let filtered = [...purchases];

    if (search) {
      const term = search.toLowerCase().trim();
      filtered = filtered.filter((p) =>
        String(p.purchase_number || '').toLowerCase().includes(term) ||
        String(p.bill_number || '').toLowerCase().includes(term) ||
        String(p.supplier?.name || '').toLowerCase().includes(term) ||
        String(p.status || '').toLowerCase().includes(term) ||
        String(p.payment_status || '').toLowerCase().includes(term)
      );
    }

    if (filterStatus !== 'all') {
      const needle = filterStatus.toLowerCase();
      filtered = filtered.filter((p) => String(p.status || '').toLowerCase() === needle);
    }

    if (filterPaymentStatus !== 'all') {
      const needle = filterPaymentStatus.toLowerCase();
      filtered = filtered.filter((p) => String(p.payment_status || '').toLowerCase() === needle);
    }

    if (filterCompanyId !== undefined) {
      const target = Number(filterCompanyId);
      filtered = filtered.filter((p) => Number(p.company_id) === target);
    }

    if (filterDateFrom) {
      filtered = filtered.filter((p) => {
        const d = normalizeDateInput(p.purchase_date);
        return d && d >= filterDateFrom;
      });
    }
    if (filterDateTo) {
      filtered = filtered.filter((p) => {
        const d = normalizeDateInput(p.purchase_date);
        return d && d <= filterDateTo;
      });
    }

    filtered.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'purchase_number') {
        cmp = String(a.purchase_number || '').localeCompare(String(b.purchase_number || ''));
      } else if (sortBy === 'grand_total') {
        cmp = safeNum(a.grand_total) - safeNum(b.grand_total);
      } else {
        const da = normalizeDateInput(a.purchase_date) || '';
        const db = normalizeDateInput(b.purchase_date) || '';
        cmp = da.localeCompare(db);
      }
      if (cmp === 0) cmp = (a.id ?? 0) - (b.id ?? 0);
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return filtered;
  }, [purchases, search, filterStatus, filterPaymentStatus, filterCompanyId, filterDateFrom, filterDateTo, sortBy, sortDir]);

  const summary = useMemo(() => {
    const rows = filteredPurchases;
    const totalAmount = rows.reduce((s, p) => s + safeNum(p.grand_total), 0);
    const paidAmount = rows.reduce((s, p) => s + safeNum(p.paid_amount), 0);
    const taxAmount = rows.reduce((s, p) => s + safeNum(p.tax_amount), 0);
    const overdueCount = rows.filter((p) => String(p.payment_status).toLowerCase() === 'overdue').length;
    const partialCount = rows.filter((p) => String(p.payment_status).toLowerCase() === 'partial').length;
    return {
      total: rows.length,
      totalAmount,
      paidAmount,
      outstanding: totalAmount - paidAmount,
      taxAmount,
      overdueCount,
      partialCount,
    };
  }, [filteredPurchases]);

  const [currentPage, setCurrentPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(filteredPurchases.length / rowsPerPage));
  const paginatedPurchases = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return filteredPurchases.slice(start, start + rowsPerPage);
  }, [filteredPurchases, currentPage, rowsPerPage]);

  useEffect(() => { setCurrentPage(1); }, [search, filterStatus, filterPaymentStatus, filterCompanyId, filterDateFrom, filterDateTo, rowsPerPage]);
  useEffect(() => { setSelectedIds([]); }, [search, filterStatus, filterPaymentStatus, filterCompanyId, filterDateFrom, filterDateTo, currentPage, rowsPerPage]);

  const handlePrint = useCallback((invoice: PurchaseInvoice) => {
    setPrintInvoice(invoice); printTriggered.current = false;
  }, []);

  useEffect(() => {
    if (printInvoice && !printTriggered.current) {
      const timer = setTimeout(() => {
        window.print();
        printTriggered.current = true;
        setPrintInvoice(null);
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [printInvoice]);

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Delete ${selectedIds.length} purchase(s)? This cannot be undone.`)) return;
    try {
      const results = await Promise.allSettled(selectedIds.map((id) => apiClient.deletePurchaseInvoice(id)));
      const failed = results.filter((r) => r.status === 'rejected').length;
      if (failed === 0) showSuccess('Bulk delete', `${selectedIds.length} purchase(s) deleted.`);
      else showError('Bulk delete', `${selectedIds.length - failed} deleted · ${failed} failed.`);
      startTransition(() => setSelectedIds([]));
      refresh();
    } catch (err: unknown) {
      showError('Bulk delete failed', getErrorMessage(err, 'Bulk delete failed.'));
    }
  };

  const handleBulkStatusChange = async (status: string) => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Change ${selectedIds.length} purchase(s) to "${status}"?`)) return;
    try {
      const results = await Promise.allSettled(
        selectedIds.map((id) => apiClient.updatePurchaseInvoice(id, { status } as Partial<PurchaseInvoice>))
      );
      const failed = results.filter((r) => r.status === 'rejected').length;
      if (failed === 0) showSuccess('Bulk update', `${selectedIds.length} purchase(s) updated.`);
      else showError('Bulk update', `${selectedIds.length - failed} updated · ${failed} failed.`);
      startTransition(() => setSelectedIds([]));
      refresh();
    } catch (err: unknown) {
      showError('Bulk update failed', getErrorMessage(err, 'Bulk update failed.'));
    }
  };

  const handleView = useCallback((purchase: PurchaseInvoice) => {
    setViewingPurchase(purchase); setIsViewPanelOpen(true);
  }, []);

  const handleDelete = useCallback(async (purchase: PurchaseInvoice) => {
    if (!window.confirm(`Delete purchase ${purchase.purchase_number}? This cannot be undone.`)) return;
    try {
      await apiClient.deletePurchaseInvoice(purchase.id);
      showSuccess('Purchase deleted', `Purchase ${purchase.purchase_number} removed.`);
      setIsViewPanelOpen(false);
      refresh();
    } catch (err: unknown) {
      showError('Delete failed', getErrorMessage(err, 'Delete failed.'));
    }
  }, [refresh, showSuccess, showError]);

  const handleDuplicate = useCallback((purchase: PurchaseInvoice) => {
    const params = new URLSearchParams();
    params.set('duplicate_from', String(purchase.id));
    if (purchase.supplier_id) params.set('supplier_id', String(purchase.supplier_id));
    if (purchase.company_id) params.set('company_id', String(purchase.company_id));
    if (purchase.branch_id) params.set('branch_id', String(purchase.branch_id));
    navigate(`/purchases/create?${params.toString()}`);
    showSuccess('Duplicating', `Prefilling new purchase from ${purchase.purchase_number}.`);
  }, [navigate, showSuccess]);

  const handleRecordPaymentTrigger = useCallback((purchase: PurchaseInvoice) => {
    setPayingPurchase(purchase); setPayAmt(''); setPayMethod('bank_transfer');
    setPayDirection('outward'); setShowPaymentModal(true);
  }, []);

  const handleRecordPaymentSubmit = async () => {
    if (!payingPurchase) return;
    const amount = round2(parseFloat(payAmt));
    if (!Number.isFinite(amount) || amount <= 0) { showError('Validation', 'Please enter a valid amount.'); return; }
    setPaySubmitting(true);
    try {
      const companyId = payingPurchase.company_id || companies[0]?.id || 1;
      const reference = `PAY-${payingPurchase.id}-${Date.now()}`;
      await apiClient.request('POST', '/payments', {
        company_id: companyId,
        branch_id: payingPurchase.branch_id || null,
        invoice_id: payingPurchase.id,
        reference_no: reference,
        ledger_reference: reference,
        amount,
        payment_method: toBackendPaymentMethod(payMethod),
        status: 'completed',
        payment_direction: payDirection,
        transaction_date: getLocalToday(),
        bank_name: '',
        account_number: '',
        remarks: '',
      });
      showSuccess('Payment recorded', `₹${amount.toFixed(2)} recorded.`);
      setShowPaymentModal(false); setPayingPurchase(null); refresh();
    } catch (err: unknown) { showError('Payment failed', getErrorMessage(err, 'Payment failed.')); }
    finally { setPaySubmitting(false); }
  };

  const handleExport = useCallback(() => {
    if (filteredPurchases.length === 0) { showError('Export failed', 'No data to export.'); return; }
    const headers = ['Purchase #', 'Supplier', 'Company', 'Date', 'Total', 'Paid', 'Outstanding', 'Status', 'Payment'];
    const rows = filteredPurchases.map((p) => [
      escapeCsvField(p.purchase_number),
      escapeCsvField(p.supplier?.name || ''),
      escapeCsvField(p.company?.name || ''),
      escapeCsvField(p.purchase_date),
      safeNum(p.grand_total).toFixed(2),
      safeNum(p.paid_amount).toFixed(2),
      (safeNum(p.grand_total) - safeNum(p.paid_amount)).toFixed(2),
      escapeCsvField(p.status),
      escapeCsvField(p.payment_status),
    ].join(','));
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `purchases-${getLocalToday()}.csv`; a.click();
    URL.revokeObjectURL(url);
    showSuccess('Export', 'File downloaded.');
  }, [filteredPurchases, showSuccess, showError]);

  const applyDatePreset = useCallback((preset: Exclude<DatePreset, 'custom'>) => {
    const today = getLocalToday();
    setDatePreset(preset);
    if (preset === 'today') { setFilterDateFrom(today); setFilterDateTo(today); }
    else if (preset === '7d') { setFilterDateFrom(getDaysAgo(6)); setFilterDateTo(today); }
    else if (preset === '30d') { setFilterDateFrom(getDaysAgo(29)); setFilterDateTo(today); }
    else if (preset === 'month') { setFilterDateFrom(getMonthStart()); setFilterDateTo(getMonthEnd()); }
    else { setFilterDateFrom(''); setFilterDateTo(''); }

    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setFiltersExpanded(false);
    }
  }, []);

  const handleFromDateChange = useCallback((value: string) => {
    setDatePreset('custom');
    if (value && filterDateTo && value > filterDateTo) {
      setFilterDateFrom(filterDateTo);
      setFilterDateTo(value);
    } else {
      setFilterDateFrom(value);
    }
  }, [filterDateTo]);

  const handleToDateChange = useCallback((value: string) => {
    setDatePreset('custom');
    if (value && filterDateFrom && value < filterDateFrom) {
      setFilterDateTo(filterDateFrom);
      setFilterDateFrom(value);
    } else {
      setFilterDateTo(value);
    }
  }, [filterDateFrom]);

  const clearFilters = useCallback(() => {
    setSearchInput(''); setSearch(''); setFilterStatus('all'); setFilterPaymentStatus('all');
    setFilterCompanyId(undefined);
    setFilterDateFrom(getMonthStart()); setFilterDateTo(getMonthEnd());
    setDatePreset('month');
  }, []);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (search) count++;
    if (filterStatus !== 'all') count++;
    if (filterPaymentStatus !== 'all') count++;
    if (filterCompanyId !== undefined) count++;
    if (datePreset === 'custom' || filterDateFrom !== getMonthStart() || filterDateTo !== getMonthEnd()) count++;
    return count;
  }, [search, filterStatus, filterPaymentStatus, filterCompanyId, datePreset, filterDateFrom, filterDateTo]);

  const allSelected = Boolean(paginatedPurchases.length > 0 && paginatedPurchases.every((p) => selectedIds.includes(p.id)));

  const toggleSelectAll = useCallback(() => {
    const pageIds = paginatedPurchases.map((p) => p.id);
    if (!pageIds.length) return;
    if (allSelected) setSelectedIds((current) => current.filter((id) => !pageIds.includes(id)));
    else setSelectedIds((current) => Array.from(new Set([...current, ...pageIds])));
  }, [allSelected, paginatedPurchases]);

  const toggleSelected = useCallback((id: number) => {
    setSelectedIds((current) => current.includes(id) ? current.filter((v) => v !== id) : [...current, id]);
  }, []);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-rose-50 text-rose-600">
            <FiAlertCircle size={24} />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">Failed to load purchases</h2>
          <p className="mt-1.5 text-sm text-slate-500">{error}</p>
          <Button onClick={refresh} className="mt-5 rounded-xl bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800">Try Again</Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 12mm; }
          body * { visibility: hidden !important; }
          #a4-print-root, #a4-print-root * { visibility: visible !important; }
          #a4-print-root { position: absolute; left: 0; top: 0; width: 100%; }
          .no-print { display: none !important; }
        }
        .animate-fadeIn { animation: fadeIn 0.2s ease-out; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
      `}</style>

      <div className="min-h-full bg-gradient-to-b from-slate-50 via-slate-50 to-slate-100/60">
        <div className="mx-auto w-full max-w-[1900px] space-y-5 p-3 sm:p-4 lg:space-y-6 lg:p-6">
          {/* ── Hero header ── */}
          <section className="relative overflow-hidden rounded-2xl md:rounded-3xl border border-slate-800/10 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 p-6 md:p-8 text-white shadow-xl">
            <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-indigo-500/20 blur-3xl" />
            <div className="relative flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
              <div className="min-w-0">
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-200 backdrop-blur">
                  <FiPackage size={13} /> Finance · Purchases
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-[32px]">Purchases</h1>
                <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                  Search, filter, and manage every purchase order and vendor invoice across companies and branches.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" onClick={handleExport}
                  className="h-10 rounded-xl border-white/10 bg-white/5 text-white shadow-none backdrop-blur transition hover:border-white/20 hover:bg-white/10 hover:text-white">
                  <FiDownload className="mr-2" size={14} /> Export
                </Button>
                <Button variant="outline" onClick={() => setIsImportOpen(true)}
                  className="h-10 rounded-xl border-white/10 bg-white/5 text-white shadow-none backdrop-blur transition hover:border-white/20 hover:bg-white/10 hover:text-white">
                  <FiUpload className="mr-2" size={14} /> Import
                </Button>
                <Button variant="outline" onClick={() => setIsOCROpen(true)}
                  className="h-10 rounded-xl border-transparent bg-gradient-to-b from-violet-500 to-indigo-500 text-white shadow-none backdrop-blur transition hover:from-violet-400 hover:to-indigo-400">
                  <FiZap className="mr-2" size={14} /> Scan with AI
                </Button>
                <Button onClick={() => navigate('/purchases/create')}
                  className="h-10 rounded-xl bg-gradient-to-b from-cyan-300 to-cyan-400 font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:from-cyan-200 hover:to-cyan-300">
                  <FiPlus className="mr-2" size={14} /> New purchase
                </Button>
              </div>
            </div>
          </section>

          {/* ── KPI row ── */}
          <section className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
            {purchases ? (
              <>
                <StatCard icon={FiPackage} label="Purchases" value={summary.total.toLocaleString('en-IN')} accent="indigo"
                  hint={summary.overdueCount > 0 ? `${summary.overdueCount} overdue` : activeFilterCount > 0 ? `${filteredPurchases.length} filtered` : `${summary.total} total orders`}
                  updating={loading} />
                <StatCard icon={FiTrendingUp} label="Purchases value" value={formatCurrency(summary.totalAmount)} accent="violet"
                  hint="Total purchase volume" updating={loading} />
                <StatCard icon={FiCheckCircle} label="Paid" value={formatCurrency(summary.paidAmount)} accent="emerald"
                  hint="Settled to suppliers" updating={loading} />
                <StatCard icon={FiClock} label="Outstanding" value={formatCurrency(summary.outstanding)} accent="rose"
                  hint={summary.partialCount > 0 ? `${summary.partialCount} partial payments` : 'Payable balance'} updating={loading} />
                <StatCard icon={FiPercent} label="Tax (ITC)" value={formatCurrency(summary.taxAmount)} accent="amber"
                  hint="Input tax credit" updating={loading} />
              </>
            ) : (Array.from({ length: 5 }).map((_, i) => <StatCardSkeleton key={i} />))}
          </section>

          {/* ── Toolbar: Search + Filters popover + Reset ── */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">

              {/* Search */}
              <div className="relative flex-1">
                <FiSearch className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <Input
                  data-purchase-search
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  className="h-10 rounded-xl border-slate-200 pl-10 pr-24 shadow-sm focus-visible:ring-4 focus-visible:ring-indigo-500/10"
                  placeholder="Search purchase, supplier, GSTIN, bill #…"
                  autoComplete="off"
                  spellCheck={false}
                />
                {searchInput ? (
                  <button
                    type="button"
                    onClick={() => setSearchInput('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    <FiX size={14} />
                  </button>
                ) : (
                  <span className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-400 md:flex">
                    ⌘K
                  </span>
                )}
              </div>

              {/* Filters button + popover */}
              <div className="relative z-30">
                <Button
                  variant="outline"
                  onClick={() => setFiltersOpen((v) => !v)}
                  aria-expanded={filtersOpen}
                  className={`h-10 w-full gap-2 rounded-xl text-sm font-semibold transition sm:w-auto ${
                    filtersOpen || activeFilterCount > 0
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <FiFilter size={15} />
                  <span>Filters</span>
                  {activeFilterCount > 0 && (
                    <span className="grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-indigo-600 px-1.5 text-[10px] font-bold text-white">
                      {activeFilterCount}
                    </span>
                  )}
                  <FiChevronDown className={`transition-transform duration-200 ${filtersOpen ? 'rotate-180' : ''}`} size={14} />
                </Button>

                {filtersOpen && (
                  <div className="absolute right-0 top-full z-40 mt-2 w-[min(560px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10">

                    {/* Popover header */}
                    <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="grid h-7 w-7 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
                          <FiFilter size={14} />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-800">Reporting Filters</p>
                          <p className="text-[10px] text-slate-500">
                            {activeFilterCount > 0 ? `${activeFilterCount} active` : 'No filters applied'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {activeFilterCount > 0 && (
                          <button onClick={clearFilters}
                            className="rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 transition hover:bg-rose-50">
                            Reset all
                          </button>
                        )}
                        <button onClick={() => setFiltersOpen(false)} aria-label="Close filters"
                          className="grid h-7 w-7 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                          <FiX size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Popover body */}
                    <div className="max-h-[70vh] space-y-4 overflow-y-auto p-4">

                      {/* Company filter */}
                      <div>
                        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">Company</label>
                        <NativeSelect
                          value={filterCompanyId !== undefined ? String(filterCompanyId) : 'all'}
                          onChange={(val) => setFilterCompanyId(val === 'all' ? undefined : Number(val))}
                          ariaLabel="Company"
                          options={[
                            { value: 'all', label: 'All companies' },
                            ...companies.map((c) => ({ value: String(c.id), label: c.name })),
                          ]}
                        />
                      </div>

                      {/* Status / Payment state */}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">Purchase status</label>
                          <NativeSelect
                            value={filterStatus}
                            onChange={(value) => setFilterStatus(value)}
                            ariaLabel="Purchase status"
                            options={STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                          />
                        </div>
                        <div>
                          <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">Payment state</label>
                          <NativeSelect
                            value={filterPaymentStatus}
                            onChange={(value) => setFilterPaymentStatus(value)}
                            ariaLabel="Payment state"
                            options={PAYMENT_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                          />
                        </div>
                      </div>

                      {/* Date range */}
                      <div>
                        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">Purchase date range</label>
                        <div className="flex items-center gap-2">
                          <Input type="date" aria-label="Purchase date from" value={filterDateFrom}
                            onChange={(event) => handleFromDateChange(event.target.value)}
                            className="h-10 rounded-xl border-slate-200 shadow-sm focus-visible:ring-4 focus-visible:ring-indigo-500/10" />
                          <span className="text-xs text-slate-400">to</span>
                          <Input type="date" aria-label="Purchase date to" value={filterDateTo} min={filterDateFrom || undefined}
                            onChange={(event) => handleToDateChange(event.target.value)}
                            className="h-10 rounded-xl border-slate-200 shadow-sm focus-visible:ring-4 focus-visible:ring-indigo-500/10" />
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {([
                            { key: 'today', label: 'Today' },
                            { key: '7d', label: '7 days' },
                            { key: '30d', label: '30 days' },
                            { key: 'month', label: 'This month' },
                            { key: 'all', label: 'All time' },
                          ] as const).map((preset) => {
                            const active = datePreset === preset.key;
                            return (
                              <button key={preset.key} type="button" onClick={() => applyDatePreset(preset.key)}
                                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                                  active ? 'bg-slate-900 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}>
                                {preset.key === 'today' && <FiCalendar size={12} />}
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Active chips */}
                      {activeFilterCount > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
                          <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">Active:</span>
                          {filterCompanyId !== undefined && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                              <FiHome size={12} /> {companies.find((c) => c.id === filterCompanyId)?.name || `Company #${filterCompanyId}`}
                            </span>
                          )}
                          {filterStatus !== 'all' && (
                            <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                              Status: {filterStatus}
                            </span>
                          )}
                          {filterPaymentStatus !== 'all' && (
                            <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              Payment: {filterPaymentStatus}
                            </span>
                          )}
                          {(filterDateFrom || filterDateTo) && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                              <FiCalendar size={12} />
                              {filterDateFrom || '…'} → {filterDateTo || '…'}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Popover footer */}
                    <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
                      <p className="text-[11px] text-slate-500">
                        {filteredPurchases.length.toLocaleString('en-IN')} matching record{filteredPurchases.length === 1 ? '' : 's'}
                      </p>
                      <button onClick={() => setFiltersOpen(false)}
                        className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-slate-800">
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Reset */}
              {activeFilterCount > 0 && (
                <Button variant="ghost" onClick={clearFilters}
                  className="h-10 rounded-xl text-sm font-medium text-slate-500 hover:text-slate-800">
                  <FiX className="mr-1.5" size={14} />
                  Reset
                </Button>
              )}
            </div>
          </section>

          {/* Backdrop for popover */}
          {filtersOpen && (
            <div
              className="fixed inset-0 z-20 bg-slate-900/10 backdrop-blur-[1px]"
              onClick={() => setFiltersOpen(false)}
              aria-hidden="true"
            />
          )}

          {/* ── Bulk action bar ── */}
          {selectedIds.length > 0 && (
            <div className="sticky top-3 z-30 overflow-hidden rounded-2xl border border-slate-200/80 bg-white/90 shadow-lg shadow-slate-900/5 backdrop-blur">
              <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 sm:px-4">
                <div className="mr-1 flex items-center gap-2 rounded-lg bg-indigo-50 px-2.5 py-1 text-indigo-700 ring-1 ring-indigo-500/10">
                  <span className="text-sm font-bold">{selectedIds.length}</span>
                  <span className="text-xs font-medium">selected</span>
                </div>
                <Button size="sm" variant="outline" className="h-9 rounded-lg" onClick={() => handleBulkStatusChange('Received')}>
                  <FiCheckCircle className="mr-1.5 text-emerald-600" size={14} /> Mark received
                </Button>
                <Button size="sm" variant="destructive" className="h-9 rounded-lg bg-rose-600 hover:bg-rose-700" onClick={handleBulkDelete}>
                  <FiTrash2 className="mr-1.5" size={14} /> Delete
                </Button>
                <Button size="sm" variant="ghost" className="ml-auto h-9 rounded-lg text-slate-500 hover:text-slate-800"
                  onClick={() => startTransition(() => setSelectedIds([]))}>Clear</Button>
              </div>
            </div>
          )}

          {/* ── Table card ── */}
          <Card className="overflow-hidden rounded-2xl border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <CardHeader className="flex flex-col gap-3 border-b border-slate-100 bg-white px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-slate-600">
                  <FiPackage size={15} />
                </div>
                <div>
                  <CardTitle className="text-sm font-semibold text-slate-800">All purchases</CardTitle>
                  <CardDescription className="text-[11px] text-slate-500">
                    {loading ? 'Loading purchase records…' : `${filteredPurchases.length.toLocaleString('en-IN')} record${filteredPurchases.length === 1 ? '' : 's'}`}
                    {filterDateFrom && filterDateTo && (<> · {formatDate(filterDateFrom)} – {formatDate(filterDateTo)}</>)}
                  </CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Rows</span>
                <select
                  value={String(rowsPerPage)}
                  onChange={(e) => { setRowsPerPage(Number(e.target.value)); setCurrentPage(1); }}
                  aria-label="Rows per page"
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 outline-none transition focus:border-indigo-400"
                >
                  {[15, 25, 50, 100].map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>
            </CardHeader>

            <div className="overflow-x-auto">
              <Table className="min-w-[1180px]">
                <TableHeader>
                  <TableRow className="border-slate-100 bg-slate-50/70 hover:bg-slate-50/70">
                    <TableHead className="w-11 px-3">
                      <input aria-label="Select all purchases on page" type="checkbox" checked={allSelected}
                        onChange={(event) => { event.stopPropagation(); toggleSelectAll(); }}
                        onClick={(event) => event.stopPropagation()}
                        className="h-4 w-4 cursor-pointer rounded border-slate-300 text-indigo-600 focus:ring-indigo-500/30" />
                    </TableHead>
                    <TableHead>
                      <TableHeadLabel sortable onClick={() => handleSort('purchase_number')}>
                        Purchase {sortIcon('purchase_number')}
                      </TableHeadLabel>
                    </TableHead>
                    <TableHead><TableHeadLabel>Supplier</TableHeadLabel></TableHead>
                    <TableHead><TableHeadLabel>Company / Branch</TableHeadLabel></TableHead>
                    <TableHead className="text-right">
                      <TableHeadLabel sortable align="right" onClick={() => handleSort('grand_total')}>
                        Amount {sortIcon('grand_total')}
                      </TableHeadLabel>
                    </TableHead>
                    <TableHead className="text-right"><TableHeadLabel align="right">Outstanding</TableHeadLabel></TableHead>
                    <TableHead><TableHeadLabel>Status</TableHeadLabel></TableHead>
                    <TableHead><TableHeadLabel>Payment</TableHeadLabel></TableHead>
                    <TableHead>
                      <TableHeadLabel sortable onClick={() => handleSort('purchase_date')}>
                        Date {sortIcon('purchase_date')}
                      </TableHeadLabel>
                    </TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {loading && Array.from({ length: 8 }).map((_, index) => (
                    <TableRow key={`skeleton-${index}`} className="border-slate-100">
                      {Array.from({ length: TABLE_COLUMN_COUNT }).map((__, cellIndex) => (
                        <TableCell key={cellIndex}><div className="h-4 animate-pulse rounded bg-slate-100" /></TableCell>
                      ))}
                    </TableRow>
                  ))}

                  {!loading && paginatedPurchases.map((purchase) => {
                    const outstanding = safeNum(purchase.grand_total) - safeNum(purchase.paid_amount);
                    const selected = selectedIds.includes(purchase.id);
                    return (
                      <TableRow key={purchase.id} data-state={selected ? 'selected' : undefined}
                        className={`cursor-pointer border-slate-100 transition-colors hover:bg-slate-50/70 ${selected ? 'bg-indigo-50/40 hover:bg-indigo-50/60' : ''}`}
                        onClick={() => handleView(purchase)}>
                        <TableCell className="px-3">
                          <input aria-label={`Select ${purchase.purchase_number}`} type="checkbox" checked={selected}
                            onChange={(event) => { event.stopPropagation(); toggleSelected(purchase.id); }}
                            onClick={(event) => event.stopPropagation()}
                            className="h-4 w-4 cursor-pointer rounded border-slate-300 text-indigo-600 focus:ring-indigo-500/30" />
                        </TableCell>
                        <TableCell>
                          <div className="min-w-[140px]">
                            <Link to={`/purchases/${purchase.id}`} onClick={(event) => event.stopPropagation()}
                              className="text-sm font-semibold text-slate-900 transition hover:text-indigo-600">
                              {purchase.purchase_number}
                            </Link>
                            <p className="mt-0.5 text-[11px] font-medium text-slate-400">
                              #{purchase.id}
                              {purchase.bill_number && ` · Bill: ${purchase.bill_number}`}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2.5 min-w-[190px]">
                            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">
                              {(purchase.supplier?.name || 'S')[0].toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-800 truncate">{purchase.supplier?.name || 'Walk-in Vendor'}</p>
                              {purchase.supplier?.email && <p className="truncate text-[11px] text-slate-500">{purchase.supplier.email}</p>}
                              {(purchase.supplier?.gstin || purchase.supplier?.gst_number) && (
                                <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                                  GSTIN {purchase.supplier.gstin || purchase.supplier.gst_number}
                                </p>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="min-w-[170px] space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="grid h-5 w-5 place-items-center rounded-md bg-indigo-50 text-indigo-600">
                                <FiHome size={11} />
                              </span>
                              <span className="text-xs font-medium text-slate-700">{purchase.company?.name || 'Main Company'}</span>
                            </div>
                            {Boolean(purchase.branch) && (
                              <div className="flex items-center gap-1.5 pl-0.5">
                                <span className="text-[11px] text-slate-400">
                                  {typeof purchase.branch === 'string'
                                    ? purchase.branch
                                    : (purchase.branch as { name?: string })?.name || ''}
                                </span>
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right text-sm font-semibold tabular-nums text-slate-900">
                          {formatCurrency(purchase.grand_total)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          <span className={`inline-flex items-center rounded-lg px-2 py-1 text-sm font-semibold tabular-nums ${
                            outstanding > 0 ? 'bg-rose-50 text-rose-600 font-bold' : 'bg-emerald-50 text-emerald-600'
                          }`}>
                            {formatCurrency(outstanding)}
                          </span>
                        </TableCell>
                        <TableCell>{purchaseStatusBadge(purchase.status)}</TableCell>
                        <TableCell>{purchasePaymentBadge(purchase.payment_status)}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm text-slate-600">
                          {formatDate(purchase.purchase_date)}
                        </TableCell>
                        <TableCell className="text-right" onClick={(event) => event.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => handleView(purchase)}
                              className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                              title="View details">
                              <FiEye size={16} />
                            </button>
                            <ActionDropdown row={purchase} onPrint={handlePrint}
                              onRecordPayment={handleRecordPaymentTrigger}
                              onDuplicate={handleDuplicate} onDelete={handleDelete} />
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}

                  {!loading && !paginatedPurchases.length && (
                    <TableRow>
                      <TableCell colSpan={TABLE_COLUMN_COUNT} className="py-20 text-center">
                        <div className="mx-auto max-w-md px-4">
                          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-slate-100 to-slate-50 ring-1 ring-slate-200/70">
                            <FiSearch className="h-6 w-6 text-slate-400" />
                          </div>
                          <p className="mt-4 text-base font-semibold text-slate-800">No purchases found</p>
                          <p className="mt-1 text-sm text-slate-500">Try adjusting the date range, company, payment status, search term, or status.</p>
                          <Button className="mt-5 rounded-lg" variant="outline" onClick={clearFilters}>
                            <FiFilter className="mr-2" size={14} /> Reset filters
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {!loading && totalPages > 1 && (
              <div className="flex flex-col gap-3 border-t border-slate-100 bg-white px-4 py-3.5 sm:px-5 md:flex-row md:items-center md:justify-between">
                <p className="text-xs text-slate-500 sm:text-[13px]">
                  Showing <span className="font-semibold text-slate-700">{(currentPage - 1) * rowsPerPage + 1}</span> to <span className="font-semibold text-slate-700">{Math.min(currentPage * rowsPerPage, filteredPurchases.length)}</span> of <span className="font-semibold text-slate-700">{filteredPurchases.length.toLocaleString('en-IN')}</span> matching records
                </p>
                <div className="flex items-center justify-between gap-1.5 sm:justify-end">
                  <Button variant="outline" size="icon" className="h-9 w-9 rounded-lg" disabled={currentPage === 1}
                    onClick={() => startTransition(() => setCurrentPage(1))} aria-label="First page">«</Button>
                  <Button variant="outline" size="icon" className="h-9 w-9 rounded-lg" disabled={currentPage === 1}
                    onClick={() => startTransition(() => setCurrentPage((p) => Math.max(1, p - 1)))} aria-label="Previous page">‹</Button>
                  <div className="mx-1 min-w-[76px] rounded-lg bg-slate-100 px-3 py-1.5 text-center text-xs font-semibold text-slate-700">
                    {currentPage} / {totalPages}
                  </div>
                  <Button variant="outline" size="icon" className="h-9 w-9 rounded-lg" disabled={currentPage === totalPages}
                    onClick={() => startTransition(() => setCurrentPage((p) => Math.min(totalPages, p + 1)))} aria-label="Next page">›</Button>
                  <Button variant="outline" size="icon" className="h-9 w-9 rounded-lg" disabled={currentPage === totalPages}
                    onClick={() => startTransition(() => setCurrentPage(totalPages))} aria-label="Last page">»</Button>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>

      {isViewPanelOpen && (
        <Suspense fallback={<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm"><div className="rounded-2xl bg-white p-8 text-sm text-slate-600 shadow-xl">Loading details…</div></div>}>
          <Offcanvas
            isOpen={isViewPanelOpen}
            title={`Purchase ${viewingPurchase?.purchase_number || ''}`}
            onClose={() => setIsViewPanelOpen(false)}
          >
            {viewingPurchase && (
              <PurchaseDetailPanel
                purchase={viewingPurchase}
                onEdit={() => { setIsViewPanelOpen(false); navigate(`/purchases/${viewingPurchase.id}/edit`); }}
                onPrint={() => handlePrint(viewingPurchase)}
                onRecordPayment={() => { setIsViewPanelOpen(false); handleRecordPaymentTrigger(viewingPurchase); }}
                onDelete={() => handleDelete(viewingPurchase)}
              />
            )}
          </Offcanvas>
        </Suspense>
      )}

      {showPaymentModal && payingPurchase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => !paySubmitting && setShowPaymentModal(false)} />
          <div className="animate-fadeIn relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-violet-50 text-violet-600 ring-1 ring-violet-500/10">
                <FiCreditCard size={18} />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900">Record payment</h3>
                <p className="truncate text-xs text-slate-500">{payingPurchase.purchase_number} · {payingPurchase.supplier?.name}</p>
              </div>
            </div>
            <div className="space-y-3">
              <Input type="number" value={payAmt} onChange={(e) => setPayAmt(e.target.value)} placeholder="Amount"
                className="h-10 rounded-xl border-slate-200 text-sm font-medium focus-visible:ring-4 focus-visible:ring-indigo-500/10" />
              <div className="relative">
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}
                  className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                  {PAYMENT_METHOD_OPTIONS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
                <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
              </div>
              <div className="relative">
                <select value={payDirection} onChange={(e) => setPayDirection(e.target.value as 'inward' | 'outward')}
                  className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                  <option value="outward">Outward (payment to supplier)</option>
                  <option value="inward">Inward (refund / receipt)</option>
                </select>
                <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowPaymentModal(false)} disabled={paySubmitting} className="h-10 rounded-xl">Cancel</Button>
              <Button onClick={handleRecordPaymentSubmit} disabled={paySubmitting} className="h-10 rounded-xl bg-indigo-600 font-semibold hover:bg-indigo-700">
                {paySubmitting && <FiPackage className="mr-2 animate-spin" size={14} />} Save payment
              </Button>
            </div>
          </div>
        </div>
      )}

      {printInvoice && (
        <InvoicePrint
          invoice={{
            ...printInvoice,
            invoice_no: printInvoice.purchase_number,
            customer: printInvoice.supplier ?? undefined,
            total_amount: printInvoice.grand_total,
            tax_amount: printInvoice.tax_amount ?? 0,
            items: (printInvoice.items ?? []).map((item) => ({ ...item, product_name: item.product_name ?? 'Item' })),
          } as unknown as React.ComponentProps<typeof InvoicePrint>['invoice']}
          onReady={() => {}} />
      )}

      <PurchaseImportModal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} onImported={refresh} />
      <PurchaseOCRModal isOpen={isOCROpen} onClose={() => setIsOCROpen(false)} onImported={refresh} />
    </>
  );
}

export default PurchasePage;