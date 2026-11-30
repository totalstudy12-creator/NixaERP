// src/pages/CustomerLedgerPage.tsx
import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  FiArrowLeft,
  FiPrinter,
  FiSend,
  FiDownload,
  FiRefreshCw,
  FiCalendar,
  FiSearch,
  FiFileText,
  FiDollarSign,
  FiTrendingUp,
  FiCreditCard,
  FiAlertCircle,
  FiCheckCircle,
  FiPhone,
  FiMail,
  FiMapPin,
  FiHash,
  FiExternalLink,
  FiPlus,
  FiClock,
  FiChevronLeft,
  FiChevronRight,
  FiChevronsLeft,
  FiChevronsRight,
} from 'react-icons/fi';

import { apiClient } from '../api';
import { useNotification } from '../components/NotificationContext';
import { usePermission } from '../hooks/usePermission';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

/* ============================================================================
 * TYPES
 * ========================================================================== */

interface CustomerDetails {
  id: number;
  name: string;
  type?: string;
  email?: string;
  phone?: string;
  contact_person?: string;
  contact_no?: string;
  gst_number?: string;
  pan?: string;
  billing_street?: string;
  billing_city?: string;
  billing_state?: string;
  billing_pincode?: string;
  opening_balance?: number;
  credit_limit?: number;
  computed_outstanding?: number;
  company?: { id: number; name: string };
  branch?: { id: number; name: string };
  [key: string]: any;
}

interface LedgerEntry {
  id: string;
  source_id?: number;
  source_table?: string;
  date: string;
  type: string;
  reference_no?: string;
  particulars?: string;
  debit: number | string;
  credit: number | string;
  balance?: number;
  amount?: number;
  status?: string | null;
  [key: string]: any;
}

interface LedgerSummary {
  opening_balance: number;
  total_debit: number;
  total_credit: number;
  balance: number;
  invoice_count: number;
  order_count: number;
  payment_count: number;
  credit_note_count: number;
  return_count: number;
  [key: string]: any;
}

type DatePreset = 'all' | 'this_fy' | 'this_quarter' | 'this_month' | 'last_30';
type LedgerRow = LedgerEntry & { runningBalance: number };

/* ============================================================================
 * CONSTANTS / HELPERS
 * ========================================================================== */

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

const DATE_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const TYPE_CONFIG: Record<string, { label: string; badgeClass: string; printBadgeClass: string }> = {
  invoice: {
    label: 'Sales Invoice',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    printBadgeClass: 'bg-white text-black border-black',
  },
  sales: {
    label: 'Sales Invoice',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    printBadgeClass: 'bg-white text-black border-black',
  },
  payment: {
    label: 'Receipt / Payment',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    printBadgeClass: 'bg-white text-black border-black',
  },
  receipt: {
    label: 'Receipt',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    printBadgeClass: 'bg-white text-black border-black',
  },
  credit_note: {
    label: 'Credit Note',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    printBadgeClass: 'bg-white text-black border-black',
  },
  sales_return: {
    label: 'Sales Return',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    printBadgeClass: 'bg-white text-black border-black',
  },
  order: {
    label: 'Sales Order',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    printBadgeClass: 'bg-white text-black border-black',
  },
  opening: {
    label: 'Opening Balance',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    printBadgeClass: 'bg-white text-black border-black',
  },
};

function safeNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function formatCurrency(value: unknown): string {
  return INR_FORMATTER.format(safeNum(value)).replace(/\u00a0/g, '');
}

/** Timezone-safe YYYY-MM-DD (local) — avoids UTC shift bug */
function toLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Timezone-safe date display — parses YYYY-MM-DD as LOCAL date (not UTC) */
function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const s = String(dateStr).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isFinite(d.getTime()) ? DATE_FORMATTER.format(d) : s;
  }
  try {
    const d = new Date(s);
    return Number.isFinite(d.getTime()) ? DATE_FORMATTER.format(d) : s;
  } catch {
    return s;
  }
}

function getInitials(name: string): string {
  if (!name) return 'CU';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** CSV-safe cell — strips control chars AND guards against formula injection */
function safeCsvCell(input: unknown): string {
  let s = String(input ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim();
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;

/* ============================================================================
 * MAIN COMPONENT
 * ========================================================================== */

export function CustomerLedgerPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showError, showSuccess } = useNotification();
  const { canAny } = usePermission();

  const canViewCustomers = canAny(['view customers', 'customers.view']);
  const canCreateInvoice = canAny(['create invoices', 'invoices.create']);
  const canRecordPayment = canAny(['create payments', 'payments.create']);

  const customerId = Number(id);

  // ---- Data state ----
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customer, setCustomer] = useState<CustomerDetails | null>(null);
  const [rawEntries, setRawEntries] = useState<LedgerEntry[]>([]);
  const [serverSummary, setServerSummary] = useState<LedgerSummary | null>(null);

  // ---- Filters ----
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // ---- Pagination ----
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);

  // ---- Ref guards ----
  const fetchIdRef = useRef(0);
  const mountedRef = useRef(true);
  const showErrorRef = useRef(showError);
  useEffect(() => { showErrorRef.current = showError; }, [showError]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // ---- Debounce search ----
  useEffect(() => {
    const t = setTimeout(() => setSearchQuery(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  // ---- Reset page when filters change ----
  useEffect(() => { setPage(1); }, [fromDate, toDate, typeFilter, searchQuery]);

  const isFiltered =
    Boolean(fromDate) || Boolean(toDate) || typeFilter !== 'all' || Boolean(searchQuery);

  const invalidRange = Boolean(fromDate && toDate && fromDate > toDate);

  // ---- Date presets (timezone-safe) ----
  const applyDatePreset = useCallback((preset: DatePreset) => {
    setDatePreset(preset);
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth(); // 0-based

    if (preset === 'all') {
      setFromDate('');
      setToDate('');
    } else if (preset === 'this_fy') {
      const fyStart = m >= 3 ? y : y - 1;
      setFromDate(`${fyStart}-04-01`);
      setToDate(`${fyStart + 1}-03-31`);
    } else if (preset === 'this_quarter') {
      const q = Math.floor(m / 3);
      const qStartMonth = String(q * 3 + 1).padStart(2, '0');
      const qEndMonth = String(q * 3 + 3).padStart(2, '0');
      const lastDay = new Date(y, q * 3 + 3, 0).getDate();
      setFromDate(`${y}-${qStartMonth}-01`);
      setToDate(`${y}-${qEndMonth}-${String(lastDay).padStart(2, '0')}`);
    } else if (preset === 'this_month') {
      const mStr = String(m + 1).padStart(2, '0');
      const lastDay = new Date(y, m + 1, 0).getDate();
      setFromDate(`${y}-${mStr}-01`);
      setToDate(`${y}-${mStr}-${String(lastDay).padStart(2, '0')}`);
    } else if (preset === 'last_30') {
      const past = new Date();
      past.setDate(past.getDate() - 30);
      setFromDate(toLocalYmd(past));
      setToDate(toLocalYmd(now));
    }
  }, []);

  const resetFilters = useCallback(() => {
    setDatePreset('all');
    setFromDate('');
    setToDate('');
    setTypeFilter('all');
    setSearchInput('');
    setSearchQuery('');
    setPage(1);
  }, []);

  // Escape key clears filters
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFiltered) resetFilters();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFiltered, resetFilters]);

  // ---- Fetch data (with stale-response + unmount guards) ----
  const fetchData = useCallback(
    async (isSilentRefresh = false) => {
      if (!customerId || Number.isNaN(customerId) || customerId <= 0) {
        setError('Invalid Customer ID provided in URL.');
        setLoading(false);
        return;
      }

      const fetchId = ++fetchIdRef.current;
      if (isSilentRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const [custRes, ledgerRes] = await Promise.all([
          apiClient.getCustomer(customerId).catch((err) => {
            console.error('Failed to load customer profile:', err);
            return null;
          }),
          apiClient.getCustomerLedger(customerId).catch((err) => {
            console.error('Failed to load customer ledger:', err);
            return null;
          }),
        ]);

        if (fetchId !== fetchIdRef.current || !mountedRef.current) return;

        if (!custRes && !ledgerRes) {
          throw new Error('Customer not found or unable to fetch ledger data.');
        }

        const custData = custRes?.data || custRes || ledgerRes?.customer;
        if (custData) setCustomer(custData as CustomerDetails);

        const entries: LedgerEntry[] = Array.isArray(ledgerRes?.data)
          ? ledgerRes.data
          : Array.isArray(ledgerRes?.entries)
          ? ledgerRes.entries
          : Array.isArray(ledgerRes)
          ? ledgerRes
          : [];

        setRawEntries(entries);
        if (ledgerRes?.summary) setServerSummary(ledgerRes.summary);
      } catch (err: any) {
        if (fetchId !== fetchIdRef.current || !mountedRef.current) return;
        const msg =
          err?.response?.data?.message || err?.message || 'Error loading ledger statement.';
        setError(msg);
        showErrorRef.current?.('Ledger Fetch Failed', msg);
      } finally {
        if (fetchId === fetchIdRef.current && mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [customerId]
  );

  useEffect(() => { fetchData(); }, [fetchData]);

  // ---- Derived: filtered rows + running balance + true closing ----
  const {
    filteredEntries,
    periodOpeningBalance,
    totalDebit,
    totalCredit,
    closingBalance,
    trueClosingBalance,
    totalEntriesInRange,
    typeCounts,
  } = useMemo(() => {
    const opening = safeNum(customer?.opening_balance);

    const sorted = [...rawEntries].sort((a, b) => {
      const da = String(a.date ?? '').slice(0, 10);
      const db = String(b.date ?? '').slice(0, 10);
      if (da !== db) return da.localeCompare(db);
      return String(a.id ?? '').localeCompare(String(b.id ?? ''));
    });

    // Opening balance = opening_balance + ALL prior-period entries
    let priorBalance = opening;
    if (fromDate) {
      for (const e of sorted) {
        const d = String(e.date ?? '').slice(0, 10);
        if (d < fromDate) priorBalance += safeNum(e.debit) - safeNum(e.credit);
      }
    }

    let running = priorBalance;
    let trueRunning = priorBalance;
    let tDebit = 0;
    let tCredit = 0;
    let inRangeCount = 0;
    const counts: Record<string, number> = {
      invoice: 0,
      payment: 0,
      credit_note: 0,
      sales_return: 0,
      order: 0,
    };
    const list: LedgerRow[] = [];

    for (const entry of sorted) {
      const d = String(entry.date ?? '').slice(0, 10);
      if (fromDate && d < fromDate) continue;
      if (toDate && d > toDate) continue;

      inRangeCount++;

      const deb = safeNum(entry.debit);
      const cre = safeNum(entry.credit);
      trueRunning += deb - cre;

      const et = String(entry.type ?? '').toLowerCase();

      // Type filter
      if (typeFilter !== 'all') {
        if (typeFilter === 'invoice' && !['invoice', 'sales'].includes(et)) continue;
        if (typeFilter === 'payment' && !['payment', 'receipt'].includes(et)) continue;
        if (typeFilter === 'credit_note' && et !== 'credit_note') continue;
        if (typeFilter === 'sales_return' && et !== 'sales_return') continue;
        if (typeFilter === 'order' && et !== 'order') continue;
      }

      // Search
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const ok =
          String(entry.reference_no ?? '').toLowerCase().includes(q) ||
          String(entry.particulars ?? '').toLowerCase().includes(q) ||
          String(entry.id ?? '').toLowerCase().includes(q);
        if (!ok) continue;
      }

      running += deb - cre;
      tDebit += deb;
      tCredit += cre;
      if (counts[et] !== undefined) counts[et]++;
      list.push({ ...entry, runningBalance: running });
    }

    return {
      filteredEntries: list,
      periodOpeningBalance: priorBalance,
      totalDebit: tDebit,
      totalCredit: tCredit,
      closingBalance: running,
      trueClosingBalance: trueRunning,
      totalEntriesInRange: inRangeCount,
      typeCounts: counts,
    };
  }, [customer, rawEntries, fromDate, toDate, typeFilter, searchQuery]);

  // ---- Pagination slice ----
  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedEntries = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredEntries.slice(start, start + pageSize);
  }, [filteredEntries, safePage, pageSize]);

  // ---- CSV export (bug-fixed) ----
  const handleExportCSV = useCallback(() => {
    if (!customer) return;

    const headers = [
      '#',
      'Date',
      'Transaction Type',
      'Reference No',
      'Particulars',
      'Debit (INR)',
      'Credit (INR)',
      'Running Balance (INR)',
      'Balance Type',
    ];

    const rows = filteredEntries.map((row, idx) => {
      const cfg = TYPE_CONFIG[String(row.type).toLowerCase()] || {
        label: row.type || 'Transaction',
      };
      const balType = row.runningBalance >= 0 ? 'Dr (Due)' : 'Cr (Advance)';
      return [
        idx + 1,
        safeCsvCell(row.date),
        safeCsvCell(cfg.label),
        safeCsvCell(row.reference_no || `Ref #${row.id}`),
        safeCsvCell(row.particulars || '—'),
        safeCsvCell(safeNum(row.debit).toFixed(2)),
        safeCsvCell(safeNum(row.credit).toFixed(2)),
        safeCsvCell(Math.abs(row.runningBalance).toFixed(2)),
        safeCsvCell(balType),
      ];
    });

    const openingRow = [
      '',
      safeCsvCell(fromDate || 'Start'),
      'Opening Balance',
      '—',
      'Balance Brought Forward',
      safeCsvCell(Math.max(periodOpeningBalance, 0).toFixed(2)),
      safeCsvCell(Math.max(-periodOpeningBalance, 0).toFixed(2)),
      safeCsvCell(Math.abs(periodOpeningBalance).toFixed(2)),
      periodOpeningBalance >= 0 ? 'Dr (Due)' : 'Cr (Advance)',
    ];

    const closingRow = [
      '',
      safeCsvCell(toDate || 'End'),
      'Closing Balance',
      '—',
      'Net Closing Balance Carried Forward',
      safeCsvCell(totalDebit.toFixed(2)),
      safeCsvCell(totalCredit.toFixed(2)),
      safeCsvCell(Math.abs(closingBalance).toFixed(2)),
      closingBalance >= 0 ? 'Dr (Due)' : 'Cr (Advance)',
    ];

    const csv =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [
        [safeCsvCell(`Statement of Account: ${customer.name}`)],
        [
          safeCsvCell(
            `Customer ID: #${customer.id} | Generated: ${new Date().toLocaleDateString('en-IN')}`
          ),
        ],
        [safeCsvCell(`Period: ${fromDate || 'Beginning'} to ${toDate || 'Present'}`)],
        [],
        headers,
        openingRow,
        ...rows,
        closingRow,
      ]
        .map((e) => (Array.isArray(e) ? e.join(',') : e))
        .join('\n');

    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csv));
    link.setAttribute(
      'download',
      `Ledger_${customer.name.replace(/[^a-zA-Z0-9]/g, '_')}_${toLocalYmd(new Date())}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    showSuccess('Export Successful', 'Customer ledger statement exported as CSV.');
  }, [
    customer,
    filteredEntries,
    fromDate,
    toDate,
    periodOpeningBalance,
    totalDebit,
    totalCredit,
    closingBalance,
    showSuccess,
  ]);

  const handlePrint = useCallback(() => window.print(), []);

  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);

  const handleSendWhatsAppLedger = useCallback(async () => {
    if (!customer) return;
    setSendingWhatsApp(true);
    try {
      const res = await apiClient.sendCustomerLedgerWhatsApp(customer.id, {
        start_date: fromDate,
        end_date: toDate,
      });
      if (res.data?.success) {
        showSuccess('WhatsApp Dispatched', `Statement of Account PDF sent to ${customer.name} via WhatsApp.`);
      } else {
        showError('WhatsApp Failed', res.data?.message || 'Failed to dispatch ledger.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to send ledger statement via WhatsApp';
      showError('WhatsApp Error', msg);
    } finally {
      setSendingWhatsApp(false);
    }
  }, [customer, fromDate, toDate, showError, showSuccess]);

  /* ===== EARLY RETURNS ===== */

  if (!canViewCustomers) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 mb-4">
          <FiAlertCircle size={32} />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Access Restricted</h2>
        <p className="mt-2 max-w-md text-sm text-slate-500">
          You do not have the required permission (
          <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">view customers</code>
          ) to access customer financial ledgers.
        </p>
        <Button onClick={() => navigate('/customers')} variant="outline" className="mt-6 rounded-xl">
          <FiArrowLeft className="mr-2" size={16} /> Return to Customers
        </Button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-6 p-4 sm:p-6 lg:p-8 animate-pulse max-w-7xl mx-auto">
        <div className="h-8 w-48 rounded-lg bg-slate-200" />
        <div className="h-32 rounded-2xl bg-slate-200" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-slate-200" />
          ))}
        </div>
        <div className="h-16 rounded-2xl bg-slate-200" />
        <div className="h-96 rounded-2xl bg-slate-200" />
      </div>
    );
  }

  if (error || !customer) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 mb-4">
          <FiAlertCircle size={32} />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Customer Ledger Unavailable</h2>
        <p className="mt-2 max-w-md text-sm text-slate-500">
          {error || `Customer #${customerId} was not found or has been archived.`}
        </p>
        <div className="mt-6 flex gap-3">
          <Button onClick={() => fetchData()} className="rounded-xl">
            <FiRefreshCw className="mr-2" size={16} /> Retry
          </Button>
          <Button onClick={() => navigate('/customers')} variant="outline" className="rounded-xl">
            <FiArrowLeft className="mr-2" size={16} /> Back to Customers
          </Button>
        </div>
      </div>
    );
  }

  const isReceivable = closingBalance > 0;
  const isAdvance = closingBalance < 0;
  const showTrueBalanceNote =
    isFiltered && Math.abs(trueClosingBalance - closingBalance) > 0.01;

  const pageStart = filteredEntries.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const pageEnd = Math.min(safePage * pageSize, filteredEntries.length);

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto print:p-0 print:m-0 print:max-w-none">
      {/* ── Top bar (screen only) ── */}
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/customers')}
            className="h-9 w-9 p-0 rounded-xl border-slate-200 text-slate-600 hover:bg-slate-100"
            aria-label="Back to Customers"
            title="Back to Customers"
          >
            <FiArrowLeft size={16} />
          </Button>
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
              <Link to="/dashboard" className="hover:text-slate-600 transition-colors">Dashboard</Link>
              <span>/</span>
              <Link to="/customers" className="hover:text-slate-600 transition-colors">Customers</Link>
              <span>/</span>
              <span className="text-slate-700 font-semibold">{customer.name}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2 mt-0.5">
              <span>Customer Statement of Account</span>
              <Badge variant="outline" className="text-xs font-semibold px-2 py-0.5 bg-slate-50 border-slate-200">
                #{customer.id}
              </Badge>
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchData(true)}
            disabled={refreshing}
            className="rounded-xl h-9 text-slate-600 border-slate-200 hover:bg-slate-50"
            aria-label="Refresh ledger data"
            title="Refresh Ledger Data"
          >
            <FiRefreshCw className={`mr-2 h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCSV}
            className="rounded-xl h-9 text-slate-700 border-slate-200 hover:bg-slate-50"
            aria-label="Export statement as CSV"
          >
            <FiDownload className="mr-2 h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrint}
            className="rounded-xl h-9 text-indigo-700 bg-indigo-50/60 border-indigo-200 hover:bg-indigo-100"
            aria-label="Print statement"
          >
            <FiPrinter className="mr-2 h-3.5 w-3.5" />
            Print Statement
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleSendWhatsAppLedger}
            disabled={sendingWhatsApp}
            className="rounded-xl h-9 text-emerald-700 bg-emerald-50/60 border-emerald-200 hover:bg-emerald-100"
            aria-label="Send statement via WhatsApp"
            title="Dispatch official PDF ledger statement to customer WhatsApp"
          >
            <FiSend className={`mr-2 h-3.5 w-3.5 ${sendingWhatsApp ? 'animate-spin' : ''}`} />
            {sendingWhatsApp ? 'Sending...' : 'Send on WhatsApp'}
          </Button>
          {canRecordPayment && (
            <Button
              size="sm"
              onClick={() => navigate(`/payments?customer_id=${customer.id}`)}
              className="rounded-xl h-9 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
              aria-label="Record a payment"
            >
              <FiCreditCard className="mr-2 h-3.5 w-3.5" />
              Record Payment
            </Button>
          )}
          {canCreateInvoice && (
            <Button
              size="sm"
              onClick={() => navigate(`/invoices/create?customer_id=${customer.id}`)}
              className="rounded-xl h-9 bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs"
              aria-label="Create new invoice"
            >
              <FiPlus className="mr-2 h-3.5 w-3.5" />
              New Invoice
            </Button>
          )}
        </div>
      </div>

      {/* ── Screen Profile Card ── */}
      <Card className="rounded-2xl border-slate-200/80 shadow-xs overflow-hidden bg-white print:hidden">
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-6 text-white">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-lg font-bold text-white shadow-md">
                {getInitials(customer.name)}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-2xl font-bold tracking-tight">{customer.name}</h2>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-medium uppercase tracking-wider text-indigo-200 border border-white/20">
                    {customer.type || 'Customer'}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                  {customer.phone && (
                    <span className="flex items-center gap-1.5">
                      <FiPhone className="text-slate-400" />
                      <a href={`tel:${customer.phone}`} className="hover:underline">{customer.phone}</a>
                    </span>
                  )}
                  {customer.email && (
                    <span className="flex items-center gap-1.5">
                      <FiMail className="text-slate-400" />
                      <a href={`mailto:${customer.email}`} className="hover:underline">{customer.email}</a>
                    </span>
                  )}
                  {customer.gst_number && (
                    <span className="flex items-center gap-1.5 font-mono">
                      <FiFileText className="text-slate-400" /> GSTIN: {customer.gst_number}
                    </span>
                  )}
                  {customer.pan && (
                    <span className="flex items-center gap-1.5 font-mono">
                      <FiHash className="text-slate-400" /> PAN: {customer.pan}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 bg-white/5 border border-white/10 rounded-xl p-3.5 backdrop-blur-xs">
              <div>
                <p className="text-[10px] font-medium uppercase tracking-wider text-slate-300">Net Due / Balance</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className={`text-xl font-bold tabular-nums ${isReceivable ? 'text-rose-400' : isAdvance ? 'text-emerald-400' : 'text-slate-200'}`}>
                    {formatCurrency(Math.abs(closingBalance))}
                  </span>
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${isReceivable ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30' : isAdvance ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-slate-700 text-slate-300'}`}>
                    {isReceivable ? 'DR (RECEIVABLE)' : isAdvance ? 'CR (ADVANCE)' : 'SETTLED'}
                  </span>
                </div>
              </div>
              {customer.credit_limit ? (
                <div className="border-t sm:border-t-0 sm:border-l border-white/10 pt-2 sm:pt-0 sm:pl-4">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-slate-300">Credit Limit</p>
                  <p className="text-sm font-semibold text-slate-200 mt-0.5">{formatCurrency(customer.credit_limit)}</p>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="bg-slate-50/70 border-t border-slate-100 px-6 py-3 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <FiMapPin className="text-slate-400 shrink-0" />
            <span>
              {[customer.billing_street, customer.billing_city, customer.billing_state, customer.billing_pincode]
                .filter(Boolean)
                .join(', ') || 'Billing address not specified'}
            </span>
          </div>
          <div className="flex items-center gap-4 text-slate-500">
            {customer.company?.name && (
              <span>Company: <strong className="text-slate-700">{customer.company.name}</strong></span>
            )}
            {customer.branch?.name && (
              <span>Branch: <strong className="text-slate-700">{customer.branch.name}</strong></span>
            )}
          </div>
        </div>
      </Card>

      {/* ── Print-only header ── */}
      <div className="hidden print:block mb-4 border-b-2 border-slate-400 pb-3">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-lg font-bold text-black">{customer.name}</h1>
            <p className="text-xs text-black mt-0.5">
              {customer.type || 'Customer'} &nbsp;|&nbsp; ID: #{customer.id}
            </p>
            <div className="text-xs text-black mt-1 leading-relaxed">
              {customer.phone && <span>{customer.phone}</span>}
              {customer.email && <span> &nbsp;•&nbsp; {customer.email}</span>}
              {customer.gst_number && <div>GSTIN: {customer.gst_number}</div>}
              <div>
                {[customer.billing_street, customer.billing_city, customer.billing_state, customer.billing_pincode]
                  .filter(Boolean)
                  .join(', ') || '—'}
              </div>
            </div>
          </div>
          <div className="text-right text-xs text-black leading-relaxed">
            <p className="font-bold text-sm">{customer.company?.name || 'RaptorERP'}</p>
            {customer.branch?.name && <p>Branch: {customer.branch.name}</p>}
            <p>Statement Date: {formatDate(toLocalYmd(new Date()))}</p>
            <p>
              Period: {fromDate ? formatDate(fromDate) : 'Inception'} – {toDate ? formatDate(toDate) : 'Present'}
            </p>
            <p className="mt-1 font-bold">
              Closing Balance: {formatCurrency(Math.abs(closingBalance))}{' '}
              {closingBalance >= 0 ? 'Dr' : 'Cr'}
            </p>
          </div>
        </div>
      </div>

      {/* ── KPI cards ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 print:grid-cols-4 print:gap-2">
        <Card className="rounded-2xl border-slate-200/80 shadow-xs bg-white print:shadow-none print:border-slate-400">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Period Opening Balance
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 print:hidden">
                <FiClock size={16} />
              </div>
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {formatCurrency(Math.abs(periodOpeningBalance))}
            </p>
            <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-slate-50 font-mono">
                {periodOpeningBalance >= 0 ? 'Dr (B/F)' : 'Cr (B/F)'}
              </Badge>
              <span>{fromDate ? `As of ${formatDate(fromDate)}` : 'Initial Carryover'}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-slate-200/80 shadow-xs bg-white print:shadow-none print:border-slate-400">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Total Debits (Billed)
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 print:hidden">
                <FiTrendingUp size={16} />
              </div>
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-indigo-700">
              {formatCurrency(totalDebit)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {typeCounts.invoice + typeCounts.order} billing entr
              {typeCounts.invoice + typeCounts.order === 1 ? 'y' : 'ies'}
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-slate-200/80 shadow-xs bg-white print:shadow-none print:border-slate-400">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Total Credits (Received)
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100 print:hidden">
                <FiCheckCircle size={16} />
              </div>
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-700">
              {formatCurrency(totalCredit)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {typeCounts.payment + typeCounts.credit_note + typeCounts.sales_return} settlement entr
              {typeCounts.payment + typeCounts.credit_note + typeCounts.sales_return === 1 ? 'y' : 'ies'}
            </p>
          </CardContent>
        </Card>

        <Card
          className={`rounded-2xl border shadow-xs bg-white print:shadow-none ${
            isReceivable
              ? 'border-rose-200 bg-rose-50/20 print:bg-white print:border-black'
              : isAdvance
              ? 'border-emerald-200 bg-emerald-50/20 print:bg-white print:border-black'
              : 'border-slate-200/80 print:border-slate-400'
          }`}
        >
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Net Closing Balance
              </span>
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-lg border print:hidden ${
                  isReceivable
                    ? 'bg-rose-50 text-rose-600 border-rose-200'
                    : isAdvance
                    ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                <FiDollarSign size={16} />
              </div>
            </div>
            <p
              className={`mt-2 text-2xl font-bold tabular-nums ${
                isReceivable ? 'text-rose-600' : isAdvance ? 'text-emerald-600' : 'text-slate-900'
              }`}
            >
              {formatCurrency(Math.abs(closingBalance))}
            </p>
            <div className="mt-1 flex items-center gap-1.5 text-xs">
              <Badge
                className={`text-[10px] px-1.5 py-0 font-bold ${
                  isReceivable
                    ? 'bg-rose-100 text-rose-700 border-rose-200'
                    : isAdvance
                    ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {isReceivable ? 'Dr (Due)' : isAdvance ? 'Cr (Advance)' : 'Zero Balance'}
              </Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* True balance banner when filters active */}
      {showTrueBalanceNote && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2 print:hidden">
          <FiAlertCircle className="shrink-0 text-amber-600" size={14} />
          <span>
            Filters are active. The figures above reflect the <strong>filtered view</strong>. True
            account balance across all transactions:{' '}
            <strong>
              {formatCurrency(Math.abs(trueClosingBalance))} {trueClosingBalance >= 0 ? 'Dr' : 'Cr'}
            </strong>
            .
          </span>
        </div>
      )}

      {/* ── Filter toolbar (screen only) ── */}
      <Card className="rounded-2xl border-slate-200/80 shadow-xs bg-white print:hidden">
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-500 mr-2 flex items-center gap-1">
                  <FiCalendar size={13} /> Presets:
                </span>
                {(
                  [
                    { key: 'all', label: 'All Time' },
                    { key: 'this_fy', label: 'This FY' },
                    { key: 'this_quarter', label: 'This Quarter' },
                    { key: 'this_month', label: 'This Month' },
                    { key: 'last_30', label: 'Last 30 Days' },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => applyDatePreset(preset.key)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                      datePreset === preset.key
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                    aria-pressed={datePreset === preset.key}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {isFiltered && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={resetFilters}
                  className="h-7 text-xs text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                  title="Reset all filters (Esc)"
                >
                  Reset All Filters
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
              <div className="relative lg:col-span-4">
                <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                <Input
                  type="text"
                  placeholder="Search ref #, invoice #, particulars…"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="pl-9 h-9 rounded-xl border-slate-200 text-xs"
                  aria-label="Search transactions"
                />
              </div>

              <div className="lg:col-span-3">
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700 shadow-xs focus:border-indigo-500 focus:outline-none"
                  aria-label="Filter by transaction type"
                >
                  <option value="all">All Transaction Types</option>
                  <option value="invoice">Sales Invoices</option>
                  <option value="payment">Receipts &amp; Payments</option>
                  <option value="credit_note">Credit Notes</option>
                  <option value="sales_return">Sales Returns</option>
                  <option value="order">Sales Orders</option>
                </select>
              </div>

              <div className="lg:col-span-2 flex items-center gap-1.5">
                <span className="text-xs text-slate-500 shrink-0">From:</span>
                <Input
                  type="date"
                  value={fromDate}
                  onChange={(e) => { setFromDate(e.target.value); setDatePreset('all'); }}
                  className="h-9 rounded-xl border-slate-200 text-xs"
                  aria-label="From date"
                />
              </div>

              <div className="lg:col-span-2 flex items-center gap-1.5">
                <span className="text-xs text-slate-500 shrink-0">To:</span>
                <Input
                  type="date"
                  value={toDate}
                  onChange={(e) => { setToDate(e.target.value); setDatePreset('all'); }}
                  className="h-9 rounded-xl border-slate-200 text-xs"
                  aria-label="To date"
                />
              </div>

              <div className="lg:col-span-1 flex justify-end">
                <select
                  value={pageSize}
                  onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                  className="h-9 rounded-xl border border-slate-200 bg-white px-2 text-xs text-slate-700 shadow-xs focus:border-indigo-500 focus:outline-none"
                  aria-label="Rows per page"
                >
                  {PAGE_SIZE_OPTIONS.map((n) => (
                    <option key={n} value={n}>{n} / page</option>
                  ))}
                </select>
              </div>
            </div>

            {invalidRange && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 flex items-center gap-2">
                <FiAlertCircle size={14} className="shrink-0" />
                <span>"From" date is later than "To" date — no results will match.</span>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── Ledger Table ── */}
      <Card className="rounded-2xl border-slate-200/80 shadow-xs overflow-hidden bg-white print:shadow-none print:border-none">
        <div className="border-b border-slate-100 bg-slate-50/50 px-6 py-4 flex flex-wrap items-center justify-between gap-3 print:bg-white print:px-0 print:border-slate-400">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Ledger Entries</h3>
            <p className="text-xs text-slate-500">
              Showing {pageStart}–{pageEnd} of {filteredEntries.length} filtered
              {totalEntriesInRange !== filteredEntries.length
                ? ` (from ${totalEntriesInRange} in range)`
                : ''}{' '}
              transaction{filteredEntries.length === 1 ? '' : 's'}.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 print:hidden">
            <span className="inline-block h-2 w-2 rounded-full bg-indigo-500" />
            <span>Debit = Billed</span>
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 ml-2" />
            <span>Credit = Received</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table className="text-xs">
            <TableHeader className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur-sm text-slate-600 border-b border-slate-200">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-12 text-center font-bold">#</TableHead>
                <TableHead className="w-28 font-bold">Date</TableHead>
                <TableHead className="w-36 font-bold">Type</TableHead>
                <TableHead className="w-32 font-bold">Reference #</TableHead>
                <TableHead className="font-bold">Particulars / Narration</TableHead>
                <TableHead className="w-28 text-right font-bold">Debit (₹)</TableHead>
                <TableHead className="w-28 text-right font-bold">Credit (₹)</TableHead>
                <TableHead className="w-36 text-right font-bold">Balance (₹)</TableHead>
                <TableHead className="w-24 text-center font-bold print:hidden">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {/* Opening row */}
              <TableRow className="bg-slate-50/40 font-medium border-b border-slate-200/80 print:bg-white">
                <TableCell className="text-center text-slate-400">—</TableCell>
                <TableCell className="text-slate-500">
                  {fromDate ? formatDate(fromDate) : 'Initial'}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="text-[10px] bg-slate-100 text-slate-700 border-slate-300 print:bg-white print:text-black print:border-black">
                    Opening Balance
                  </Badge>
                </TableCell>
                <TableCell className="text-slate-400">—</TableCell>
                <TableCell className="text-slate-600 italic">
                  Balance brought forward from previous periods
                </TableCell>
                <TableCell className="text-right text-slate-500 tabular-nums">
                  {periodOpeningBalance > 0 ? formatCurrency(periodOpeningBalance) : '—'}
                </TableCell>
                <TableCell className="text-right text-slate-500 tabular-nums">
                  {periodOpeningBalance < 0 ? formatCurrency(Math.abs(periodOpeningBalance)) : '—'}
                </TableCell>
                <TableCell className="text-right font-bold tabular-nums">
                  <span className={periodOpeningBalance >= 0 ? 'text-rose-700' : 'text-emerald-700'}>
                    {formatCurrency(Math.abs(periodOpeningBalance))} {periodOpeningBalance >= 0 ? 'Dr' : 'Cr'}
                  </span>
                </TableCell>
                <TableCell className="text-center print:hidden">—</TableCell>
              </TableRow>

              {/* Transactions */}
              {paginatedEntries.map((row, idx) => {
                const cfg =
                  TYPE_CONFIG[String(row.type).toLowerCase()] || {
                    label: row.type || 'Transaction',
                    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                    printBadgeClass: 'bg-white text-black border-black',
                  };
                const hasDebit = safeNum(row.debit) > 0;
                const hasCredit = safeNum(row.credit) > 0;
                const isRowDue = row.runningBalance >= 0;
                const absoluteIndex = (safePage - 1) * pageSize + idx + 1;

                return (
                  <TableRow
                    key={row.id || absoluteIndex}
                    className="hover:bg-slate-50/70 transition-colors border-b border-slate-100"
                  >
                    <TableCell className="text-center font-mono text-slate-400">
                      {absoluteIndex}
                    </TableCell>
                    <TableCell className="font-medium text-slate-700 whitespace-nowrap">
                      {formatDate(row.date)}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${cfg.badgeClass} print:${cfg.printBadgeClass}`}
                      >
                        {cfg.label}
                      </span>
                    </TableCell>
                    <TableCell className="font-semibold text-slate-800 whitespace-nowrap">
                      {row.reference_no || `#${row.id}`}
                    </TableCell>
                    <TableCell
                      className="text-slate-600 max-w-xs truncate"
                      title={row.particulars || ''}
                    >
                      {row.particulars || '—'}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {hasDebit ? formatCurrency(row.debit) : '—'}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                      {hasCredit ? formatCurrency(row.credit) : '—'}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-bold whitespace-nowrap">
                      <span className={isRowDue ? 'text-rose-600' : 'text-emerald-600'}>
                        {formatCurrency(Math.abs(row.runningBalance))}
                        <span className="ml-1 text-[10px] font-normal uppercase text-slate-400">
                          {isRowDue ? 'Dr' : 'Cr'}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="text-center print:hidden">
                      {row.type === 'invoice' && row.source_id ? (
                        <Link
                          to={`/invoices/${row.source_id}`}
                          className="inline-flex items-center justify-center h-7 w-7 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                          title="View Invoice Details"
                          aria-label={`View invoice ${row.reference_no || row.id}`}
                        >
                          <FiExternalLink size={14} />
                        </Link>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}

              {filteredEntries.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400 mb-2">
                        <FiFileText size={24} />
                      </div>
                      <p className="font-semibold text-slate-600 text-sm">
                        No ledger transactions found
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {isFiltered
                          ? 'No entries matched your current filter criteria.'
                          : 'There are no billing or payment transactions recorded for this customer yet.'}
                      </p>
                      {isFiltered && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={resetFilters}
                          className="mt-3 rounded-lg h-8 text-xs"
                        >
                          Clear filters
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>

            <tfoot className="border-t-2 border-slate-300 bg-slate-100/70 font-bold text-slate-800 print:bg-white">
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={5} className="text-right text-xs uppercase tracking-wider text-slate-600">
                  Total for Period:
                </TableCell>
                <TableCell className="text-right tabular-nums text-indigo-800 font-bold">
                  {formatCurrency(totalDebit)}
                </TableCell>
                <TableCell className="text-right tabular-nums text-emerald-800 font-bold">
                  {formatCurrency(totalCredit)}
                </TableCell>
                <TableCell className="text-right tabular-nums font-bold">
                  <span className={closingBalance >= 0 ? 'text-rose-700' : 'text-emerald-700'}>
                    {formatCurrency(Math.abs(closingBalance))} {closingBalance >= 0 ? 'Dr' : 'Cr'}
                  </span>
                </TableCell>
                <TableCell className="print:hidden" />
              </TableRow>
            </tfoot>
          </Table>
        </div>

        {/* Pagination bar */}
        {filteredEntries.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-4 py-3 text-xs text-slate-600 print:hidden">
            <div>
              Showing <strong>{pageStart}</strong>–<strong>{pageEnd}</strong> of{' '}
              <strong>{filteredEntries.length}</strong>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="outline" size="sm"
                disabled={safePage === 1}
                onClick={() => setPage(1)}
                className="h-7 w-7 p-0 rounded-md"
                aria-label="First page"
              >
                <FiChevronsLeft size={14} />
              </Button>
              <Button
                variant="outline" size="sm"
                disabled={safePage === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-7 w-7 p-0 rounded-md"
                aria-label="Previous page"
              >
                <FiChevronLeft size={14} />
              </Button>
              <span className="px-2 tabular-nums">
                Page {safePage} / {totalPages}
              </span>
              <Button
                variant="outline" size="sm"
                disabled={safePage === totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-7 w-7 p-0 rounded-md"
                aria-label="Next page"
              >
                <FiChevronRight size={14} />
              </Button>
              <Button
                variant="outline" size="sm"
                disabled={safePage === totalPages}
                onClick={() => setPage(totalPages)}
                className="h-7 w-7 p-0 rounded-md"
                aria-label="Last page"
              >
                <FiChevronsRight size={14} />
              </Button>
            </div>
          </div>
        )}

        {/* Print footer / sign-off block */}
        <div className="hidden print:block p-8 mt-8 border-t border-slate-400 text-xs text-black">
          <div className="grid grid-cols-2 gap-12 pt-6">
            <div>
              <p className="font-semibold">Terms &amp; Notes:</p>
              <p className="text-[10px] mt-1 leading-relaxed">
                This is a computer-generated statement of account. Please notify us of any
                discrepancies within 7 days. All disputes are subject to local jurisdiction.
              </p>
            </div>
            <div className="text-right">
              <div className="h-12 border-b border-black inline-block w-48" />
              <p className="font-semibold mt-1">Authorized Signatory</p>
              <p className="text-[10px]">For {customer.company?.name || 'RaptorERP'}</p>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

export default CustomerLedgerPage;