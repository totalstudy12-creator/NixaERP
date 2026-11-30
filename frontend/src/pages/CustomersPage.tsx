// src/pages/CustomersPage.tsx
import React, {
  useEffect, useState, useCallback, useMemo, useRef, lazy, Suspense, memo,
  type DragEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  FiPlus, FiTrash2, FiEdit, FiDownload, FiUpload, FiUsers, FiShoppingBag,
  FiTruck, FiPackage, FiAlertCircle, FiFilter, FiX, FiFile, FiCheck,
  FiAlertTriangle, FiChevronDown, FiEye, FiEyeOff, FiMoreVertical,
  FiBookOpen, FiFileText, FiCreditCard, FiActivity, FiExternalLink,
  FiMail, FiPhone, FiMapPin, FiCalendar, FiPrinter, FiDollarSign, FiLock,
  FiSearch, FiSend, FiChevronLeft, FiChevronRight, FiChevronsLeft, FiChevronsRight,
} from 'react-icons/fi';

import { apiClient } from '../api';
import { useNotification } from '../components/NotificationContext';
import { addAppLog } from '../services/appLogger';
import { usePermission } from '../hooks/usePermission';
import { useAuthStore } from '../store/auth';
const Customer360Modal = lazy(() =>
  import('../components/Customer360Modal').then((m) => ({ default: m.Customer360Modal })),
);

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const Offcanvas = lazy(() =>
  import('../components/Offcanvas').then((m) => ({ default: m.Offcanvas })),
);
import { StateDistrictSelect } from '../components/StateDistrictSelect';
import { DEFAULT_STATE, DEFAULT_DISTRICT } from '../data/indiaLocations';

/* ── Types ── */

type CustomerType = 'customer' | 'dealer' | 'distributor';
type DuplicateAction = 'skip' | 'update' | 'stop';
type DetailTab = 'overview' | 'invoices' | 'payments' | 'orders' | 'activity';
type DatePreset =
  | 'all' | 'today' | 'yesterday' | '7d' | '30d'
  | 'this_month' | 'last_month' | 'this_year' | 'custom';

interface Company { id: number; name: string }
interface Branch { id: number; name: string; company_id?: number }
interface CustomerGroup { id: number; name: string }

interface Customer {
  id: number;
  name: string;
  type: CustomerType;
  company_type?: string;
  email?: string;
  contact_no?: string;
  contact_person?: string;
  gst_number?: string;
  registration_type?: string;
  pan?: string;
  billing_street?: string; billing_landmark?: string; billing_city?: string;
  billing_state?: string; billing_country?: string; billing_pincode?: string;
  shipping_street?: string; shipping_landmark?: string; shipping_city?: string;
  shipping_state?: string; shipping_country?: string; shipping_pincode?: string;
  eway_bill_distance?: number | string;
  group_id?: number | null;
  group?: CustomerGroup;
  opening_balance?: number;
  credit_limit?: number;
  due_days?: number;
  outstanding_amount?: number | string;
  computed_outstanding?: number | string;
  fax?: string; website?: string; note?: string; license_no?: string;
  custom_field_1?: string; custom_field_2?: string;
  is_active: boolean;
  company_id: number | null;
  branch_id: number | null;
  company?: Company;
  branch?: Branch;
  created_at?: string;
  updated_at?: string;
}

interface CustomerFormData {
  name: string; type: CustomerType; company_type: string;
  email: string; contact_no: string; contact_person: string;
  gst_number: string; registration_type: string; pan: string;
  billing_street: string; billing_landmark: string; billing_city: string;
  billing_state: string; billing_country: string; billing_pincode: string;
  shipping_street: string; shipping_landmark: string; shipping_city: string;
  shipping_state: string; shipping_country: string; shipping_pincode: string;
  eway_bill_distance: number | string; group_id: number | string;
  opening_balance: number | string; credit_limit: number | string;
  due_days: number | string; outstanding_amount?: number | string;
  fax: string; website: string; note: string; license_no: string;
  custom_field_1: string; custom_field_2: string;
  is_active: boolean;
  company_id: number | null | string;
  branch_id: number | null | string;
  same_as_billing: boolean;
}

interface InvoiceSummaryRow {
  id: number; invoice_no?: string; total_amount?: number | string;
  status?: string; invoice_date?: string; due_date?: string | null;
  payment_status?: string; [key: string]: unknown;
}
interface PaymentRow {
  id: number; reference_no?: string; amount?: number | string;
  payment_method?: string; payment_direction?: string; status?: string;
  transaction_date?: string; [key: string]: unknown;
}
interface OrderSummaryRow {
  id: number; order_no?: string; total_amount?: number | string;
  status?: string; source?: string; delivery_date?: string | null;
  created_at?: string; [key: string]: unknown;
}
interface ActivityEntry {
  id: string; type: 'invoice' | 'payment' | 'order';
  title: string; subtitle: string; amount: number; date: string; status?: string;
}
interface ImportPreviewRow {
  row: number; data: Record<string, unknown>;
  valid: boolean; errors: Record<string, string>;
  name: string; email: string;
}
interface ImportSummary {
  total: number; valid: number; invalid: number;
  created?: number; updated?: number; skipped?: number; failed?: number;
}
interface ImportError { row: number; field: string; message: string }
interface GstLookupResult {
  company_name?: string; billing_street?: string; billing_city?: string;
  billing_state?: string; billing_pincode?: string; billing_country?: string;
  registration_type?: string; pan?: string;
}
interface AppLogEntry {
  module: string; action: string;
  status: 'success' | 'error' | 'info'; message: string;
}
interface ApiErrorLike { message?: string; status?: number; response?: { status?: number } }

/* ── Constants ── */

const CACHE_TTL_MS = 300_000;
const TABLE_COLUMN_COUNT = 9;
const RELATED_LIMIT = 10;
const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;
const SEARCH_DEBOUNCE_MS = 300;
const PAGE_SIZE_OPTIONS = [15, 25, 50, 100] as const;
const DEFAULT_PAGE_SIZE = 25;
const FILTERS_OPEN_KEY = 'customers:filtersOpen:v2';

const LIMITS = {
  nameMin: 1, nameMax: 200,
  emailMax: 120,
  phoneMin: 7, phoneMax: 20,
  gstinLength: 15,
  panLength: 10,
  addressMax: 500,
  cityMax: 100, stateMax: 100,
  pincodeMin: 4, pincodeMax: 10,
  contactPersonMax: 100,
  groupNameMax: 80,
  // numeric
  dueDaysMin: 0, dueDaysMax: 365,
  creditLimitMin: 0, creditLimitMax: 100_000_000,
  outstandingMin: 0, outstandingMax: 100_000_000,
  openingBalanceMin: -100_000_000, openingBalanceMax: 100_000_000,
  ewayBillMin: 0, ewayBillMax: 10_000,
  faxMax: 30,
  websiteMax: 200,
  licenseMax: 100,
  customFieldMax: 200,
} as const;

const TYPE_OPTIONS = [
  { value: 'all', label: 'All types' },
  { value: 'customer', label: 'Customer' },
  { value: 'dealer', label: 'Dealer' },
  { value: 'distributor', label: 'Distributor' },
] as const;

const DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_year', label: 'This Year' },
  { value: 'all', label: 'All Time' },
  { value: 'custom', label: 'Custom Range' },
];

const TABLE_HEAD_CLASS = 'text-[11px] font-semibold uppercase tracking-wide text-slate-500';
const OWNERSHIP_KEYS = ['customer_id', 'party_id', 'dealer_id', 'client_id', 'contact_id'] as const;

/* ── Date helpers ── */

const toISO = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
};

function dateRangeFromPreset(
  preset: DatePreset,
  customFrom?: string,
  customTo?: string,
): { from?: string; to?: string } {
  const now = new Date();
  switch (preset) {
    case 'all': return {};
    case 'today': return { from: toISO(now), to: toISO(now) };
    case 'yesterday': { const y = new Date(now); y.setDate(y.getDate() - 1); return { from: toISO(y), to: toISO(y) }; }
    case '7d': { const d = new Date(now); d.setDate(d.getDate() - 6); return { from: toISO(d), to: toISO(now) }; }
    case '30d': { const d = new Date(now); d.setDate(d.getDate() - 29); return { from: toISO(d), to: toISO(now) }; }
    case 'this_month': {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: toISO(start), to: toISO(now) };
    }
    case 'last_month': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: toISO(start), to: toISO(end) };
    }
    case 'this_year': {
      const start = new Date(now.getFullYear(), 0, 1);
      return { from: toISO(start), to: toISO(now) };
    }
    case 'custom':
      return { from: customFrom || undefined, to: customTo || undefined };
    default: return {};
  }
}

/* ── Helpers ── */

function getErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === 'object') {
    const c = (error as ApiErrorLike).message;
    if (typeof c === 'string' && c.trim()) return c;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
function safeLog(entry: AppLogEntry): void { try { addAppLog(entry); } catch { /* */ } }
function safeNum(value: unknown): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  return Number.isFinite(n) ? n : 0;
}
function coerceNumeric(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback;
  const n = typeof value === 'number' ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : fallback;
}
function clampStr(v: unknown, max: number): string { return String(v ?? '').slice(0, max); }
function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.min(Math.max(v, min), max);
}
const digitsOnly = (s: string) => s.replace(/\D/g, '');
const alnumUpper = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const upperOnly = (s: string) => s.toUpperCase();
const phoneSafe = (s: string) => s.replace(/[^\d+\s\-()]/g, '');

function unwrapList<T>(response: unknown): T[] {
  if (Array.isArray(response)) return response as T[];
  if (response && typeof response === 'object') {
    const data = (response as { data?: unknown }).data;
    if (Array.isArray(data)) return data as T[];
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
function formatDate(value?: string | null): string {
  if (!value) return '—';
  const v = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return '—';
  const [y, m, d] = v.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}
function getOutstanding(customer: Customer | null | undefined): number {
  if (!customer) return 0;
  const raw = customer.computed_outstanding ?? customer.outstanding_amount;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}
function filterByOwnership<T extends Record<string, unknown>>(rows: T[], customerId: number): T[] {
  if (rows.length === 0) return rows;
  const hasOwnershipField = rows.some((row) =>
    OWNERSHIP_KEYS.some((k) => row[k] != null && row[k] !== ''),
  );
  if (!hasOwnershipField) return rows;
  return rows.filter((row) =>
    OWNERSHIP_KEYS.some((k) => {
      const v = row[k];
      if (v == null || v === '') return false;
      return Number(v) === customerId;
    }),
  );
}

/* ── Ledger utilities (unchanged) ── */

function htmlEscape(v: unknown): string {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function inrPlain(v: unknown): string {
  return new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(safeNum(v));
}
function inrMoney(v: unknown): string { return `\u20B9 ${inrPlain(v)}`; }
function todayLabel(): string {
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date());
}

const ONES = ['', 'One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
const TENS = ['', '', 'Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10), o = n % 10;
  return TENS[t] + (o ? ` ${ONES[o]}` : '');
}
function threeDigits(n: number): string {
  if (n < 100) return twoDigits(n);
  const h = Math.floor(n / 100), r = n % 100;
  return `${ONES[h]} Hundred${r ? ` ${twoDigits(r)}` : ''}`;
}
function amountInWords(value: number): string {
  const negative = value < 0, abs = Math.abs(value);
  const rupees = Math.floor(abs), paise = Math.round((abs - rupees) * 100);
  let words: string;
  if (rupees === 0) words = 'Zero';
  else {
    const crore = Math.floor(rupees / 10000000);
    const lakh = Math.floor((rupees % 10000000) / 100000);
    const thousand = Math.floor((rupees % 100000) / 1000);
    const rest = rupees % 1000;
    const parts: string[] = [];
    if (crore) parts.push(`${threeDigits(crore)} Crore`);
    if (lakh) parts.push(`${threeDigits(lakh)} Lakh`);
    if (thousand) parts.push(`${threeDigits(thousand)} Thousand`);
    if (rest) parts.push(threeDigits(rest));
    words = parts.join(' ');
  }
  let out = `${negative ? 'Minus ' : ''}${words} Rupees`;
  if (paise) out += ` and ${twoDigits(paise)} Paise`;
  return `${out} Only`;
}

interface LedgerEntry {
  id?: number | string; date?: string | null; type?: string;
  reference_no?: string | null; particulars?: string | null; narration?: string | null;
  debit?: number | string | null; credit?: number | string | null;
  status?: string | null; [key: string]: unknown;
}
interface LedgerSummary {
  opening_balance?: number; total_debit: number; total_credit: number;
  balance: number; [key: string]: unknown;
}

const LEDGER_TYPE_LABEL: Record<string, string> = {
  invoice: 'Sales', sales: 'Sales',
  payment: 'Receipt', receipt: 'Receipt',
  credit_note: 'Credit Note', debit_note: 'Debit Note',
  opening: 'Opening', journal: 'Journal', order: 'Order',
};

function ledgerEntryParticulars(entry: LedgerEntry): string {
  const explicit = entry.particulars ?? entry.narration;
  if (typeof explicit === 'string' && explicit.trim()) return explicit.trim();
  const ref = entry.reference_no ? String(entry.reference_no) : '';
  const kind = LEDGER_TYPE_LABEL[String(entry.type ?? '').toLowerCase()] ?? 'Transaction';
  return ref ? `${kind} ${ref}` : kind;
}

async function fetchLedger(
  customerId: number,
): Promise<{ entries: LedgerEntry[]; summary: LedgerSummary | null }> {
  const res = await apiClient.request('GET', `/customers/${customerId}/ledger`);
  const entries = unwrapList<LedgerEntry>(res);
  const summary = (res as { summary?: LedgerSummary })?.summary ?? null;
  const owned = filterByOwnership(entries as unknown as Record<string, unknown>[], customerId) as unknown as LedgerEntry[];
  return { entries: owned, summary };
}

function buildLedgerHtml(customer: Customer, entries: LedgerEntry[], serverSummary: LedgerSummary | null): string {
  const sorted = [...entries].sort((a, b) => {
    const da = String(a.date ?? '').slice(0, 10), db = String(b.date ?? '').slice(0, 10);
    return da === db ? 0 : da < db ? -1 : 1;
  });
  const opening = safeNum(customer.opening_balance);
  let running = opening, totalDebit = 0, totalCredit = 0;
  const rows = sorted.map((entry, i) => {
    const debit = safeNum(entry.debit), credit = safeNum(entry.credit);
    totalDebit += debit; totalCredit += credit; running += debit - credit;
    return {
      index: i + 1, date: formatDate(entry.date),
      typeLabel: LEDGER_TYPE_LABEL[String(entry.type ?? '').toLowerCase()] ?? '—',
      reference: entry.reference_no ? String(entry.reference_no) : '—',
      particulars: ledgerEntryParticulars(entry),
      debit, credit, balance: running,
    };
  });
  const closing = serverSummary ? safeNum(serverSummary.balance) : opening + totalDebit - totalCredit;
  const companyName = customer.company?.name || 'Company';
  const branchName = customer.branch?.name || '';
  const addressLines = [
    customer.billing_street, customer.billing_landmark,
    [customer.billing_city, customer.billing_state, customer.billing_pincode].filter(Boolean).join(', '),
    customer.billing_country,
  ].filter((l) => typeof l === 'string' && l.trim());
  const bodyRows = rows.map((r) => `
      <tr>
        <td class="c-idx">${r.index}</td>
        <td class="c-date">${htmlEscape(r.date)}</td>
        <td class="c-type">${htmlEscape(r.typeLabel)}</td>
        <td class="c-ref">${htmlEscape(r.reference)}</td>
        <td class="c-part">${htmlEscape(r.particulars)}</td>
        <td class="c-amt">${r.debit ? inrPlain(r.debit) : '—'}</td>
        <td class="c-amt">${r.credit ? inrPlain(r.credit) : '—'}</td>
        <td class="c-amt c-bal">${inrPlain(Math.abs(r.balance))}
          <span class="dr">${r.balance >= 0 ? 'Dr' : 'Cr'}</span>
        </td>
      </tr>`).join('');
  const emptyRow = `<tr class="empty"><td colspan="8">No transactions recorded for this customer.</td></tr>`;
  const balWord = amountInWords(closing);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" />
<title>Ledger \u2013 ${htmlEscape(customer.name)}</title>
<style>
  *{box-sizing:border-box}
  @page{size:A4 portrait;margin:12mm 10mm 14mm 10mm}
  html,body{margin:0;padding:0;background:#fff}
  body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;font-size:10px;line-height:1.35;color:#0f172a;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .sheet{width:190mm;margin:0 auto;padding:4mm 0}
  @media print{.sheet{width:100%;margin:0;padding:0}}
  .doc-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding-bottom:8px;border-bottom:2px solid #0f172a}
  .brand{display:flex;align-items:center;gap:9px;min-width:0}
  .brand-mark{width:34px;height:34px;flex:0 0 34px;display:grid;place-items:center;border-radius:8px;background:#0f172a;color:#fff;font-size:13px;font-weight:700}
  .brand-name{font-size:13px;font-weight:700}
  .brand-sub{font-size:9px;color:#64748b;margin-top:1px}
  .doc-title{text-align:right}
  .doc-title-main{font-size:15px;font-weight:700;text-transform:uppercase}
  .doc-title-sub{font-size:9px;color:#64748b;margin-top:2px}
  .meta{display:grid;grid-template-columns:1fr 1fr;margin-top:10px;border:1px solid #e2e8f0;border-radius:6px;overflow:hidden}
  .meta-col{padding:8px 10px}
  .meta-col+.meta-col{border-left:1px solid #e2e8f0}
  .meta-label{font-size:8px;font-weight:700;text-transform:uppercase;color:#94a3b8;margin-bottom:4px}
  .meta-name{font-size:12px;font-weight:700}
  .meta-line{font-size:9.5px;color:#475569;margin-top:1px}
  .meta-kv{display:flex;gap:6px;font-size:9.5px;margin-top:2px}
  .meta-kv .k{color:#94a3b8;min-width:62px}
  .meta-kv .v{color:#1e293b;font-weight:600;word-break:break-word}
  .summary{display:grid;grid-template-columns:repeat(4,1fr);margin-top:10px;border:1px solid #e2e8f0;border-radius:6px;overflow:hidden}
  .sum-cell{padding:7px 9px}
  .sum-cell+.sum-cell{border-left:1px solid #e2e8f0}
  .sum-label{font-size:8px;font-weight:700;text-transform:uppercase;color:#94a3b8}
  .sum-value{font-size:12px;font-weight:700;margin-top:3px;font-variant-numeric:tabular-nums}
  .sum-value.dr{color:#b91c1c}.sum-value.cr{color:#047857}.sum-value.plain{color:#0f172a}
  .table-wrap{margin-top:12px}
  table.ledger{width:100%;border-collapse:collapse;table-layout:fixed}
  table.ledger thead{display:table-header-group}
  table.ledger tr{page-break-inside:avoid}
  table.ledger th{background:#f1f5f9;border-top:1px solid #cbd5e1;border-bottom:1px solid #cbd5e1;padding:6px;font-size:8.5px;font-weight:700;text-transform:uppercase;color:#475569;text-align:left;white-space:nowrap}
  table.ledger th.c-amt{text-align:right}
  table.ledger td{padding:5px 6px;border-bottom:1px solid #eef2f7;font-size:9.5px;color:#1e293b;vertical-align:top;word-wrap:break-word}
  .c-idx{width:22px;text-align:center;color:#94a3b8}
  .c-date{width:60px;white-space:nowrap}
  .c-type{width:52px;white-space:nowrap;color:#475569}
  .c-ref{width:72px}.c-part{width:auto}
  .c-amt{width:66px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  .c-bal{font-weight:700}
  .c-bal .dr{font-size:7.5px;color:#94a3b8;margin-left:2px;font-weight:600}
  tbody tr:nth-child(even) td{background:#fafbfc}
  tr.empty td{text-align:center;color:#94a3b8;padding:22px 6px;font-style:italic}
  tfoot td{border-top:2px solid #0f172a;padding:6px;font-size:10px;font-weight:700;background:#f8fafc}
  tfoot td.c-amt{text-align:right;font-variant-numeric:tabular-nums}
  .closing{margin-top:10px;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc}
  .closing .label{font-size:9px;font-weight:700;text-transform:uppercase;color:#475569}
  .closing .words{font-size:9px;color:#64748b;margin-top:3px}
  .closing .value{font-size:14px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
  .closing .value.dr{color:#b91c1c}.closing .value.cr{color:#047857}
  .doc-foot{margin-top:16px;padding-top:8px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;gap:12px;font-size:8px;color:#94a3b8}
  .sign{margin-top:26px;text-align:right;font-size:9px;color:#475569}
  .sign-line{display:inline-block;min-width:150px;padding-top:4px;border-top:1px solid #94a3b8;text-align:center}
</style></head><body><div class="sheet">
  <header class="doc-head">
    <div class="brand"><div class="brand-mark">${htmlEscape(companyName.slice(0, 2).toUpperCase())}</div>
      <div><div class="brand-name">${htmlEscape(companyName)}</div>
      ${branchName ? `<div class="brand-sub">${htmlEscape(branchName)}</div>` : ''}</div></div>
    <div class="doc-title"><div class="doc-title-main">Customer Ledger</div>
      <div class="doc-title-sub">Statement of Account</div>
      <div class="doc-title-sub">As on ${htmlEscape(todayLabel())}</div></div>
  </header>
  <section class="meta">
    <div class="meta-col"><div class="meta-label">Account holder</div>
      <div class="meta-name">${htmlEscape(customer.name)}</div>
      ${addressLines.length ? addressLines.map((l) => `<div class="meta-line">${htmlEscape(l)}</div>`).join('') : '<div class="meta-line">Address not provided</div>'}</div>
    <div class="meta-col"><div class="meta-label">Account details</div>
      <div class="meta-kv"><span class="k">Account ID</span><span class="v">#${htmlEscape(customer.id)}</span></div>
      ${customer.type ? `<div class="meta-kv"><span class="k">Type</span><span class="v" style="text-transform:capitalize">${htmlEscape(customer.type)}</span></div>` : ''}
      ${customer.contact_person ? `<div class="meta-kv"><span class="k">Contact</span><span class="v">${htmlEscape(customer.contact_person)}</span></div>` : ''}
      ${customer.contact_no ? `<div class="meta-kv"><span class="k">Phone</span><span class="v">${htmlEscape(customer.contact_no)}</span></div>` : ''}
      ${customer.email ? `<div class="meta-kv"><span class="k">Email</span><span class="v">${htmlEscape(customer.email)}</span></div>` : ''}
      ${customer.gst_number ? `<div class="meta-kv"><span class="k">GSTIN</span><span class="v">${htmlEscape(customer.gst_number)}</span></div>` : ''}
      ${customer.pan ? `<div class="meta-kv"><span class="k">PAN</span><span class="v">${htmlEscape(customer.pan)}</span></div>` : ''}
    </div></section>
  <section class="summary">
    <div class="sum-cell"><div class="sum-label">Opening balance</div><div class="sum-value plain">${inrMoney(opening)}</div></div>
    <div class="sum-cell"><div class="sum-label">Total debit</div><div class="sum-value plain">${inrMoney(totalDebit)}</div></div>
    <div class="sum-cell"><div class="sum-label">Total credit</div><div class="sum-value plain">${inrMoney(totalCredit)}</div></div>
    <div class="sum-cell"><div class="sum-label">Closing balance</div>
      <div class="sum-value ${closing > 0 ? 'dr' : closing < 0 ? 'cr' : 'plain'}">${inrMoney(Math.abs(closing))} ${closing >= 0 ? 'Dr' : 'Cr'}</div></div>
  </section>
  <div class="table-wrap"><table class="ledger">
    <colgroup><col style="width:22px" /><col style="width:60px" /><col style="width:52px" /><col style="width:72px" /><col /><col style="width:66px" /><col style="width:66px" /><col style="width:72px" /></colgroup>
    <thead><tr><th class="c-idx">#</th><th>Date</th><th>Type</th><th>Voucher</th><th>Particulars</th><th class="c-amt">Debit</th><th class="c-amt">Credit</th><th class="c-amt">Balance</th></tr></thead>
    <tbody>
      <tr><td class="c-idx">0</td><td class="c-date">—</td><td class="c-type">Opening</td><td class="c-ref">—</td><td class="c-part">Opening Balance</td><td class="c-amt">—</td><td class="c-amt">—</td>
        <td class="c-amt c-bal">${inrPlain(Math.abs(opening))}<span class="dr">${opening >= 0 ? 'Dr' : 'Cr'}</span></td></tr>
      ${rows.length ? bodyRows : emptyRow}
    </tbody>
    <tfoot><tr><td colspan="5">Total</td><td class="c-amt">${inrPlain(totalDebit)}</td><td class="c-amt">${inrPlain(totalCredit)}</td><td class="c-amt">${inrPlain(Math.abs(closing))}</td></tr></tfoot>
  </table></div>
  <section class="closing"><div><div class="label">Closing balance</div><div class="words">${htmlEscape(balWord)}</div></div>
    <div class="value ${closing > 0 ? 'dr' : closing < 0 ? 'cr' : ''}">${inrMoney(Math.abs(closing))} ${closing >= 0 ? 'Dr' : 'Cr'}</div></section>
  <div class="sign"><span class="sign-line">Authorised Signatory</span></div>
  <footer class="doc-foot">
    <span>Generated on ${htmlEscape(todayLabel())} · Computer-generated statement.</span>
    <span>${htmlEscape(companyName)}${branchName ? ` · ${htmlEscape(branchName)}` : ''}</span>
  </footer>
</div></body></html>`;
}

function printLedgerHtml(html: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('title', 'Ledger print frame');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;opacity:0;pointer-events:none';
  document.body.appendChild(frame);
  let printed = false;
  const run = () => {
    if (printed) return;
    printed = true;
    const win = frame.contentWindow;
    if (win) { try { win.focus(); win.print(); } catch { /* */ } }
    window.setTimeout(() => { if (frame.parentNode) frame.remove(); }, 60_000);
  };
  const doc = frame.contentDocument;
  if (!doc) { frame.remove(); return; }
  doc.open(); doc.write(html); doc.close();
  if (doc.readyState === 'complete') window.setTimeout(run, 350);
  else frame.onload = () => window.setTimeout(run, 350);
  window.setTimeout(run, 1500);
}

/* ── Cache hook ── */

interface CacheEntry<T> { data: T; timestamp: number }
const cache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<any>>();

function useApiCache<T>(key: string, fetcher: () => Promise<T>, enabled = true, ttlMs = CACHE_TTL_MS) {
  const [data, setData] = useState<T | null>(() => {
    const entry = cache.get(key);
    if (entry && Date.now() - entry.timestamp < ttlMs) {
      return entry.data as T;
    }
    return null;
  });
  const [loading, setLoading] = useState(() => {
    if (!enabled) return false;
    const entry = cache.get(key);
    return !(entry && Date.now() - entry.timestamp < ttlMs);
  });
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const fetcherRef = useRef(fetcher);

  useEffect(() => { fetcherRef.current = fetcher; }, [fetcher]);

  const fetchData = useCallback(async (skipCache = false) => {
    if (!enabled) {
      setLoading(false);
      return;
    }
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
      let promise = inFlightRequests.get(key);
      if (!promise || skipCache) {
        promise = fetcherRef.current().finally(() => {
          inFlightRequests.delete(key);
        });
        inFlightRequests.set(key, promise);
      }
      const res = await promise;
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      const result = Array.isArray(res) ? (res as T) : ((res as { data?: T })?.data ?? ([] as unknown as T));
      cache.set(key, { data: result, timestamp: Date.now() });
      setData(result);
    } catch (err) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setError(getErrorMessage(err, 'Failed to load'));
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) setLoading(false);
    }
  }, [key, enabled, ttlMs]);

  useEffect(() => {
    mountedRef.current = true;
    if (enabled) void fetchData();
    return () => { mountedRef.current = false; requestIdRef.current += 1; };
  }, [fetchData, enabled]);

  const refresh = useCallback(() => { cache.delete(key); return fetchData(true); }, [fetchData, key]);
  return { data, loading, error, refresh };
}

/* ── Presentation ── */

function TableHeadLabel({ children, align = 'left' }: { children: React.ReactNode; align?: 'left' | 'right' }) {
  return (
    <span className={`inline-flex items-center gap-1 ${align === 'right' ? 'justify-end' : ''} ${TABLE_HEAD_CLASS}`}>
      {children}
    </span>
  );
}

const STATUS_MAP: Record<string, { label: string; className: string }> = {
  paid:      { label: 'Paid',       className: 'border-emerald-200/70 bg-emerald-50 text-emerald-700' },
  partial:   { label: 'Partial',    className: 'border-sky-200/70 bg-sky-50 text-sky-700' },
  unpaid:    { label: 'Unpaid',     className: 'border-amber-200/70 bg-amber-50 text-amber-700' },
  overdue:   { label: 'Overdue',    className: 'border-red-200/70 bg-red-50 text-red-700' },
  pending:   { label: 'Pending',    className: 'border-amber-200/70 bg-amber-50 text-amber-700' },
  confirmed: { label: 'Confirmed',  className: 'border-sky-200/70 bg-sky-50 text-sky-700' },
  shipped:   { label: 'Shipped',    className: 'border-violet-200/70 bg-violet-50 text-violet-700' },
  delivered: { label: 'Delivered',  className: 'border-emerald-200/70 bg-emerald-50 text-emerald-700' },
  completed: { label: 'Completed',  className: 'border-emerald-200/70 bg-emerald-50 text-emerald-700' },
  draft:     { label: 'Draft',      className: 'border-slate-200 bg-slate-50 text-slate-600' },
  issued:    { label: 'Issued',     className: 'border-indigo-200/70 bg-indigo-50 text-indigo-700' },
  failed:    { label: 'Failed',     className: 'border-red-200/70 bg-red-50 text-red-700' },
};

const StatusPill = memo(function StatusPill({ status }: { status?: string | null }) {
  const value = String(status ?? '').toLowerCase();
  const { label, className } = STATUS_MAP[value] ?? { label: status || '—', className: 'border-slate-200 bg-slate-50 text-slate-600' };
  return <Badge variant="outline" className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${className}`}>{label}</Badge>;
});

const StatCardSkeleton = memo(() => (
  <div className="flex min-h-[88px] items-start justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
    <div className="min-w-0 flex-1 space-y-2">
      <div className="h-3 w-20 animate-pulse rounded bg-slate-200" />
      <div className="h-7 w-24 animate-pulse rounded bg-slate-200" />
    </div>
    <div className="h-10 w-10 shrink-0 animate-pulse rounded-xl bg-slate-100" />
  </div>
));
StatCardSkeleton.displayName = 'StatCardSkeleton';

type Accent = 'indigo' | 'emerald' | 'rose' | 'amber' | 'violet' | 'teal' | 'sky';
const ACCENTS: Record<Accent, { bg: string; icon: string; ring: string }> = {
  indigo:  { bg: 'bg-indigo-50',  icon: 'text-indigo-600',  ring: 'ring-indigo-500/10' },
  emerald: { bg: 'bg-emerald-50', icon: 'text-emerald-600', ring: 'ring-emerald-500/10' },
  rose:    { bg: 'bg-rose-50',    icon: 'text-rose-600',    ring: 'ring-rose-500/10' },
  amber:   { bg: 'bg-amber-50',   icon: 'text-amber-600',   ring: 'ring-amber-500/10' },
  violet:  { bg: 'bg-violet-50',  icon: 'text-violet-600',  ring: 'ring-violet-500/10' },
  teal:    { bg: 'bg-teal-50',    icon: 'text-teal-600',    ring: 'ring-teal-500/10' },
  sky:     { bg: 'bg-sky-50',     icon: 'text-sky-600',     ring: 'ring-sky-500/10' },
};

const StatCard = memo(function StatCard({
  icon: Icon, label, value, accent = 'indigo', prefix,
}: { icon: React.ElementType; label: string; value: string | number; accent?: Accent; prefix?: string }) {
  const s = ACCENTS[accent];
  return (
    <div className="group relative min-h-[88px] overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300/80 hover:shadow-[0_8px_24px_-12px_rgba(15,23,42,0.15)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-600">{label}</p>
          <p className="mt-2 truncate text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{prefix}{value}</p>
        </div>
        <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${s.bg} ring-1 ${s.ring}`}>
          <Icon size={18} className={s.icon} />
        </div>
      </div>
    </div>
  );
});

/* ── Action menu ── */

const MENU_WIDTH = 210, MENU_HEIGHT = 200, MENU_MARGIN = 8;

interface ActionDropdownPermissions {
  canEdit: boolean; canDelete: boolean;
  canViewLedger: boolean; canPrintLedger: boolean;
}

const ActionDropdown = memo(function ActionDropdown({
  customer, onEdit, onLedger, onLedgerA4, onDelete, onCustomer360, ledgerLoading, permissions,
}: {
  onCustomer360?: (c: Customer) => void; customer: Customer;
  onEdit: (c: Customer) => void; onLedger: (c: Customer) => void;
  onLedgerA4: (c: Customer) => void; onDelete: (c: Customer) => void;
  ledgerLoading?: boolean; permissions: ActionDropdownPermissions;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const hasAnyAction = permissions.canEdit || permissions.canDelete || permissions.canViewLedger || permissions.canPrintLedger;

  const toggle = useCallback(() => {
    if (isOpen) { setIsOpen(false); return; }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) {
      const left = Math.min(Math.max(MENU_MARGIN, rect.right - MENU_WIDTH), window.innerWidth - MENU_WIDTH - MENU_MARGIN);
      const top = rect.bottom + MENU_HEIGHT <= window.innerHeight - MENU_MARGIN ? rect.bottom + 4 : Math.max(MENU_MARGIN, rect.top - MENU_HEIGHT - 4);
      setMenuStyle({ position: 'fixed', left, top, width: MENU_WIDTH, zIndex: 9999 });
    }
    setIsOpen(true);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handler = (event: MouseEvent) => {
      const t = event.target as Node;
      if (buttonRef.current && !buttonRef.current.contains(t) && menuRef.current && !menuRef.current.contains(t)) setIsOpen(false);
    };
    const onS = () => setIsOpen(false);
    document.addEventListener('mousedown', handler);
    window.addEventListener('resize', onS);
    window.addEventListener('scroll', onS, true);
    return () => {
      document.removeEventListener('mousedown', handler);
      window.removeEventListener('resize', onS);
      window.removeEventListener('scroll', onS, true);
    };
  }, [isOpen]);

  if (!hasAnyAction) return null;
  const showLedgerGroup = permissions.canViewLedger || permissions.canPrintLedger;

  return (
    <>
      <button ref={buttonRef} type="button" onClick={(e) => { e.stopPropagation(); toggle(); }}
        className={`grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 ${isOpen ? 'bg-slate-100 text-slate-700' : ''}`}
        title="Actions" aria-haspopup="menu" aria-expanded={isOpen}>
        <FiMoreVertical size={16} />
      </button>
      {isOpen && createPortal(
        <div ref={menuRef} role="menu" style={menuStyle} onClick={(e) => e.stopPropagation()}
          className="animate-fadeIn overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl shadow-slate-900/10">
          {onCustomer360 && (
            <button type="button" role="menuitem" onClick={() => { setIsOpen(false); onCustomer360(customer); }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-indigo-600 transition hover:bg-indigo-50">
              <FiActivity size={14} className="text-indigo-600" /> Customer 360°
            </button>
          )}
          {permissions.canEdit && (
            <button type="button" role="menuitem" onClick={() => { setIsOpen(false); onEdit(customer); }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-50">
              <FiEdit size={14} className="text-indigo-500" /> Edit
            </button>
          )}
          {permissions.canViewLedger && (
            <button type="button" role="menuitem" onClick={() => { setIsOpen(false); onLedger(customer); }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-50">
              <FiBookOpen size={14} className="text-emerald-500" /> Ledger
            </button>
          )}
          {permissions.canPrintLedger && (
            <button type="button" role="menuitem" disabled={ledgerLoading}
              onClick={() => { if (ledgerLoading) return; setIsOpen(false); onLedgerA4(customer); }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60">
              <FiPrinter size={14} className="text-sky-500" />
              {ledgerLoading ? 'Preparing…' : 'Ledger (A4)'}
            </button>
          )}
          {showLedgerGroup && permissions.canDelete && <div className="my-1 border-t border-slate-100" />}
          {permissions.canDelete && (
            <button type="button" role="menuitem" onClick={() => { setIsOpen(false); onDelete(customer); }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-red-600 transition hover:bg-red-50">
              <FiTrash2 size={14} /> Delete
            </button>
          )}
        </div>,
        document.body,
      )}
    </>
  );
});

/* ── Form field ── */

interface FormTextFieldProps {
  label: string; field: string;
  type?: 'text' | 'number' | 'email' | 'tel';
  required?: boolean;
  value: string | number;
  hasError?: boolean;
  onChange: (field: string, value: string) => void;
  placeholder?: string;
  min?: number; max?: number;
  minLength?: number; maxLength?: number;
  pattern?: string;
  inputMode?: 'text' | 'numeric' | 'decimal' | 'tel' | 'email';
  disabled?: boolean;
  hint?: string;
}

const FormTextField = memo(function FormTextField({
  label, field, type = 'text', required = false, value, hasError = false,
  onChange, placeholder, min, max, minLength, maxLength,
  pattern, inputMode, disabled = false, hint,
}: FormTextFieldProps) {
  const id = `field-${field}`;
  const stateClass = hasError
    ? 'border-rose-300 ring-2 ring-rose-200'
    : 'border-slate-200 text-slate-700 hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10';
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      <input id={id} type={type} value={value as string | number}
        onChange={(e) => onChange(field, e.target.value)}
        disabled={disabled}
        className={`h-10 w-full min-w-0 rounded-xl border bg-white px-3.5 text-sm shadow-sm outline-none transition disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ${stateClass}`}
        placeholder={placeholder ?? `Enter ${label}`}
        step={type === 'number' ? '0.01' : undefined}
        min={min}
        max={max}
        minLength={minLength}
        maxLength={maxLength}
        pattern={pattern}
        inputMode={inputMode ?? (type === 'number' ? 'decimal' : undefined)}
      />
      {hint && <p className="mt-1 text-[10px] text-slate-400">{hint}</p>}
    </div>
  );
});

function EmptyTab({ icon: Icon, title, subtitle }: { icon: React.ElementType; title: string; subtitle: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 py-10 text-center">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-white ring-1 ring-slate-200/70">
        <Icon className="h-5 w-5 text-slate-400" />
      </div>
      <p className="mt-3 text-sm font-semibold text-slate-800">{title}</p>
      <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
    </div>
  );
}

const createEmptyForm = (): CustomerFormData => ({
  name: '', type: 'customer', company_type: '', email: '', contact_no: '', contact_person: '',
  gst_number: '', registration_type: '', pan: '',
  billing_street: '', billing_landmark: '', billing_city: DEFAULT_DISTRICT, billing_state: DEFAULT_STATE,
  billing_country: 'India', billing_pincode: '',
  shipping_street: '', shipping_landmark: '', shipping_city: DEFAULT_DISTRICT, shipping_state: DEFAULT_STATE,
  shipping_country: 'India', shipping_pincode: '',
  eway_bill_distance: '', group_id: '', opening_balance: '', credit_limit: '',
  due_days: '', outstanding_amount: '', fax: '', website: '', note: '', license_no: '',
  custom_field_1: '', custom_field_2: '', is_active: true,
  company_id: '', branch_id: '', same_as_billing: true,
});

/* ── Page ── */

export function CustomersPage() {
  const navigate = useNavigate();
  const { showSuccess, showError } = useNotification();
  const { can, isSuperAdmin } = usePermission();
  const loadingUser = useAuthStore((s) => s.loadingUser);
  const hasUser = useAuthStore((s) => Boolean(s.user));

  /* RBAC */
  const canViewCustomers    = isSuperAdmin || can('view customers');
  const canCreateCustomer   = isSuperAdmin || can('create customers');
  const canEditCustomer     = isSuperAdmin || can('edit customers');
  const canDeleteCustomer   = isSuperAdmin || can('delete customers');
  const canImportCustomers  = isSuperAdmin || can('import customers');
  const canExportCustomers  = isSuperAdmin || can('export customers');
  const canViewLedger       = isSuperAdmin || can('view customer ledger') || can('view customers');
  const canPrintLedger      = isSuperAdmin || can('print customer ledger') || can('view customer ledger');
  const canManageGroups     = isSuperAdmin || can('manage customer groups') || can('create customers');
  const canBulkUpdateType   = isSuperAdmin || can('edit customers');
  const canBulkDelete       = isSuperAdmin || can('delete customers');
  const canAutoFillGst      = isSuperAdmin || can('create customers') || can('edit customers');

  /* Filters state */
  const [filterType, setFilterType] = useState('all');
  const [filterCompany, setFilterCompany] = useState('all');
  const [filterBranch, setFilterBranch] = useState('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('today');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  // Auto-hide: read from localStorage (defaults to false if missing)
  const [filtersOpen, setFiltersOpen] = useState<boolean>(() => {
    try {
      const raw = window.localStorage.getItem(FILTERS_OPEN_KEY);
      if (raw === '1') return true;
      if (raw === '0') return false;
    } catch { /* */ }
    return false;
  });
  useEffect(() => {
    try { window.localStorage.setItem(FILTERS_OPEN_KEY, filtersOpen ? '1' : '0'); } catch { /* */ }
  }, [filtersOpen]);

  /* Search */
  const [searchParams] = useSearchParams();
  const initialSearch = searchParams.get('search') || '';
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch.trim().toLowerCase());

  /* Pagination */
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);

  /* Form */
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formData, setFormData] = useState<CustomerFormData>(createEmptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, boolean>>({});

  /* Selection */
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  /* Group modal */
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [addingGroup, setAddingGroup] = useState(false);

  /* Import */
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importStep, setImportStep] = useState<'select' | 'preview' | 'result'>('select');
  const [importLoading, setImportLoading] = useState(false);
  const [duplicateAction, setDuplicateAction] = useState<DuplicateAction>('skip');
  const [importPreview, setImportPreview] = useState<ImportPreviewRow[]>([]);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const [importErrors, setImportErrors] = useState<ImportError[]>([]);
  const [importResultMessage, setImportResultMessage] = useState('');
  const [importSuccess, setImportSuccess] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* Detail */
  const [quickViewCustomer, setQuickViewCustomer] = useState<Customer | null>(null);
  const [customer360Id, setCustomer360Id] = useState<number | null>(null);
  const [viewingCustomer, setViewingCustomer] = useState<Customer | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [detailLoading, setDetailLoading] = useState(false);
  const [customerInvoices, setCustomerInvoices] = useState<InvoiceSummaryRow[]>([]);
  const [customerPayments, setCustomerPayments] = useState<PaymentRow[]>([]);
  const [customerOrders, setCustomerOrders] = useState<OrderSummaryRow[]>([]);
  const detailRequestRef = useRef(0);

  /* Misc */
  const [ledgerLoadingId, setLedgerLoadingId] = useState<number | null>(null);
  const [hiddenOutstandingIds, setHiddenOutstandingIds] = useState<Set<number>>(new Set());
  const [lookingUp, setLookingUp] = useState(false);

  const { data: customers, loading: custLoading, error: custError, refresh: refreshCustomers } =
    useApiCache<Customer[]>('customers', () => apiClient.getCustomers(), true);
  const { data: companies } = useApiCache<Company[]>('companies', () => apiClient.getCompanies(), filtersOpen || isPanelOpen);
  const { data: branches } = useApiCache<Branch[]>('branches', () => apiClient.getBranches(), filtersOpen || isPanelOpen);
  const { data: customerGroups, refresh: refreshGroups } = useApiCache<CustomerGroup[]>(
    'customerGroups', () => apiClient.getCustomerGroups(), isPanelOpen,
  );

  useEffect(() => {
    const t = window.setTimeout(() => setSearch(searchInput.trim().toLowerCase()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const dateRange = useMemo(
    () => dateRangeFromPreset(datePreset, customFrom, customTo),
    [datePreset, customFrom, customTo],
  );

  useEffect(() => {
    setPage(1);
  }, [search, filterType, filterCompany, filterBranch, dateRange, pageSize]);
  useEffect(() => {
    setSelectedIds([]);
  }, [search, filterType, filterCompany, filterBranch, dateRange, pageSize]);

  /* Filtered customers — includes date filter */
  const filteredCustomers = useMemo(() => {
    if (!customers) return [];
    let list = customers;

    if (search) {
      list = list.filter((c) => {
        const haystack = [
          c.name, c.email, c.contact_no, c.contact_person,
          c.gst_number, c.pan, c.billing_city, c.billing_state,
        ].filter(Boolean).join(' ').toLowerCase();
        return haystack.includes(search);
      });
    }
    if (filterType !== 'all') list = list.filter((c) => c.type === filterType);
    if (filterCompany !== 'all') {
      const cid = Number.parseInt(filterCompany, 10);
      if (!Number.isNaN(cid)) list = list.filter((c) => c.company_id === cid);
    }
    if (filterBranch !== 'all') {
      const bid = Number.parseInt(filterBranch, 10);
      if (!Number.isNaN(bid)) list = list.filter((c) => c.branch_id === bid);
    }
    if (dateRange.from || dateRange.to) {
      list = list.filter((c) => {
        const raw = c.created_at || c.updated_at;
        if (!raw) return true;
        const d = String(raw).slice(0, 10);
        if (dateRange.from && d < dateRange.from) return false;
        if (dateRange.to && d > dateRange.to) return false;
        return true;
      });
    }
    return list;
  }, [customers, search, filterType, filterCompany, filterBranch, dateRange]);

  const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedCustomers = useMemo(
    () => filteredCustomers.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredCustomers, safePage, pageSize],
  );

  useEffect(() => { if (page > totalPages) setPage(totalPages); }, [page, totalPages]);

  const summary = useMemo(() => {
    const list = customers ?? [];
    const byType = (t: CustomerType) => list.filter((c) => c.type === t);
    const sum = (rows: Customer[]) => rows.reduce((a, c) => a + getOutstanding(c), 0);
    const customerList = byType('customer'), dealerList = byType('dealer'), distributorList = byType('distributor');
    return {
      total: list.length,
      customersCount: customerList.length,
      dealers: dealerList.length,
      distributors: distributorList.length,
      totalOutstanding: sum(list),
      outstandingCustomers: sum(customerList),
      outstandingDealers: sum(dealerList),
      outstandingDistributors: sum(distributorList),
    };
  }, [customers]);

  const activeFilterCount = useMemo(
    () =>
      [filterType, filterCompany, filterBranch].filter((v) => v !== 'all').length +
      (datePreset !== 'all' ? 1 : 0),
    [filterType, filterCompany, filterBranch, datePreset],
  );

  const showReset = activeFilterCount > 0 || searchInput.trim() !== '';

  const clearFilters = useCallback(() => {
    setFilterType('all'); setFilterCompany('all'); setFilterBranch('all');
    setDatePreset('all'); setCustomFrom(''); setCustomTo('');
    setSearchInput(''); setSearch('');
    setPage(1); setSelectedIds([]);
  }, []);

  const allSelected = useMemo(
    () => paginatedCustomers.length > 0 && paginatedCustomers.every((c) => selectedIds.includes(c.id)),
    [paginatedCustomers, selectedIds],
  );
  const toggleSelectAll = useCallback(() => {
    const ids = paginatedCustomers.map((c) => c.id);
    if (!ids.length) return;
    if (allSelected) setSelectedIds((cur) => cur.filter((id) => !ids.includes(id)));
    else setSelectedIds((cur) => Array.from(new Set([...cur, ...ids])));
  }, [allSelected, paginatedCustomers]);
  const toggleSelected = useCallback((id: number) => {
    setSelectedIds((cur) => cur.includes(id) ? cur.filter((v) => v !== id) : [...cur, id]);
  }, []);

  const filteredBranchesForm = useMemo(() => {
    if (!formData.company_id || !branches) return [];
    const cid = Number.parseInt(String(formData.company_id), 10);
    return Number.isNaN(cid) ? [] : branches.filter((b) => b.company_id === cid);
  }, [formData.company_id, branches]);

  const filteredBranchesFilter = useMemo(() => {
    if (filterCompany !== 'all' && branches) {
      const cid = Number.parseInt(filterCompany, 10);
      if (!Number.isNaN(cid)) return branches.filter((b) => b.company_id === cid);
    }
    return branches ?? [];
  }, [filterCompany, branches]);

  const handleViewCustomer = useCallback(async (customer: Customer) => {
    if (!canViewCustomers) return;
    const reqId = ++detailRequestRef.current;
    setViewingCustomer(customer); setDetailTab('overview');
    setCustomerInvoices([]); setCustomerPayments([]); setCustomerOrders([]);
    setDetailLoading(true);
    try {
      const [invRes, payRes, ordRes] = await Promise.allSettled([
        apiClient.request('GET', `/invoices?customer_id=${customer.id}&per_page=${RELATED_LIMIT}`),
        apiClient.request('GET', `/payments?customer_id=${customer.id}&per_page=${RELATED_LIMIT}`),
        apiClient.request('GET', `/orders?customer_id=${customer.id}&per_page=${RELATED_LIMIT}`),
      ]);
      if (reqId !== detailRequestRef.current) return;
      if (invRes.status === 'fulfilled') {
        const raw = unwrapList<InvoiceSummaryRow>(invRes.value) as unknown as Record<string, unknown>[];
        setCustomerInvoices(filterByOwnership(raw, customer.id) as unknown as InvoiceSummaryRow[]);
      }
      if (payRes.status === 'fulfilled') {
        const raw = unwrapList<PaymentRow>(payRes.value) as unknown as Record<string, unknown>[];
        setCustomerPayments(filterByOwnership(raw, customer.id) as unknown as PaymentRow[]);
      }
      if (ordRes.status === 'fulfilled') {
        const raw = unwrapList<OrderSummaryRow>(ordRes.value) as unknown as Record<string, unknown>[];
        setCustomerOrders(filterByOwnership(raw, customer.id) as unknown as OrderSummaryRow[]);
      }
    } finally {
      if (reqId === detailRequestRef.current) setDetailLoading(false);
    }
  }, [canViewCustomers]);

  const closeDetailView = useCallback(() => {
    detailRequestRef.current += 1;
    setViewingCustomer(null);
  }, []);

  const activityEntries = useMemo<ActivityEntry[]>(() => {
    const out: ActivityEntry[] = [];
    customerInvoices.forEach((inv) => out.push({
      id: `inv-${inv.id}`, type: 'invoice',
      title: `Invoice ${inv.invoice_no ?? `#${inv.id}`}`,
      subtitle: inv.payment_status || inv.status || 'Invoice',
      amount: safeNum(inv.total_amount),
      date: (inv.invoice_date as string) || '',
      status: (inv.status as string) || undefined,
    }));
    customerPayments.forEach((pay) => out.push({
      id: `pay-${pay.id}`, type: 'payment',
      title: `Payment ${pay.reference_no ?? `#${pay.id}`}`,
      subtitle: `${pay.payment_direction ?? 'inward'} · ${pay.payment_method ?? '—'}`,
      amount: safeNum(pay.amount),
      date: (pay.transaction_date as string) || '',
      status: (pay.status as string) || undefined,
    }));
    customerOrders.forEach((ord) => out.push({
      id: `ord-${ord.id}`, type: 'order',
      title: `Order ${ord.order_no ?? `#${ord.id}`}`,
      subtitle: `${ord.source ?? 'order'} · ${ord.status ?? '—'}`,
      amount: safeNum(ord.total_amount),
      date: (ord.created_at as string) || (ord.delivery_date as string) || '',
      status: (ord.status as string) || undefined,
    }));
    return out.sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 20);
  }, [customerInvoices, customerPayments, customerOrders]);

  const handleGstChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((p) => ({
      ...p,
      gst_number: upperOnly(alnumUpper(clampStr(e.target.value, LIMITS.gstinLength))),
    }));
  }, []);

  const handleAutoFill = useCallback(async () => {
    if (!canAutoFillGst) {
      showError('Permission denied', 'You do not have permission to auto-fill GST details.');
      return;
    }
    const gst = formData.gst_number.trim();
    if (!gst || gst.length < 10) {
      showError('Invalid GSTIN', 'Please enter a valid GSTIN (min 10 characters).');
      return;
    }
    setLookingUp(true);
    try {
      const data = (await apiClient.lookupGst(gst)) as GstLookupResult | null;
      if (data) {
        setFormData((p) => ({
          ...p,
          name: clampStr(data.company_name || p.name, LIMITS.nameMax),
          billing_street: clampStr(data.billing_street || p.billing_street, LIMITS.addressMax),
          billing_city: clampStr(data.billing_city || p.billing_city, LIMITS.cityMax),
          billing_state: clampStr(data.billing_state || p.billing_state, LIMITS.stateMax),
          billing_pincode: clampStr(data.billing_pincode || p.billing_pincode, LIMITS.pincodeMax),
          billing_country: data.billing_country || p.billing_country,
          registration_type: data.registration_type || p.registration_type,
          pan: upperOnly(clampStr(data.pan || p.pan, LIMITS.panLength)),
        }));
        showSuccess('GSTIN details auto-filled');
      } else {
        showError('Not found', 'Unable to fetch GSTIN details. Check the number and try again.');
      }
    } catch (err) {
      showError('Lookup failed', getErrorMessage(err, 'Unable to fetch GSTIN details.'));
    } finally { setLookingUp(false); }
  }, [formData.gst_number, canAutoFillGst, showSuccess, showError]);

  const handleSameAsBillingToggle = useCallback((checked: boolean) => {
    setFormData((p) => ({
      ...p, same_as_billing: checked,
      ...(checked ? {
        shipping_street: p.billing_street, shipping_landmark: p.billing_landmark,
        shipping_city: p.billing_city, shipping_state: p.billing_state,
        shipping_country: p.billing_country, shipping_pincode: p.billing_pincode,
      } : {}),
    }));
  }, []);

  const handleFieldChange = useCallback((field: string, value: string) => {
    setFormData((p) => ({ ...p, [field]: value } as CustomerFormData));
  }, []);

  const handleAddGroup = useCallback(async () => {
    if (!canManageGroups) {
      showError('Permission denied', 'You do not have permission to manage customer groups.');
      return;
    }
    const name = newGroupName.trim();
    if (!name) return;
    if (name.length > LIMITS.groupNameMax) {
      showError('Invalid name', `Group name max ${LIMITS.groupNameMax} characters.`);
      return;
    }
    setAddingGroup(true);
    try {
      await apiClient.createCustomerGroup({ name });
      refreshGroups();
      showSuccess('Group added', `${name} created.`);
      setNewGroupName(''); setShowGroupModal(false);
    } catch (err) {
      showError('Failed to add group', getErrorMessage(err, 'Failed to add group.'));
    } finally { setAddingGroup(false); }
  }, [newGroupName, refreshGroups, canManageGroups, showSuccess, showError]);

  const handleBulkDelete = useCallback(async () => {
    if (!canBulkDelete) {
      showError('Permission denied', 'You do not have permission to delete customers.');
      return;
    }
    if (!selectedIds.length) return;
    if (!window.confirm(`Delete ${selectedIds.length} customer(s)?`)) return;
    try {
      await Promise.all(selectedIds.map((id) => apiClient.deleteCustomer(id)));
      showSuccess('Bulk delete', `${selectedIds.length} deleted.`);
      safeLog({ module: 'Customers', action: 'Bulk delete', status: 'success', message: `Deleted ${selectedIds.length}` });
      setSelectedIds([]); refreshCustomers();
    } catch (err) {
      showError('Bulk delete failed', getErrorMessage(err, 'Bulk delete failed.'));
    }
  }, [selectedIds, refreshCustomers, canBulkDelete, showSuccess, showError]);

  const handleBulkTypeChange = useCallback(async (type: CustomerType) => {
    if (!canBulkUpdateType) {
      showError('Permission denied', 'You do not have permission to change customer types.');
      return;
    }
    if (!selectedIds.length) return;
    if (!window.confirm(`Change type to "${type}" for ${selectedIds.length} record(s)?`)) return;
    try {
      await Promise.all(selectedIds.map((id) => apiClient.updateCustomer(id, { type })));
      showSuccess('Bulk update', `Type changed for ${selectedIds.length} record(s).`);
      setSelectedIds([]); refreshCustomers();
    } catch (err) {
      showError('Bulk update failed', getErrorMessage(err, 'Bulk update failed.'));
    }
  }, [selectedIds, refreshCustomers, canBulkUpdateType, showSuccess, showError]);

  const handleCreate = useCallback(() => {
    if (!canCreateCustomer) {
      showError('Permission denied', 'You do not have permission to create customers.');
      return;
    }
    setEditingId(null);
    setFormData(createEmptyForm());
    setFormErrors({});
    setIsPanelOpen(true);
  }, [canCreateCustomer, showError]);

  const handleEdit = useCallback((customer: Customer) => {
    if (!canEditCustomer) {
      showError('Permission denied', 'You do not have permission to edit customers.');
      return;
    }
    setEditingId(customer.id);
    const sameShip =
      (customer.shipping_street ?? '') === (customer.billing_street ?? '') &&
      (customer.shipping_city ?? '') === (customer.billing_city ?? '') &&
      (customer.shipping_state ?? '') === (customer.billing_state ?? '') &&
      (customer.shipping_pincode ?? '') === (customer.billing_pincode ?? '') &&
      (customer.shipping_country ?? '') === (customer.billing_country ?? '');
    setFormData({
      name: customer.name || '', type: customer.type || 'customer',
      company_type: customer.company_type || '',
      email: customer.email || '', contact_person: customer.contact_person || '',
      contact_no: customer.contact_no || '', gst_number: customer.gst_number || '',
      registration_type: customer.registration_type || '', pan: customer.pan || '',
      billing_street: customer.billing_street || '', billing_landmark: customer.billing_landmark || '',
      billing_city: customer.billing_city || '', billing_state: customer.billing_state || '',
      billing_country: customer.billing_country || 'India', billing_pincode: customer.billing_pincode || '',
      shipping_street: customer.shipping_street || '', shipping_landmark: customer.shipping_landmark || '',
      shipping_city: customer.shipping_city || '', shipping_state: customer.shipping_state || '',
      shipping_country: customer.shipping_country || 'India', shipping_pincode: customer.shipping_pincode || '',
      eway_bill_distance: customer.eway_bill_distance ?? '',
      group_id: customer.group_id ?? '',
      opening_balance: customer.opening_balance ?? '',
      credit_limit: customer.credit_limit ?? '',
      due_days: customer.due_days ?? '',
      outstanding_amount: customer.computed_outstanding ?? customer.outstanding_amount ?? '',
      fax: customer.fax || '', website: customer.website || '',
      note: customer.note || '', license_no: customer.license_no || '',
      custom_field_1: customer.custom_field_1 || '', custom_field_2: customer.custom_field_2 || '',
      is_active: customer.is_active !== false,
      company_id: customer.company_id ?? '', branch_id: customer.branch_id ?? '',
      same_as_billing: sameShip,
    });
    setFormErrors({});
    setIsPanelOpen(true);
  }, [canEditCustomer, showError]);

  const handleLedger = useCallback((customer: Customer) => {
    if (!canViewLedger) {
      showError('Permission denied', 'You do not have permission to view customer ledgers.');
      return;
    }
    navigate(`/customers/${customer.id}/ledger`);
  }, [navigate, canViewLedger, showError]);

  const handleLedgerA4 = useCallback(async (customer: Customer) => {
    if (!canPrintLedger) {
      showError('Permission denied', 'You do not have permission to print customer ledgers.');
      return;
    }
    setLedgerLoadingId(customer.id);
    try {
      const { entries, summary: serverSummary } = await fetchLedger(customer.id);
      const html = buildLedgerHtml(customer, entries, serverSummary);
      printLedgerHtml(html);
      showSuccess('Ledger ready', `A4 statement prepared for ${customer.name}.`);
      safeLog({ module: 'Customers', action: 'Ledger A4', status: 'success', message: `Generated for ${customer.name}` });
    } catch (err) {
      showError('Ledger failed', getErrorMessage(err, 'Unable to prepare ledger. Please try again.'));
      safeLog({ module: 'Customers', action: 'Ledger A4', status: 'error', message: getErrorMessage(err, 'Ledger failed') });
    } finally { setLedgerLoadingId(null); }
  }, [canPrintLedger, showSuccess, showError]);

  const handleDelete = useCallback(async (customer: Customer) => {
    if (!canDeleteCustomer) {
      showError('Permission denied', 'You do not have permission to delete customers.');
      return;
    }
    if (!window.confirm(`Delete "${customer.name}"?`)) return;
    try {
      await apiClient.deleteCustomer(customer.id);
      showSuccess('Deleted', `${customer.name} removed.`);
      safeLog({ module: 'Customers', action: 'Delete', status: 'success', message: `Deleted ${customer.name}` });
      refreshCustomers();
    } catch (err) {
      showError('Delete failed', getErrorMessage(err, 'Delete failed.'));
    }
  }, [refreshCustomers, canDeleteCustomer, showSuccess, showError]);

  /* Validation with min/max */
  const validateForm = useCallback((): boolean => {
    const errors: Record<string, boolean> = {};
    let valid = true;
    const fail = (k: string) => { errors[k] = true; valid = false; };

    const name = formData.name.trim();
    if (!name) fail('name');
    else if (name.length < LIMITS.nameMin || name.length > LIMITS.nameMax) fail('name');
    if (!formData.company_id) fail('company_id');
    if (!formData.billing_city.trim()) fail('billing_city');

    const email = formData.email.trim();
    if (email) {
      if (email.length > LIMITS.emailMax) fail('email');
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('email');
    }

    const phoneDigits = digitsOnly(formData.contact_no);
    if (formData.contact_no.trim()) {
      if (phoneDigits.length < LIMITS.phoneMin) fail('contact_no');
      else if (formData.contact_no.length > LIMITS.phoneMax) fail('contact_no');
    }

    const gst = formData.gst_number.trim();
    if (gst && gst.length !== LIMITS.gstinLength) fail('gst_number');
    const pan = formData.pan.trim();
    if (pan && pan.length !== LIMITS.panLength) fail('pan');

    // Numeric ranges
    const dueDays = coerceNumeric(formData.due_days, 0);
    if (dueDays < LIMITS.dueDaysMin || dueDays > LIMITS.dueDaysMax) fail('due_days');
    const creditLimit = coerceNumeric(formData.credit_limit, 0);
    if (creditLimit < LIMITS.creditLimitMin || creditLimit > LIMITS.creditLimitMax) fail('credit_limit');
    const opening = coerceNumeric(formData.opening_balance, 0);
    if (opening < LIMITS.openingBalanceMin || opening > LIMITS.openingBalanceMax) fail('opening_balance');
    const outstanding = coerceNumeric(formData.outstanding_amount, 0);
    if (outstanding < LIMITS.outstandingMin || outstanding > LIMITS.outstandingMax) fail('outstanding_amount');
    const eway = coerceNumeric(formData.eway_bill_distance, 0);
    if (eway < LIMITS.ewayBillMin || eway > LIMITS.ewayBillMax) fail('eway_bill_distance');

    setFormErrors(errors);
    if (!valid) showError('Validation', 'Please fix the highlighted required fields.');
    return valid;
  }, [formData, showError]);

  const handleSubmit = useCallback(async () => {
    if (editingId && !canEditCustomer) {
      showError('Permission denied', 'You do not have permission to edit customers.');
      return;
    }
    if (!editingId && !canCreateCustomer) {
      showError('Permission denied', 'You do not have permission to create customers.');
      return;
    }
    if (!validateForm()) return;

    const { same_as_billing: _x, ...rest } = formData;
    const payload = {
      ...rest,
      name: formData.name.trim(),
      email: formData.email.trim(),
      contact_no: formData.contact_no.trim(),
      company_id: formData.company_id ? Number(formData.company_id) : null,
      branch_id: formData.branch_id ? Number(formData.branch_id) : null,
      group_id: formData.group_id ? Number(formData.group_id) : null,
      eway_bill_distance: formData.eway_bill_distance === '' ? null : coerceNumeric(formData.eway_bill_distance, 0),
      opening_balance: coerceNumeric(formData.opening_balance, 0),
      credit_limit: formData.credit_limit === '' ? null : coerceNumeric(formData.credit_limit, 0),
      due_days: formData.due_days === '' ? null : coerceNumeric(formData.due_days, 0),
      outstanding_amount: coerceNumeric(formData.outstanding_amount, 0),
    };

    setSubmitting(true);
    try {
      if (editingId) {
        await apiClient.updateCustomer(editingId, payload);
        showSuccess('Updated', `${formData.name} updated.`);
        safeLog({ module: 'Customers', action: 'Update', status: 'success', message: formData.name });
      } else {
        await apiClient.createCustomer(payload);
        showSuccess('Created', `${formData.name} created.`);
        safeLog({ module: 'Customers', action: 'Create', status: 'success', message: formData.name });
      }
      setIsPanelOpen(false);
      refreshCustomers();
    } catch (err) {
      showError('Save failed', getErrorMessage(err, 'Save failed.'));
      safeLog({ module: 'Customers', action: 'Save', status: 'error', message: getErrorMessage(err, 'Save failed') });
    } finally { setSubmitting(false); }
  }, [formData, editingId, refreshCustomers, canEditCustomer, canCreateCustomer, showSuccess, showError, validateForm]);

  const handleExport = useCallback(() => {
    if (!canExportCustomers) {
      showError('Permission denied', 'You do not have permission to export customers.');
      return;
    }
    if (!filteredCustomers.length) {
      showError('Export failed', 'No customers to export.');
      return;
    }
    const headers = ['ID', 'Name', 'Type', 'Email', 'Contact No', 'Company', 'Branch', 'GST', 'City', 'State', 'Outstanding'];
    const rows = filteredCustomers.map((c) =>
      [
        c.id, escapeCsvField(c.name), escapeCsvField(c.type),
        escapeCsvField(c.email || ''), escapeCsvField(c.contact_no || ''),
        escapeCsvField(c.company?.name || ''), escapeCsvField(c.branch?.name || ''),
        escapeCsvField(c.gst_number || ''), escapeCsvField(c.billing_city || ''),
        escapeCsvField(c.billing_state || ''), getOutstanding(c).toFixed(2),
      ].join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `customers-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    showSuccess('Export', 'Data exported.');
  }, [filteredCustomers, canExportCustomers, showSuccess, showError]);

  const handleImportOpen = useCallback(() => {
    if (!canImportCustomers) {
      showError('Permission denied', 'You do not have permission to import customers.');
      return;
    }
    setIsImportOpen(true); setImportStep('select'); setImportFile(null);
    setImportPreview([]); setImportSummary(null); setImportErrors([]);
    setImportResultMessage(''); setImportSuccess(false); setDragOver(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [canImportCustomers, showError]);

  const handlePreview = useCallback(async (file: File) => {
    setImportLoading(true);
    try {
      const response = await apiClient.importCustomers(file, duplicateAction, true);
      setImportPreview(response.preview || []);
      setImportSummary({ total: response.total ?? 0, valid: response.valid ?? 0, invalid: response.invalid ?? 0 });
      setImportErrors(response.errors || []);
      setImportStep('preview');
    } catch (err) {
      showError('Preview failed', getErrorMessage(err, 'Preview failed.'));
      setImportStep('select');
    } finally { setImportLoading(false); }
  }, [duplicateAction, showError]);

  const handleFileChange = useCallback((file: File | null) => {
    if (!file) return;
    if (!canImportCustomers) {
      showError('Permission denied', 'You do not have permission to import customers.');
      return;
    }
    const ext = file.name.split('.').pop()?.toLowerCase();
    const okTypes = ['text/csv', 'application/vnd.ms-excel', 'application/octet-stream'];
    if (!okTypes.includes(file.type) && ext !== 'csv') { showError('Invalid file', 'Please select a CSV file.'); return; }
    if (file.size > MAX_IMPORT_FILE_BYTES) { showError('File too large', 'Maximum size is 10MB.'); return; }
    setImportFile(file); void handlePreview(file);
  }, [handlePreview, canImportCustomers, showError]);

  const handleDrop = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault(); setDragOver(false);
    if (e.dataTransfer.files.length) handleFileChange(e.dataTransfer.files[0]);
  }, [handleFileChange]);
  const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => { e.preventDefault(); setDragOver(true); }, []);
  const handleDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => { e.preventDefault(); setDragOver(false); }, []);

  const handleImport = useCallback(async () => {
    if (!canImportCustomers) {
      showError('Permission denied', 'You do not have permission to import customers.');
      return;
    }
    if (!importFile) return;
    setImportLoading(true);
    try {
      const response = await apiClient.importCustomers(importFile, duplicateAction, false);
      const sum: ImportSummary = response.summary ?? { total: 0, valid: 0, invalid: 0 };
      setImportSummary(sum);
      setImportErrors(response.errors || []);
      setImportResultMessage(response.message || '');
      setImportSuccess(Boolean(response.success));
      setImportStep('result');
      if (response.success) {
        showSuccess('Import completed', response.message || 'Import completed.');
        refreshCustomers();
      } else {
        showError('Import failed', response.message || 'Please check errors.');
      }
    } catch (err) {
      showError('Import failed', getErrorMessage(err, 'Import failed.'));
      setImportStep('preview');
    } finally { setImportLoading(false); }
  }, [importFile, duplicateAction, refreshCustomers, canImportCustomers, showSuccess, showError]);

  const handleDownloadTemplate = useCallback(async () => {
    if (!canImportCustomers) {
      showError('Permission denied', 'You do not have permission to download the import template.');
      return;
    }
    try {
      const blob = await apiClient.downloadCustomerTemplate();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = 'customers_template.csv';
      document.body.appendChild(link); link.click(); link.remove();
      URL.revokeObjectURL(url);
      showSuccess('Template downloaded', 'Ready for import.');
    } catch (err) {
      showError('Template download failed', getErrorMessage(err, 'Download failed.'));
    }
  }, [canImportCustomers, showSuccess, showError]);

  const handleDownloadErrorReport = useCallback(() => {
    if (!importErrors.length) return;
    const headers = ['Row', 'Field', 'Error'];
    const rows = importErrors.map((e) => [e.row, escapeCsvField(e.field), escapeCsvField(e.message)].join(','));
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'customer_import_errors.csv';
    document.body.appendChild(link); link.click(); link.remove();
    URL.revokeObjectURL(url);
  }, [importErrors]);

  const toggleOutstandingVisibility = useCallback((id: number) => {
    setHiddenOutstandingIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const closeFiltersOnBackdrop = useCallback(() => setFiltersOpen(false), []);

  /* Access guards */
  if (loadingUser && !hasUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="rounded-2xl bg-white px-6 py-5 text-sm text-slate-600 shadow-sm">Loading permissions…</div>
      </div>
    );
  }
  if (!canViewCustomers) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-rose-50 text-rose-600"><FiLock size={22} /></div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">Access denied</h2>
          <p className="mt-1.5 text-sm text-slate-500">You don't have permission to view the customer directory.</p>
          <Button onClick={() => navigate('/')} className="mt-5 rounded-xl bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800">Back to dashboard</Button>
        </div>
      </div>
    );
  }
  if (custError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-rose-50 text-rose-600"><FiAlertCircle size={24} /></div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">Failed to load customers</h2>
          <p className="mt-1.5 text-sm text-slate-500">{custError}</p>
          <Button onClick={() => refreshCustomers()} className="mt-5 rounded-xl bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800">Try again</Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <style>{`
        .animate-fadeIn { animation: fadeIn 0.2s ease-out; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
        .customers-offcanvas-wide { width: min(1080px, 96vw) !important; max-width: min(1080px, 96vw) !important; }
        .customers-detail-offcanvas { width: min(760px, 96vw) !important; max-width: min(760px, 96vw) !important; }
        @media (max-width: 640px) {
          .customers-offcanvas-wide, .customers-detail-offcanvas { width: 100vw !important; max-width: 100vw !important; }
        }
        .customers-offcanvas-wide .customers-form-scroll,
        .customers-detail-offcanvas .customers-form-scroll {
          overflow-y: auto; overflow-x: hidden; min-height: 0; flex: 1 1 auto;
          max-height: calc(100vh - 180px); scrollbar-width: thin; scrollbar-color: #cbd5e1 transparent;
        }
        .customers-offcanvas-wide .customers-form-scroll::-webkit-scrollbar,
        .customers-detail-offcanvas .customers-form-scroll::-webkit-scrollbar { width: 8px; }
        .customers-offcanvas-wide .customers-form-scroll::-webkit-scrollbar-thumb,
        .customers-detail-offcanvas .customers-form-scroll::-webkit-scrollbar-thumb { background-color: #cbd5e1; border-radius: 8px; }
      `}</style>

      <div className="min-h-full bg-gradient-to-b from-slate-50 via-slate-50 to-slate-100/60">
        <div className="mx-auto w-full max-w-[1900px] space-y-5 p-3 sm:p-4 lg:space-y-6 lg:p-6">

          {/* Hero — unchanged */}
          <section className="relative overflow-hidden rounded-2xl border border-slate-800/10 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 px-5 py-6 shadow-[0_20px_40px_-20px_rgba(15,23,42,0.45)] sm:px-7 lg:px-8">
            <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-indigo-500/20 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 right-24 h-56 w-56 rounded-full bg-cyan-500/10 blur-3xl" />
            <div className="relative flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
              <div className="min-w-0">
                <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-200 backdrop-blur">
                  <FiUsers size={12} /> CRM · Customers
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-[32px]">Customer directory</h1>
                <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                  Manage customers, dealers, and distributors — with GST, addresses, and credit limits.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canImportCustomers && (
                  <Button type="button" variant="outline" onClick={handleImportOpen}
                    className="h-10 rounded-xl border-white/10 bg-white/5 text-white shadow-none backdrop-blur transition hover:border-white/20 hover:bg-white/10 hover:text-white">
                    <FiUpload className="mr-2" size={14} /> Import
                  </Button>
                )}
                {canExportCustomers && (
                  <Button type="button" variant="outline" onClick={handleExport}
                    disabled={custLoading || !filteredCustomers.length}
                    className="h-10 rounded-xl border-white/10 bg-white/5 text-white shadow-none backdrop-blur transition hover:border-white/20 hover:bg-white/10 hover:text-white disabled:opacity-50">
                    <FiDownload className="mr-2" size={14} /> Export
                  </Button>
                )}
                {canCreateCustomer && (
                  <Button type="button" onClick={handleCreate}
                    className="h-10 rounded-xl bg-gradient-to-b from-cyan-300 to-cyan-400 font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:from-cyan-200 hover:to-cyan-300">
                    <FiPlus className="mr-2" size={14} /> Add customer
                  </Button>
                )}
              </div>
            </div>
            <div className="relative mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-200">Total outstanding</p>
                <p className="mt-1 text-sm font-bold text-rose-300">{custLoading ? '…' : formatCurrency(summary.totalOutstanding)}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-200">From customers</p>
                <p className="mt-1 text-sm font-bold text-emerald-300">{custLoading ? '…' : formatCurrency(summary.outstandingCustomers)}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-200">From dealers</p>
                <p className="mt-1 text-sm font-bold text-violet-300">{custLoading ? '…' : formatCurrency(summary.outstandingDealers)}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-200">From distributors</p>
                <p className="mt-1 text-sm font-bold text-teal-300">{custLoading ? '…' : formatCurrency(summary.outstandingDistributors)}</p>
              </div>
            </div>
          </section>

          {/* KPI counts */}
          <section className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
            {customers ? (
              <>
                <StatCard icon={FiUsers} label="Total" value={summary.total} accent="indigo" />
                <StatCard icon={FiShoppingBag} label="Customers" value={summary.customersCount} accent="emerald" />
                <StatCard icon={FiTruck} label="Dealers" value={summary.dealers} accent="violet" />
                <StatCard icon={FiPackage} label="Distributors" value={summary.distributors} accent="teal" />
              </>
            ) : Array.from({ length: 4 }).map((_, i) => <StatCardSkeleton key={i} />)}
          </section>

          <section className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
            {customers ? (
              <>
                <StatCard icon={FiDollarSign} label="Total outstanding" value={formatCurrency(summary.totalOutstanding)} accent="rose" />
                <StatCard icon={FiShoppingBag} label="Customer dues" value={formatCurrency(summary.outstandingCustomers)} accent="amber" />
                <StatCard icon={FiTruck} label="Dealer dues" value={formatCurrency(summary.outstandingDealers)} accent="violet" />
                <StatCard icon={FiPackage} label="Distributor dues" value={formatCurrency(summary.outstandingDistributors)} accent="sky" />
              </>
            ) : Array.from({ length: 4 }).map((_, i) => <StatCardSkeleton key={`o-${i}`} />)}
          </section>

          {/* Toolbar */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <FiSearch className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <Input
                  type="text" value={searchInput}
                  onChange={(e) => setSearchInput(clampStr(e.target.value, LIMITS.nameMax))}
                  placeholder="Search name, email, phone, GST, city…"
                  className="h-10 rounded-xl border-slate-200 pl-10 pr-10 shadow-sm focus-visible:ring-4 focus-visible:ring-indigo-500/10"
                  autoComplete="off"
                  maxLength={LIMITS.nameMax}
                />
                {searchInput && (
                  <button type="button" onClick={() => setSearchInput('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                    <FiX size={14} />
                  </button>
                )}
              </div>

              <div className="relative z-30">
                <Button type="button" variant="outline"
                  onClick={() => setFiltersOpen((v) => !v)}
                  aria-expanded={filtersOpen}
                  aria-controls="customers-filter-panel"
                  className={`h-10 w-full gap-2 rounded-xl text-sm font-semibold transition sm:w-auto ${
                    filtersOpen || activeFilterCount > 0
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}>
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
                  <div id="customers-filter-panel" className="absolute right-0 top-full z-40 mt-2 w-[min(480px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10">
                    <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="grid h-7 w-7 place-items-center rounded-lg bg-indigo-50 text-indigo-600"><FiFilter size={13} /></div>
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

                    <div className="space-y-4 p-4">
                      {/* Date */}
                      <div>
                        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-600">Date Range</label>
                        <div className="relative">
                          <select aria-label="Date range" value={datePreset}
                            onChange={(e) => setDatePreset(e.target.value as DatePreset)}
                            className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                            {DATE_PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                          </select>
                          <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                        </div>
                        {datePreset === 'custom' && (
                          <div className="mt-2 flex items-center gap-2">
                            <input type="date" aria-label="From" value={customFrom}
                              onChange={(e) => setCustomFrom(e.target.value)}
                              className="h-9 flex-1 rounded-lg border border-slate-200 px-2.5 text-sm" />
                            <span className="text-xs text-slate-500 font-medium">to</span>
                            <input type="date" aria-label="To" value={customTo}
                              onChange={(e) => setCustomTo(e.target.value)}
                              className="h-9 flex-1 rounded-lg border border-slate-200 px-2.5 text-sm" />
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-600">Type</label>
                        <div className="relative">
                          <select aria-label="Type" value={filterType}
                            onChange={(e) => setFilterType(e.target.value)}
                            className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                            {TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                          </select>
                          <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-600">Company</label>
                        <div className="relative">
                          <select aria-label="Company" value={filterCompany}
                            onChange={(e) => { setFilterCompany(e.target.value); setFilterBranch('all'); }}
                            className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                            <option value="all">All companies</option>
                            {companies?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                          <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-600">Branch</label>
                        <div className="relative">
                          <select aria-label="Branch" value={filterBranch}
                            onChange={(e) => setFilterBranch(e.target.value)}
                            className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                            <option value="all">All branches</option>
                            {filteredBranchesFilter.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                          </select>
                          <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                        </div>
                      </div>

                      {activeFilterCount > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
                          <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-600">Active:</span>
                          {datePreset !== 'all' && (
                            <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              {DATE_PRESETS.find((p) => p.value === datePreset)?.label}
                            </span>
                          )}
                          {filterType !== 'all' && (
                            <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">{filterType}</span>
                          )}
                          {filterCompany !== 'all' && (
                            <span className="inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                              {companies?.find((c) => String(c.id) === filterCompany)?.name || 'Company'}
                            </span>
                          )}
                          {filterBranch !== 'all' && (
                            <span className="inline-flex items-center rounded-md bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                              {branches?.find((b) => String(b.id) === filterBranch)?.name || 'Branch'}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
                      <p className="text-[11px] text-slate-500">
                        {filteredCustomers.length.toLocaleString('en-IN')} matching record{filteredCustomers.length === 1 ? '' : 's'}
                      </p>
                      <button onClick={() => setFiltersOpen(false)}
                        className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-slate-800">
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {showReset && (
                <Button type="button" variant="ghost" onClick={clearFilters}
                  className="h-10 rounded-xl text-sm font-medium text-slate-500 hover:text-slate-800">
                  <FiX className="mr-1.5" size={16} /> Reset
                </Button>
              )}
            </div>
          </section>

          {filtersOpen && (
            <div className="fixed inset-0 z-20 bg-slate-900/10 backdrop-blur-[1px]"
              onClick={closeFiltersOnBackdrop} aria-hidden="true" />
          )}

          {/* Bulk toolbar */}
          {selectedIds.length > 0 && (canBulkUpdateType || canBulkDelete) && (
            <div className="sticky top-3 z-30 overflow-hidden rounded-2xl border border-slate-200/80 bg-white/90 shadow-lg shadow-slate-900/5 backdrop-blur">
              <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 sm:px-4">
                <div className="mr-1 flex items-center gap-2 rounded-lg bg-indigo-50 px-2.5 py-1 text-indigo-700 ring-1 ring-indigo-500/10">
                  <span className="text-sm font-bold">{selectedIds.length}</span>
                  <span className="text-xs font-medium">selected</span>
                </div>
                {canBulkUpdateType && (
                  <>
                    <Button type="button" size="sm" variant="outline" className="h-9 rounded-lg" onClick={() => handleBulkTypeChange('customer')}>
                      <FiShoppingBag className="mr-1.5 text-emerald-600" size={14} /> Set customer
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="h-9 rounded-lg" onClick={() => handleBulkTypeChange('dealer')}>
                      <FiTruck className="mr-1.5 text-violet-600" size={14} /> Set dealer
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="h-9 rounded-lg" onClick={() => handleBulkTypeChange('distributor')}>
                      <FiPackage className="mr-1.5 text-teal-600" size={14} /> Set distributor
                    </Button>
                  </>
                )}
                {canBulkDelete && (
                  <Button type="button" size="sm"
                    className="h-9 rounded-lg border border-red-600 bg-red-600 font-semibold text-white shadow-none hover:border-red-700 hover:bg-red-700"
                    onClick={handleBulkDelete}>
                    <FiTrash2 className="mr-1.5" size={14} /> Delete
                  </Button>
                )}
                <Button type="button" size="sm" variant="ghost"
                  className="ml-auto h-9 rounded-lg text-slate-500 hover:text-slate-800" onClick={() => setSelectedIds([])}>
                  Clear
                </Button>
              </div>
            </div>
          )}

          {/* Table — unchanged structure */}
          <Card className="overflow-hidden rounded-2xl border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <CardHeader className="flex flex-col gap-3 border-b border-slate-100 bg-white px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-slate-600"><FiUsers size={14} /></div>
                <div>
                  <CardTitle className="text-sm font-semibold text-slate-800">Customer list</CardTitle>
                  <CardDescription className="text-[11px] text-slate-500">
                    {custLoading ? 'Loading customers…' : `${filteredCustomers.length.toLocaleString('en-IN')} record${filteredCustomers.length === 1 ? '' : 's'} · Click a row for quick view`}
                  </CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">Rows</span>
                <div className="relative">
                  <select value={String(pageSize)} onChange={(e) => setPageSize(Number(e.target.value))}
                    aria-label="Rows per page"
                    className="h-9 w-[76px] appearance-none rounded-lg border border-slate-200 bg-white px-2.5 pr-7 text-sm font-medium text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                    {PAGE_SIZE_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                  <FiChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" size={13} />
                </div>
              </div>
            </CardHeader>

            <div className="overflow-x-auto">
              <Table className="min-w-[1180px]">
                <TableHeader>
                  <TableRow className="border-slate-100 bg-slate-50/70 hover:bg-slate-50/70">
                    <TableHead className="w-11 px-3">
                      <input aria-label="Select all on page" type="checkbox" checked={allSelected}
                        onChange={(e) => { e.stopPropagation(); toggleSelectAll(); }}
                        onClick={(e) => e.stopPropagation()}
                        className="h-4 w-4 cursor-pointer rounded border-slate-300 text-indigo-600 focus:ring-indigo-500/30" />
                    </TableHead>
                    <TableHead className="w-16"><TableHeadLabel>ID</TableHeadLabel></TableHead>
                    <TableHead><TableHeadLabel>Name</TableHeadLabel></TableHead>
                    <TableHead><TableHeadLabel>Type</TableHeadLabel></TableHead>
                    <TableHead><TableHeadLabel>Contact</TableHeadLabel></TableHead>
                    <TableHead className="text-right"><TableHeadLabel align="right">Outstanding</TableHeadLabel></TableHead>
                    <TableHead><TableHeadLabel>Company</TableHeadLabel></TableHead>
                    <TableHead><TableHeadLabel>City</TableHeadLabel></TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {custLoading && Array.from({ length: 8 }).map((_, i) => (
                    <TableRow key={`skeleton-${i}`} className="border-slate-100">
                      {Array.from({ length: TABLE_COLUMN_COUNT }).map((__, ci) => (
                        <TableCell key={ci}><div className="h-4 animate-pulse rounded bg-slate-100" /></TableCell>
                      ))}
                    </TableRow>
                  ))}

                  {!custLoading && paginatedCustomers.map((customer) => {
                    const selected = selectedIds.includes(customer.id);
                    const typeColors: Record<CustomerType, string> = {
                      customer: 'border-emerald-200/70 bg-emerald-50 text-emerald-700',
                      dealer: 'border-violet-200/70 bg-violet-50 text-violet-700',
                      distributor: 'border-teal-200/70 bg-teal-50 text-teal-700',
                    };
                    const isVisible = !hiddenOutstandingIds.has(customer.id);
                    const amount = getOutstanding(customer);
                    const isLedgerLoading = ledgerLoadingId === customer.id;

                    return (
                      <TableRow key={customer.id}
                        data-state={selected ? 'selected' : undefined}
                        className={`cursor-pointer border-slate-100 transition-colors hover:bg-slate-50/70 ${selected ? 'bg-indigo-50/40 hover:bg-indigo-50/60' : ''}`}
                        onClick={() => setQuickViewCustomer(customer)}>
                        <TableCell className="px-3" onClick={(e) => e.stopPropagation()}>
                          <input aria-label={`Select ${customer.name}`} type="checkbox" checked={selected}
                            onChange={(e) => { e.stopPropagation(); toggleSelected(customer.id); }}
                            onClick={(e) => e.stopPropagation()}
                            className="h-4 w-4 cursor-pointer rounded border-slate-300 text-indigo-600 focus:ring-indigo-500/30" />
                        </TableCell>
                        <TableCell><span className="font-mono text-[12px] text-slate-500">#{customer.id}</span></TableCell>
                        <TableCell>
                          <div className="flex min-w-[200px] items-center gap-2.5">
                            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-[11px] font-bold text-white">
                              {(customer.name || 'C')[0]?.toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">{customer.name}</p>
                              {customer.gst_number && <p className="truncate text-[11px] text-slate-500">{customer.gst_number}</p>}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${typeColors[customer.type] || 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                            {customer.type}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="min-w-[190px]">
                            {customer.email && <p className="truncate text-sm text-slate-700">{customer.email}</p>}
                            {customer.contact_no && <p className="truncate text-[11px] text-slate-500">{customer.contact_no}</p>}
                            {!customer.email && !customer.contact_no && <span className="text-sm text-slate-400">—</span>}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-2">
                            <span className={`inline-flex items-center rounded-lg px-2 py-1 text-sm font-semibold tabular-nums ${amount > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'}`}>
                              {isVisible ? formatCurrency(amount) : '•••••'}
                            </span>
                            <button type="button"
                              onClick={(e) => { e.stopPropagation(); toggleOutstandingVisibility(customer.id); }}
                              className="grid h-7 w-7 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                              title={isVisible ? 'Hide amount' : 'Show amount'}
                              aria-label={isVisible ? 'Hide amount' : 'Show amount'}>
                              {isVisible ? <FiEyeOff size={14} /> : <FiEye size={14} />}
                            </button>
                          </div>
                        </TableCell>
                        <TableCell><span className="text-sm text-slate-700">{customer.company?.name || '—'}</span></TableCell>
                        <TableCell><span className="text-sm text-slate-700">{customer.billing_city || '—'}</span></TableCell>
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          <ActionDropdown customer={customer} onEdit={handleEdit}
                            onCustomer360={(c) => setCustomer360Id(c.id)}
                            onLedger={handleLedger} onLedgerA4={handleLedgerA4}
                            onDelete={handleDelete} ledgerLoading={isLedgerLoading}
                            permissions={{ canEdit: canEditCustomer, canDelete: canDeleteCustomer, canViewLedger, canPrintLedger }} />
                        </TableCell>
                      </TableRow>
                    );
                  })}

                  {!custLoading && !filteredCustomers.length && (
                    <TableRow>
                      <TableCell colSpan={TABLE_COLUMN_COUNT} className="py-20 text-center">
                        <div className="mx-auto max-w-md px-4">
                          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-slate-100 to-slate-50 ring-1 ring-slate-200/70">
                            <FiFilter className="h-6 w-6 text-slate-400" />
                          </div>
                          <p className="mt-4 text-base font-semibold text-slate-800">No customers found</p>
                          <p className="mt-1 text-sm text-slate-500">
                            Try adjusting the date, type, company, branch, or search term.
                          </p>
                          <Button type="button" className="mt-5 rounded-lg" variant="outline" onClick={clearFilters}>
                            <FiFilter className="mr-2" size={14} /> Reset filters
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            <div className="flex flex-col gap-3 border-t border-slate-100 bg-white px-4 py-3.5 sm:px-5 md:flex-row md:items-center md:justify-between">
              <p className="text-xs text-slate-500 sm:text-[13px]">
                Showing <span className="font-semibold text-slate-700">{filteredCustomers.length === 0 ? 0 : (safePage - 1) * pageSize + 1}</span>
                {' – '}
                <span className="font-semibold text-slate-700">{Math.min(safePage * pageSize, filteredCustomers.length)}</span>
                {' of '}
                <span className="font-semibold text-slate-700">{filteredCustomers.length.toLocaleString('en-IN')}</span>
              </p>
              <div className="flex items-center justify-between gap-1.5 sm:justify-end">
                <Button type="button" variant="outline" size="icon" className="h-9 w-9 rounded-lg"
                  disabled={safePage <= 1 || custLoading} onClick={() => setPage(1)} aria-label="First page"><FiChevronsLeft size={16} /></Button>
                <Button type="button" variant="outline" size="icon" className="h-9 w-9 rounded-lg"
                  disabled={safePage <= 1 || custLoading} onClick={() => setPage((p) => Math.max(1, p - 1))} aria-label="Previous page"><FiChevronLeft size={16} /></Button>
                <div className="mx-1 min-w-[76px] rounded-lg bg-slate-100 px-3 py-1.5 text-center text-xs font-semibold text-slate-700">
                  {safePage} / {totalPages}
                </div>
                <Button type="button" variant="outline" size="icon" className="h-9 w-9 rounded-lg"
                  disabled={safePage >= totalPages || custLoading} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} aria-label="Next page"><FiChevronRight size={16} /></Button>
                <Button type="button" variant="outline" size="icon" className="h-9 w-9 rounded-lg"
                  disabled={safePage >= totalPages || custLoading} onClick={() => setPage(totalPages)} aria-label="Last page"><FiChevronsRight size={16} /></Button>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Quick view modal — unchanged structure, just re-emitted */}
      {quickViewCustomer && (
        <div className="fixed inset-0 z-[55] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => setQuickViewCustomer(null)} aria-hidden="true" />
          <div className="animate-fadeIn relative w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-900 px-5 py-4 text-white">
              <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-cyan-500/20 blur-2xl" />
              <button type="button" onClick={() => setQuickViewCustomer(null)}
                className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-lg text-slate-300 transition hover:bg-white/10 hover:text-white"
                aria-label="Close"><FiX size={16} /></button>
              <div className="relative flex items-center gap-3">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-cyan-400 to-indigo-500 text-base font-bold shadow-lg">
                  {(quickViewCustomer.name || 'C')[0]?.toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-base font-bold">{quickViewCustomer.name}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="rounded-full bg-white/10 px-2 py-0.5 font-semibold capitalize">{quickViewCustomer.type}</span>
                    <span className={`rounded-full px-2 py-0.5 font-semibold ${quickViewCustomer.is_active ? 'bg-emerald-500/20 text-emerald-200' : 'bg-slate-500/20 text-slate-300'}`}>
                      {quickViewCustomer.is_active ? 'Active' : 'Inactive'}
                    </span>
                    <span className="font-mono text-slate-300">#{quickViewCustomer.id}</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="space-y-3 p-5">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Outstanding</p>
                  <p className={`mt-0.5 text-sm font-bold tabular-nums ${getOutstanding(quickViewCustomer) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {formatCurrency(getOutstanding(quickViewCustomer))}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Credit limit</p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">{formatCurrency(quickViewCustomer.credit_limit)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Opening</p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">{formatCurrency(quickViewCustomer.opening_balance)}</p>
                </div>
              </div>
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                {quickViewCustomer.email && (
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-3.5 py-2.5">
                    <span className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-slate-400"><FiMail size={12} /> Email</span>
                    <span className="min-w-0 truncate text-xs font-semibold text-slate-800">{quickViewCustomer.email}</span>
                  </div>
                )}
                {quickViewCustomer.contact_no && (
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-3.5 py-2.5">
                    <span className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-slate-400"><FiPhone size={12} /> Phone</span>
                    <span className="text-xs font-semibold text-slate-800">{quickViewCustomer.contact_no}</span>
                  </div>
                )}
                {quickViewCustomer.gst_number && (
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-3.5 py-2.5">
                    <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">GSTIN</span>
                    <span className="text-xs font-mono font-semibold text-slate-800">{quickViewCustomer.gst_number}</span>
                  </div>
                )}
                {(quickViewCustomer.billing_city || quickViewCustomer.billing_street) && (
                  <div className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                    <span className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-slate-400"><FiMapPin size={12} /> Address</span>
                    <span className="min-w-0 text-right text-xs text-slate-700">
                      {[quickViewCustomer.billing_city, quickViewCustomer.billing_state, quickViewCustomer.billing_pincode].filter(Boolean).join(', ') || '—'}
                    </span>
                  </div>
                )}
              </div>
              {(quickViewCustomer.company?.name || quickViewCustomer.branch?.name) && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-[11px]">
                  {quickViewCustomer.company?.name && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 font-semibold text-slate-700 ring-1 ring-slate-200">{quickViewCustomer.company.name}</span>
                  )}
                  {quickViewCustomer.branch?.name && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 font-semibold text-slate-700 ring-1 ring-slate-200">{quickViewCustomer.branch.name}</span>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
              <Button type="button" variant="outline" onClick={() => setQuickViewCustomer(null)} className="h-9 rounded-xl text-sm">Close</Button>
              {canViewLedger && (
                <Button type="button" variant="outline"
                  onClick={() => { const c = quickViewCustomer; setQuickViewCustomer(null); handleLedger(c); }}
                  className="h-9 rounded-xl text-sm text-emerald-600"><FiBookOpen className="mr-1.5" size={14} /> Ledger</Button>
              )}
              {safeNum(quickViewCustomer.outstanding_amount) > 0 && (
                <Button type="button" variant="outline"
                  onClick={async () => {
                    const c = quickViewCustomer;
                    try {
                      const res = await apiClient.sendCustomerReminderWhatsApp(c.id);
                      showSuccess('WhatsApp Reminder', res.data?.message || 'Payment reminder sent successfully.');
                    } catch (err: unknown) {
                      showError('Failed to send reminder', err instanceof Error ? err.message : 'Error sending WhatsApp reminder');
                    }
                  }}
                  className="h-9 rounded-xl text-sm text-emerald-700 bg-emerald-50/70 border-emerald-200 hover:bg-emerald-100">
                  <FiSend className="mr-1.5" size={14} /> Send WhatsApp Due Reminder
                </Button>
              )}
              {canEditCustomer && (
                <Button type="button" variant="outline"
                  onClick={() => { const c = quickViewCustomer; setQuickViewCustomer(null); handleEdit(c); }}
                  className="h-9 rounded-xl text-sm text-indigo-600"><FiEdit className="mr-1.5" size={14} /> Edit</Button>
              )}
              <Button type="button"
                onClick={() => { const c = quickViewCustomer; setQuickViewCustomer(null); if (c) setCustomer360Id(c.id); }}
                className="h-9 rounded-xl bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700">
                <FiActivity className="mr-1.5" size={14} /> Customer 360°
              </Button>
              <Button type="button"
                onClick={() => { const c = quickViewCustomer; setQuickViewCustomer(null); void handleViewCustomer(c); }}
                className="h-9 rounded-xl bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800">
                <FiExternalLink className="mr-1.5" size={14} /> Full details
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Detail offcanvas — unchanged structure */}
      {viewingCustomer && (
        <Suspense fallback={
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm">
            <div className="rounded-2xl bg-white p-8 text-sm text-slate-600 shadow-xl">Loading…</div>
          </div>
        }>
          <Offcanvas isOpen={!!viewingCustomer} title={viewingCustomer.name}
            onClose={closeDetailView} className="customers-detail-offcanvas"
            footer={
              <div className="flex w-full flex-wrap justify-between gap-2">
                <Button type="button" variant="outline" onClick={closeDetailView} className="rounded-xl">
                  <FiX className="mr-2" size={14} /> Close
                </Button>
                <div className="flex flex-wrap gap-2">
                  {canViewLedger && (
                    <Button type="button" variant="outline" onClick={() => handleLedger(viewingCustomer)} className="rounded-xl text-emerald-600">
                      <FiBookOpen className="mr-2" size={14} /> Ledger
                    </Button>
                  )}
                  {canPrintLedger && (
                    <Button type="button" variant="outline"
                      disabled={ledgerLoadingId === viewingCustomer.id}
                      onClick={() => handleLedgerA4(viewingCustomer)}
                      className="rounded-xl text-sky-600">
                      <FiPrinter className="mr-2" size={14} />
                      {ledgerLoadingId === viewingCustomer.id ? 'Preparing…' : 'Download A4'}
                    </Button>
                  )}
                  {canEditCustomer && (
                    <Button type="button"
                      onClick={() => { const t = viewingCustomer; closeDetailView(); handleEdit(t); }}
                      className="rounded-xl bg-indigo-600 font-semibold hover:bg-indigo-700">
                      <FiEdit className="mr-2" size={14} /> Edit
                    </Button>
                  )}
                </div>
              </div>
            }>
            <div className="customers-form-scroll space-y-5 pr-2">
              <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-white p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-base font-bold text-white shadow-sm">
                    {(viewingCustomer.name || 'C')[0]?.toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold text-slate-900">{viewingCustomer.name}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                        viewingCustomer.type === 'dealer' ? 'border-violet-200/70 bg-violet-50 text-violet-700'
                          : viewingCustomer.type === 'distributor' ? 'border-teal-200/70 bg-teal-50 text-teal-700'
                          : 'border-emerald-200/70 bg-emerald-50 text-emerald-700'
                      }`}>{viewingCustomer.type}</Badge>
                      <Badge variant="outline" className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        viewingCustomer.is_active ? 'border-emerald-200/70 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}>{viewingCustomer.is_active ? 'Active' : 'Inactive'}</Badge>
                      <span className="font-mono text-[11px] text-slate-400">#{viewingCustomer.id}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Outstanding</p>
                  <p className={`mt-1 text-sm font-bold tabular-nums ${getOutstanding(viewingCustomer) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{formatCurrency(getOutstanding(viewingCustomer))}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Credit limit</p>
                  <p className="mt-1 text-sm font-bold tabular-nums text-slate-900">{formatCurrency(viewingCustomer.credit_limit)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Opening</p>
                  <p className="mt-1 text-sm font-bold tabular-nums text-slate-900">{formatCurrency(viewingCustomer.opening_balance)}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
                {([
                  { key: 'overview', label: 'Overview', icon: FiUsers },
                  { key: 'invoices', label: 'Invoices', icon: FiFileText },
                  { key: 'payments', label: 'Payments', icon: FiCreditCard },
                  { key: 'orders', label: 'Orders', icon: FiShoppingBag },
                  { key: 'activity', label: 'Activity', icon: FiActivity },
                ] as const).map((tab) => {
                  const Icon = tab.icon;
                  const active = detailTab === tab.key;
                  return (
                    <button key={tab.key} type="button" onClick={() => setDetailTab(tab.key)}
                      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition ${active ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'}`}>
                      <Icon size={13} /> {tab.label}
                    </button>
                  );
                })}
              </div>

              {detailTab === 'overview' && (
                <div className="space-y-4">
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <div className="border-b border-slate-100 px-3.5 py-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Contact</p>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {[
                        { icon: FiMail, label: 'Email', value: viewingCustomer.email },
                        { icon: FiPhone, label: 'Phone', value: viewingCustomer.contact_no },
                        { icon: FiUsers, label: 'Contact person', value: viewingCustomer.contact_person },
                        { icon: null, label: 'GSTIN', value: viewingCustomer.gst_number, mono: true },
                        { icon: null, label: 'PAN', value: viewingCustomer.pan, mono: true },
                      ].map((row) => {
                        const Icon = row.icon;
                        return (
                          <div key={row.label} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                            <span className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                              {Icon ? <Icon size={12} /> : null}{row.label}
                            </span>
                            <span className={`min-w-0 truncate text-xs font-semibold text-slate-800 ${row.mono ? 'font-mono' : ''}`}>{row.value || '—'}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {(viewingCustomer.billing_city || viewingCustomer.billing_street) && (
                    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                      <div className="border-b border-slate-100 px-3.5 py-2.5">
                        <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500"><FiMapPin size={12} /> Billing address</p>
                      </div>
                      <div className="px-3.5 py-3 text-xs text-slate-700">
                        {viewingCustomer.billing_street && <p className="whitespace-pre-line">{viewingCustomer.billing_street}</p>}
                        <p className="mt-1 text-slate-600">
                          {[viewingCustomer.billing_city, viewingCustomer.billing_state, viewingCustomer.billing_pincode].filter(Boolean).join(', ') || '—'}
                        </p>
                        <p className="text-slate-500">{viewingCustomer.billing_country || ''}</p>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/60 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700/80">Invoices</p>
                      <p className="mt-1 text-lg font-bold text-indigo-700">{detailLoading ? '…' : customerInvoices.length}</p>
                    </div>
                    <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700/80">Payments</p>
                      <p className="mt-1 text-lg font-bold text-emerald-700">{detailLoading ? '…' : customerPayments.length}</p>
                    </div>
                    <div className="rounded-xl border border-violet-200/70 bg-violet-50/60 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-violet-700/80">Orders</p>
                      <p className="mt-1 text-lg font-bold text-violet-700">{detailLoading ? '…' : customerOrders.length}</p>
                    </div>
                  </div>
                </div>
              )}

              {detailTab === 'invoices' && (
                <div className="space-y-2">
                  {detailLoading ? Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-14 animate-pulse rounded-xl border border-slate-100 bg-slate-50" />
                  )) : customerInvoices.length === 0 ? (
                    <EmptyTab icon={FiFileText} title="No invoices yet" subtitle="This customer hasn't been invoiced." />
                  ) : customerInvoices.map((inv) => (
                    <button key={inv.id} type="button" onClick={() => navigate(`/invoices/${inv.id}`)}
                      className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40">
                      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-600"><FiFileText size={16} /></div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">{inv.invoice_no ?? `#${inv.id}`}</p>
                        <p className="text-[11px] text-slate-500">{formatDate(inv.invoice_date)} · {inv.payment_status || '—'}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(inv.total_amount)}</p>
                        <div className="mt-0.5 flex justify-end"><StatusPill status={inv.status} /></div>
                      </div>
                      <FiExternalLink className="shrink-0 text-slate-300" size={14} />
                    </button>
                  ))}
                </div>
              )}

              {detailTab === 'payments' && (
                <div className="space-y-2">
                  {detailLoading ? Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-14 animate-pulse rounded-xl border border-slate-100 bg-slate-50" />
                  )) : customerPayments.length === 0 ? (
                    <EmptyTab icon={FiCreditCard} title="No payments yet" subtitle="No payment records for this customer." />
                  ) : customerPayments.map((pay) => {
                    const inward = String(pay.payment_direction ?? 'inward').toLowerCase() === 'inward';
                    return (
                      <div key={pay.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
                        <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${inward ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'}`}><FiCreditCard size={16} /></div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-900">{pay.reference_no ?? `#${pay.id}`}</p>
                          <p className="text-[11px] text-slate-500">{formatDate(pay.transaction_date)} · {pay.payment_method ?? '—'} · {inward ? 'Inward' : 'Outward'}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className={`text-sm font-semibold tabular-nums ${inward ? 'text-emerald-600' : 'text-amber-600'}`}>{inward ? '+' : '−'}{formatCurrency(pay.amount)}</p>
                          <div className="mt-0.5 flex justify-end"><StatusPill status={pay.status} /></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {detailTab === 'orders' && (
                <div className="space-y-2">
                  {detailLoading ? Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-14 animate-pulse rounded-xl border border-slate-100 bg-slate-50" />
                  )) : customerOrders.length === 0 ? (
                    <EmptyTab icon={FiShoppingBag} title="No orders yet" subtitle="This customer hasn't placed any orders." />
                  ) : customerOrders.map((ord) => (
                    <button key={ord.id} type="button" onClick={() => navigate(`/orders/${ord.id}`)}
                      className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-violet-300 hover:bg-violet-50/40">
                      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-violet-50 text-violet-600"><FiShoppingBag size={16} /></div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">{ord.order_no ?? `#${ord.id}`}</p>
                        <p className="text-[11px] text-slate-500">{formatDate(ord.created_at || ord.delivery_date)} · {ord.source ?? '—'}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(ord.total_amount)}</p>
                        <div className="mt-0.5 flex justify-end"><StatusPill status={ord.status} /></div>
                      </div>
                      <FiExternalLink className="shrink-0 text-slate-300" size={14} />
                    </button>
                  ))}
                </div>
              )}

              {detailTab === 'activity' && (
                <div className="space-y-2">
                  {detailLoading ? Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-14 animate-pulse rounded-xl border border-slate-100 bg-slate-50" />
                  )) : activityEntries.length === 0 ? (
                    <EmptyTab icon={FiActivity} title="No recent activity" subtitle="Nothing has happened with this customer yet." />
                  ) : (
                    <div className="relative pl-6">
                      <div className="absolute bottom-2 left-2.5 top-2 w-px bg-slate-200" />
                      {activityEntries.map((entry) => {
                        const map = {
                          invoice: { icon: FiFileText, cls: 'bg-indigo-50 text-indigo-600' },
                          payment: { icon: FiCreditCard, cls: 'bg-emerald-50 text-emerald-600' },
                          order: { icon: FiShoppingBag, cls: 'bg-violet-50 text-violet-600' },
                        };
                        const { icon: Icon, cls } = map[entry.type];
                        return (
                          <div key={entry.id} className="relative mb-2 pl-3">
                            <div className={`absolute -left-[17px] top-2 grid h-6 w-6 place-items-center rounded-full ring-4 ring-white ${cls}`}><Icon size={11} /></div>
                            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-slate-900">{entry.title}</p>
                                <p className="flex items-center gap-1 text-[11px] text-slate-500"><FiCalendar size={10} /> {formatDate(entry.date)} · {entry.subtitle}</p>
                              </div>
                              <div className="shrink-0 text-right">
                                <p className="text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(entry.amount)}</p>
                                {entry.status && <div className="mt-0.5 flex justify-end"><StatusPill status={entry.status} /></div>}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </Offcanvas>
        </Suspense>
      )}

      {/* Form offcanvas — enhanced validation */}
      {isPanelOpen && (
        <Suspense fallback={
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm">
            <div className="rounded-2xl bg-white p-8 text-sm text-slate-600 shadow-xl">Loading form…</div>
          </div>
        }>
          <Offcanvas isOpen={isPanelOpen} title={editingId ? 'Edit customer' : 'Add customer'}
            onClose={() => setIsPanelOpen(false)} className="customers-offcanvas-wide"
            footer={
              <div className="flex w-full justify-between">
                <Button type="button" variant="outline" onClick={() => setIsPanelOpen(false)} disabled={submitting} className="rounded-xl">
                  <FiX className="mr-2" size={14} /> Cancel
                </Button>
                <Button type="button" onClick={handleSubmit} disabled={submitting}
                  className="rounded-xl bg-indigo-600 font-semibold hover:bg-indigo-700">
                  {submitting ? 'Saving…' : editingId ? 'Update customer' : 'Save customer'}
                </Button>
              </div>
            }>
            <div className="customers-form-scroll space-y-5 pr-2">
              <fieldset className="min-w-0 rounded-xl border border-slate-200 p-4">
                <legend className="flex items-center gap-2 px-2 text-sm font-semibold text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-indigo-500" /> Customer / vendor detail
                </legend>
                <div className="mt-3 space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Type</label>
                      <div className="relative">
                        <select value={formData.type}
                          onChange={(e) => setFormData((p) => ({ ...p, type: e.target.value as CustomerType }))}
                          className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 shadow-sm outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                          <option value="customer">Customer</option>
                          <option value="dealer">Dealer</option>
                          <option value="distributor">Distributor</option>
                        </select>
                        <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Company <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <select value={formData.company_id as string}
                          onChange={(e) => setFormData((p) => ({ ...p, company_id: e.target.value, branch_id: '' }))}
                          className={`h-10 w-full appearance-none rounded-xl border bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 shadow-sm outline-none transition ${
                            formErrors.company_id
                              ? 'border-rose-300 ring-2 ring-rose-200'
                              : 'border-slate-200 hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10'
                          }`}>
                          <option value="">Select company</option>
                          {companies?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                        <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Branch</label>
                      <div className="relative">
                        <select value={formData.branch_id as string}
                          onChange={(e) => setFormData((p) => ({ ...p, branch_id: e.target.value }))}
                          className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 shadow-sm outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                          <option value="">Select branch</option>
                          {filteredBranchesForm.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                        </select>
                        <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">GSTIN</label>
                    <div className="flex gap-2">
                      <Input id="gst_number" type="text" value={formData.gst_number}
                        onChange={handleGstChange}
                        className="h-10 flex-1 rounded-xl border-slate-200 shadow-sm focus-visible:ring-4 focus-visible:ring-indigo-500/10"
                        placeholder="Enter GSTIN"
                        maxLength={LIMITS.gstinLength}
                        minLength={LIMITS.gstinLength}
                        pattern="[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]"
                        spellCheck={false} />
                      {canAutoFillGst && (
                        <Button type="button" onClick={handleAutoFill}
                          disabled={lookingUp || !formData.gst_number}
                          className="h-10 shrink-0 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
                          {lookingUp ? 'Fetching…' : 'Auto fill'}
                        </Button>
                      )}
                    </div>
                  </div>

                  <FormTextField label="Company name" field="name" required
                    value={formData.name} hasError={formErrors.name} onChange={handleFieldChange}
                    minLength={LIMITS.nameMin} maxLength={LIMITS.nameMax} />

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <FormTextField label="Contact person" field="contact_person" value={formData.contact_person}
                      onChange={handleFieldChange} maxLength={LIMITS.contactPersonMax} />
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Contact no</label>
                      <input id="contact_no" type="tel" inputMode="tel" value={formData.contact_no}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, contact_no: phoneSafe(clampStr(e.target.value, LIMITS.phoneMax)) }))
                        }
                        className={`h-10 w-full min-w-0 rounded-xl border bg-white px-3.5 text-sm shadow-sm outline-none transition ${
                          formErrors.contact_no
                            ? 'border-rose-300 ring-2 ring-rose-200'
                            : 'border-slate-200 text-slate-700 hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10'
                        }`}
                        placeholder="Enter contact no"
                        minLength={LIMITS.phoneMin}
                        maxLength={LIMITS.phoneMax}
                        pattern="[+]?[0-9\s\-()]{7,20}" />
                    </div>
                    <FormTextField label="Email" field="email" type="email" value={formData.email}
                      hasError={formErrors.email} onChange={handleFieldChange} maxLength={LIMITS.emailMax} />
                  </div>
                </div>
              </fieldset>

              <fieldset className="min-w-0 rounded-xl border border-slate-200 p-4">
                <legend className="flex items-center gap-2 px-2 text-sm font-semibold text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-violet-500" /> Registration details
                </legend>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Registration type</label>
                    <div className="relative">
                      <select value={formData.registration_type}
                        onChange={(e) => setFormData((p) => ({ ...p, registration_type: e.target.value }))}
                        className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 shadow-sm outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                        <option value="">Select</option>
                        <option value="Registered">Registered</option>
                        <option value="Unregistered">Unregistered</option>
                      </select>
                      <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">PAN</label>
                    <input id="pan" type="text" value={formData.pan}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, pan: upperOnly(clampStr(e.target.value.replace(/[^A-Za-z0-9]/g, ''), LIMITS.panLength)) }))
                      }
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm shadow-sm outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
                      placeholder="ABCDE1234F"
                      minLength={LIMITS.panLength}
                      maxLength={LIMITS.panLength}
                      pattern="[A-Z]{5}[0-9]{4}[A-Z]"
                      spellCheck={false} />
                  </div>
                </div>
              </fieldset>

              <fieldset className="min-w-0 rounded-xl border border-slate-200 p-4">
                <legend className="flex items-center gap-2 px-2 text-sm font-semibold text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> Billing address
                </legend>
                <div className="mt-3 space-y-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Address</label>
                    <textarea value={formData.billing_street}
                      onChange={(e) => setFormData((p) => ({ ...p, billing_street: clampStr(e.target.value, LIMITS.addressMax) }))}
                      rows={2}
                      className="min-h-[80px] w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
                      placeholder="Enter address"
                      maxLength={LIMITS.addressMax} />
                    <p className="mt-1 text-[10px] text-slate-400 text-right">{formData.billing_street.length} / {LIMITS.addressMax}</p>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <StateDistrictSelect
                      layout="contents"
                      stateValue={formData.billing_state}
                      districtValue={formData.billing_city}
                      onStateChange={(val) => setFormData((p) => ({ ...p, billing_state: val }))}
                      onDistrictChange={(val) => setFormData((p) => ({ ...p, billing_city: val }))}
                      stateLabel="State"
                      districtLabel="City / District"
                      districtRequired
                      districtError={formErrors.billing_city}
                    />
                    <FormTextField label="Country" field="billing_country"
                      value={formData.billing_country} onChange={handleFieldChange} maxLength={LIMITS.stateMax} />
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Pincode</label>
                      <input id="billing_pincode" type="text" inputMode="numeric" value={formData.billing_pincode}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, billing_pincode: digitsOnly(clampStr(e.target.value, LIMITS.pincodeMax)) }))
                        }
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm shadow-sm outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
                        placeholder="110001"
                        minLength={LIMITS.pincodeMin}
                        maxLength={LIMITS.pincodeMax}
                        pattern="[0-9]{4,10}" />
                    </div>
                  </div>
                </div>
              </fieldset>

              <fieldset className="min-w-0 rounded-xl border border-slate-200 p-4">
                <legend className="flex items-center gap-2 px-2 text-sm font-semibold text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-teal-500" /> Shipping address
                </legend>
                <div className="mt-3">
                  <label className="mb-3 flex cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={formData.same_as_billing}
                      onChange={(e) => handleSameAsBillingToggle(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                    <span className="text-sm text-slate-600">Same as billing address</span>
                  </label>
                  {!formData.same_as_billing && (
                    <div className="space-y-4">
                      <div>
                        <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Address</label>
                        <textarea value={formData.shipping_street}
                          onChange={(e) => setFormData((p) => ({ ...p, shipping_street: clampStr(e.target.value, LIMITS.addressMax) }))}
                          rows={2}
                          className="min-h-[80px] w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
                          placeholder="Enter shipping address"
                          maxLength={LIMITS.addressMax} />
                      </div>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <StateDistrictSelect
                          layout="contents"
                          stateValue={formData.shipping_state}
                          districtValue={formData.shipping_city}
                          onStateChange={(val) => setFormData((p) => ({ ...p, shipping_state: val }))}
                          onDistrictChange={(val) => setFormData((p) => ({ ...p, shipping_city: val }))}
                          stateLabel="State"
                          districtLabel="City / District"
                        />
                        <FormTextField label="Country" field="shipping_country"
                          value={formData.shipping_country} onChange={handleFieldChange} maxLength={LIMITS.stateMax} />
                        <div>
                          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Pincode</label>
                          <input id="shipping_pincode" type="text" inputMode="numeric" value={formData.shipping_pincode}
                            onChange={(e) =>
                              setFormData((p) => ({ ...p, shipping_pincode: digitsOnly(clampStr(e.target.value, LIMITS.pincodeMax)) }))
                            }
                            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm shadow-sm outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
                            placeholder="110001"
                            minLength={LIMITS.pincodeMin}
                            maxLength={LIMITS.pincodeMax}
                            pattern="[0-9]{4,10}" />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </fieldset>

              <fieldset className="min-w-0 rounded-xl border border-slate-200 p-4">
                <legend className="flex items-center gap-2 px-2 text-sm font-semibold text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-violet-500" /> Group & balance
                </legend>
                <div className="mt-3 space-y-4">
                  <div className="flex min-w-0 items-end gap-2">
                    <div className="min-w-0 flex-1">
                      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Group</label>
                      <div className="relative">
                        <select value={formData.group_id as string}
                          onChange={(e) => setFormData((p) => ({ ...p, group_id: e.target.value }))}
                          className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3.5 pr-9 text-sm font-medium text-slate-700 shadow-sm outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                          <option value="">Select group</option>
                          {customerGroups?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                        </select>
                        <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                      </div>
                    </div>
                    {canManageGroups && (
                      <Button type="button" variant="outline" onClick={() => setShowGroupModal(true)} className="h-10 shrink-0 rounded-xl">
                        <FiPlus className="mr-1.5" size={14} /> Add
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Opening balance</label>
                      <input type="number" inputMode="decimal"
                        min={LIMITS.openingBalanceMin} max={LIMITS.openingBalanceMax} step="0.01"
                        value={formData.opening_balance}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, opening_balance: clampNum(Number(e.target.value), LIMITS.openingBalanceMin, LIMITS.openingBalanceMax) }))
                        }
                        className={`h-10 w-full rounded-xl border bg-white px-3.5 text-sm shadow-sm outline-none transition ${
                          formErrors.opening_balance
                            ? 'border-rose-300 ring-2 ring-rose-200'
                            : 'border-slate-200 text-slate-700 hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10'
                        }`}
                        placeholder="0" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Outstanding amount</label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-500">₹</span>
                        <input type="number" inputMode="decimal"
                          min={LIMITS.outstandingMin} max={LIMITS.outstandingMax} step="0.01"
                          value={formData.outstanding_amount ?? ''}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, outstanding_amount: clampNum(Number(e.target.value), LIMITS.outstandingMin, LIMITS.outstandingMax) }))
                          }
                          className={`h-10 w-full rounded-xl border bg-white pl-8 pr-3.5 text-sm shadow-sm outline-none transition ${
                            formErrors.outstanding_amount
                              ? 'border-rose-300 ring-2 ring-rose-200'
                              : 'border-slate-200 text-slate-700 hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10'
                          }`}
                          placeholder="0" />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Credit limit</label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-500">₹</span>
                        <input type="number" inputMode="decimal"
                          min={LIMITS.creditLimitMin} max={LIMITS.creditLimitMax} step="0.01"
                          value={formData.credit_limit ?? ''}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, credit_limit: clampNum(Number(e.target.value), LIMITS.creditLimitMin, LIMITS.creditLimitMax) }))
                          }
                          className={`h-10 w-full rounded-xl border bg-white pl-8 pr-3.5 text-sm shadow-sm outline-none transition ${
                            formErrors.credit_limit
                              ? 'border-rose-300 ring-2 ring-rose-200'
                              : 'border-slate-200 text-slate-700 hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10'
                          }`}
                          placeholder="0" />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Due days</label>
                      <input type="number" inputMode="numeric"
                        min={LIMITS.dueDaysMin} max={LIMITS.dueDaysMax} step="1"
                        value={formData.due_days}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, due_days: clampNum(Number(e.target.value), LIMITS.dueDaysMin, LIMITS.dueDaysMax) }))
                        }
                        className={`h-10 w-full rounded-xl border bg-white px-3.5 text-sm shadow-sm outline-none transition ${
                          formErrors.due_days
                            ? 'border-rose-300 ring-2 ring-rose-200'
                            : 'border-slate-200 text-slate-700 hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10'
                        }`}
                        placeholder="0" />
                    </div>
                  </div>
                </div>
              </fieldset>

              <fieldset className="min-w-0 rounded-xl border border-slate-200 p-4">
                <legend className="flex items-center gap-2 px-2 text-sm font-semibold text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-rose-500" /> Custom fields
                </legend>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <FormTextField label="License no." field="license_no" value={formData.license_no}
                    onChange={handleFieldChange} maxLength={LIMITS.licenseMax} />
                  <FormTextField label="Custom field 1" field="custom_field_1" value={formData.custom_field_1}
                    onChange={handleFieldChange} maxLength={LIMITS.customFieldMax} />
                  <FormTextField label="Custom field 2" field="custom_field_2" value={formData.custom_field_2}
                    onChange={handleFieldChange} maxLength={LIMITS.customFieldMax} />
                </div>
              </fieldset>

              <fieldset className="min-w-0 rounded-xl border border-slate-200 p-4">
                <legend className="flex items-center gap-2 px-2 text-sm font-semibold text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-amber-500" /> Additional details
                </legend>
                <div className="mt-3 space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <FormTextField label="Fax no" field="fax" value={formData.fax}
                      onChange={handleFieldChange} maxLength={LIMITS.faxMax} />
                    <FormTextField label="Website" field="website" value={formData.website}
                      onChange={handleFieldChange} maxLength={LIMITS.websiteMax} />
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">E-way distance (km)</label>
                      <input type="number" inputMode="numeric"
                        min={LIMITS.ewayBillMin} max={LIMITS.ewayBillMax} step="1"
                        value={formData.eway_bill_distance}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, eway_bill_distance: clampNum(Number(e.target.value), LIMITS.ewayBillMin, LIMITS.ewayBillMax) }))
                        }
                        className={`h-10 w-full rounded-xl border bg-white px-3.5 text-sm shadow-sm outline-none transition ${
                          formErrors.eway_bill_distance
                            ? 'border-rose-300 ring-2 ring-rose-200'
                            : 'border-slate-200 text-slate-700 hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10'
                        }`}
                        placeholder="0" />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Note</label>
                    <textarea value={formData.note}
                      onChange={(e) => setFormData((p) => ({ ...p, note: clampStr(e.target.value, LIMITS.addressMax) }))}
                      rows={2}
                      className="min-h-[80px] w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
                      placeholder="Enter note"
                      maxLength={LIMITS.addressMax} />
                    <p className="mt-1 text-[10px] text-slate-400 text-right">{formData.note.length} / {LIMITS.addressMax}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" id="is_active" checked={formData.is_active}
                      onChange={(e) => setFormData((p) => ({ ...p, is_active: e.target.checked }))}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                    <label htmlFor="is_active" className="text-sm text-slate-600">
                      Enable — visible on all documents
                    </label>
                  </div>
                </div>
              </fieldset>
            </div>
          </Offcanvas>
        </Suspense>
      )}

      {/* Group modal */}
      {showGroupModal && canManageGroups && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => !addingGroup && setShowGroupModal(false)} />
          <div className="animate-fadeIn relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-500/10"><FiUsers size={18} /></div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Add customer group</h3>
                <p className="text-xs text-slate-500">Group customers for easier filtering.</p>
              </div>
            </div>
            <Input type="text" value={newGroupName}
              onChange={(e) => setNewGroupName(clampStr(e.target.value, LIMITS.groupNameMax))}
              className="h-10 rounded-xl border-slate-200" placeholder="Group name"
              maxLength={LIMITS.groupNameMax}
              onKeyDown={(e) => { if (e.key === 'Enter' && newGroupName.trim() && !addingGroup) { e.preventDefault(); void handleAddGroup(); } }} />
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="outline"
                onClick={() => { setShowGroupModal(false); setNewGroupName(''); }}
                disabled={addingGroup} className="rounded-xl">Cancel</Button>
              <Button type="button" onClick={handleAddGroup}
                disabled={addingGroup || !newGroupName.trim()}
                className="rounded-xl bg-indigo-600 font-semibold hover:bg-indigo-700">
                {addingGroup ? 'Adding…' : 'Add group'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Import offcanvas — unchanged structure */}
      {isImportOpen && canImportCustomers && (
        <Suspense fallback={
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm">
            <div className="rounded-2xl bg-white p-8 text-sm text-slate-600 shadow-xl">Loading…</div>
          </div>
        }>
          <Offcanvas isOpen={isImportOpen} title="Import customers"
            onClose={() => setIsImportOpen(false)}
            footer={
              <div className="flex w-full justify-between">
                <Button type="button" variant="outline" onClick={() => setIsImportOpen(false)}
                  disabled={importLoading} className="rounded-xl">Close</Button>
                {importStep === 'select' && (
                  <Button type="button" onClick={() => fileInputRef.current?.click()}
                    className="rounded-xl bg-indigo-600 font-semibold hover:bg-indigo-700">Browse file</Button>
                )}
                {importStep === 'preview' && !importLoading && (
                  <Button type="button" onClick={handleImport}
                    disabled={!importSummary || importSummary.valid === 0}
                    className="rounded-xl bg-emerald-600 font-semibold hover:bg-emerald-700">
                    Import{importSummary ? ` (${importSummary.valid} valid)` : ''}
                  </Button>
                )}
                {importStep === 'result' && (
                  <Button type="button" onClick={() => { setIsImportOpen(false); refreshCustomers(); }}
                    className="rounded-xl bg-indigo-600 font-semibold hover:bg-indigo-700">Close & refresh</Button>
                )}
              </div>
            }>
            <div className="customers-form-scroll space-y-5 pr-2">
              {importStep === 'select' && (
                <>
                  <p className="text-sm text-slate-600">
                    Upload a CSV file to import customers. The file must match the required format.
                  </p>
                  <div className={`rounded-2xl border-2 border-dashed p-8 text-center transition ${dragOver ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300'}`}
                    onDrop={handleDrop} onDragOver={handleDragOver} onDragLeave={handleDragLeave}>
                    <FiUpload size={40} className="mx-auto mb-3 text-slate-400" />
                    <p className="text-sm text-slate-600">Drag and drop your CSV file here, or click to browse</p>
                    <input type="file" ref={fileInputRef}
                      onChange={(e) => { const file = e.target.files?.[0]; if (file) handleFileChange(file); }}
                      accept=".csv,text/csv" className="hidden" />
                    <Button type="button" onClick={() => fileInputRef.current?.click()}
                      variant="outline" className="mt-3 rounded-xl">Browse files</Button>
                  </div>
                  {importFile && (
                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <FiFile className="shrink-0 text-indigo-600" size={16} />
                        <span className="truncate text-sm font-medium">{importFile.name}</span>
                        <span className="shrink-0 text-xs text-slate-500">({(importFile.size / 1024).toFixed(1)} KB)</span>
                      </div>
                      <button type="button"
                        onClick={() => { setImportFile(null); if (fileInputRef.current) fileInputRef.current.value = ''; setImportStep('select'); }}
                        className="grid h-7 w-7 place-items-center rounded-lg text-red-500 transition hover:bg-red-50"
                        aria-label="Remove file"><FiX size={16} /></button>
                    </div>
                  )}
                  <div className="mt-2 flex items-center justify-between">
                    <button type="button" onClick={handleDownloadTemplate}
                      className="flex items-center gap-1 text-sm font-medium text-indigo-600 underline-offset-2 hover:underline">
                      <FiDownload size={14} /> Download template
                    </button>
                    {importFile && (
                      <Button type="button" onClick={() => handlePreview(importFile)} disabled={importLoading}
                        className="rounded-xl bg-slate-900 font-semibold hover:bg-slate-800">
                        {importLoading ? 'Processing…' : 'Preview'}
                      </Button>
                    )}
                  </div>
                </>
              )}

              {importStep === 'preview' && (
                <>
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Duplicate action</span>
                      <div className="relative">
                        <select value={duplicateAction}
                          onChange={(e) => setDuplicateAction(e.target.value as DuplicateAction)}
                          disabled={importLoading}
                          className="h-9 appearance-none rounded-lg border border-slate-200 bg-white px-3 pr-8 text-sm font-medium text-slate-700 outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10">
                          <option value="skip">Skip</option>
                          <option value="update">Update</option>
                          <option value="stop">Stop</option>
                        </select>
                        <FiChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={12} />
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-slate-600">Total: <strong className="text-slate-900">{importSummary?.total || 0}</strong></span>
                      <span className="text-emerald-600">Valid: <strong>{importSummary?.valid || 0}</strong></span>
                      <span className="text-red-600">Invalid: <strong>{importSummary?.invalid || 0}</strong></span>
                    </div>
                  </div>
                  {importLoading ? (
                    <div className="flex justify-center py-8">
                      <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-500 border-t-transparent" />
                    </div>
                  ) : (
                    <>
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-sm">
                          <thead className="bg-slate-50">
                            <tr>
                              {['#', 'Name', 'Email', 'Contact', 'City', 'Valid'].map((h) => (
                                <th key={h} className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {importPreview.slice(0, 50).map((row) => (
                              <tr key={row.row} className={`border-t border-slate-100 ${row.valid ? '' : 'bg-red-50/60'}`}>
                                <td className="px-3 py-2 text-xs text-slate-600">{row.row}</td>
                                <td className="px-3 py-2 text-xs text-slate-700">{(row.data.name as string) || '-'}</td>
                                <td className="px-3 py-2 text-xs text-slate-700">{(row.data.email as string) || '-'}</td>
                                <td className="px-3 py-2 text-xs text-slate-700">{(row.data.contact_no as string) || '-'}</td>
                                <td className="px-3 py-2 text-xs text-slate-700">{(row.data.billing_city as string) || '-'}</td>
                                <td className="px-3 py-2 text-xs">
                                  {row.valid ? <FiCheck className="text-emerald-600" size={14} />
                                    : <FiAlertTriangle className="text-red-600" size={14} aria-label={Object.values(row.errors).join(', ')} />}
                                </td>
                              </tr>
                            ))}
                            {importPreview.length > 50 && (
                              <tr className="border-t border-slate-100">
                                <td colSpan={6} className="px-3 py-2 text-center text-xs text-slate-500">… and {importPreview.length - 50} more rows</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                      {importErrors.length > 0 && (
                        <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3">
                          <p className="mb-2 text-xs font-semibold text-red-700">Validation errors:</p>
                          <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-red-600">
                            {importErrors.slice(0, 20).map((err, idx) => (
                              <li key={idx}>Row {err.row}: {err.field} – {err.message}</li>
                            ))}
                            {importErrors.length > 20 && <li>… and {importErrors.length - 20} more</li>}
                          </ul>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}

              {importStep === 'result' && (
                <div className="space-y-4">
                  <div className={`rounded-xl p-4 ${importSuccess ? 'border border-emerald-200 bg-emerald-50' : 'border border-red-200 bg-red-50'}`}>
                    <h3 className="text-base font-bold text-slate-900">{importSuccess ? 'Import completed' : 'Import failed'}</h3>
                    <p className="mt-1 text-sm text-slate-700">{importResultMessage}</p>
                  </div>
                  {importSummary && (
                    <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
                      {[
                        { label: 'Total', value: importSummary.total, cls: 'bg-slate-50 text-slate-900' },
                        { label: 'Created', value: importSummary.created ?? 0, cls: 'bg-emerald-50 text-emerald-700' },
                        { label: 'Updated', value: importSummary.updated ?? 0, cls: 'bg-indigo-50 text-indigo-700' },
                        { label: 'Skipped', value: importSummary.skipped ?? 0, cls: 'bg-amber-50 text-amber-700' },
                        { label: 'Failed', value: importSummary.failed ?? 0, cls: 'bg-red-50 text-red-700' },
                      ].map((s) => (
                        <div key={s.label} className={`rounded-xl p-3 text-center ${s.cls}`}>
                          <div className="text-lg font-bold">{s.value}</div>
                          <div className="text-[11px] uppercase tracking-wide text-slate-500">{s.label}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {importErrors.length > 0 && (
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-xs font-semibold uppercase tracking-wide text-red-700">Errors ({importErrors.length})</p>
                        <button type="button" onClick={handleDownloadErrorReport}
                          className="flex items-center gap-1 text-xs font-medium text-indigo-600 underline-offset-2 hover:underline">
                          <FiDownload size={12} /> Download report
                        </button>
                      </div>
                      <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50">
                            <tr>
                              {['Row', 'Field', 'Message'].map((h) => (
                                <th key={h} className="px-3 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {importErrors.slice(0, 50).map((err, idx) => (
                              <tr key={idx} className="border-t border-slate-100">
                                <td className="px-3 py-1.5 text-slate-600">{err.row}</td>
                                <td className="px-3 py-1.5 text-slate-600">{err.field}</td>
                                <td className="px-3 py-1.5 text-slate-700">{err.message}</td>
                              </tr>
                            ))}
                            {importErrors.length > 50 && (
                              <tr className="border-t border-slate-100">
                                <td colSpan={3} className="px-3 py-1.5 text-center text-slate-500">… and {importErrors.length - 50} more</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </Offcanvas>
        </Suspense>
      )}

      {customer360Id !== null && (
        <Suspense fallback={null}>
          <Customer360Modal
            customerId={customer360Id}
            isOpen={true}
            onClose={() => setCustomer360Id(null)}
            onCustomerUpdated={() => void refreshCustomers()}
          />
        </Suspense>
      )}
    </>
  );
}

export default CustomersPage;