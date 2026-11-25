import React, {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import {
  AlertCircle, ArrowLeft, Calendar, Check, CheckCircle2, ChevronDown,
  ChevronLeft, ChevronRight, Clock, Copy, CreditCard, DollarSign, Edit2,
  FileText, Mail, Package, Phone, Plus, Printer, RefreshCw, Share2, Tag,
  Trash2, Truck, User, Warehouse, X, ClipboardCheck,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { apiClient } from '../api';
import { useNotification } from '../components/NotificationContext';
import PurchasePrintA4 from '../components/invoice-print/PurchasePrintA4';
import { usePermission } from '../hooks/usePermission';
import { addAppLog } from '../services/appLogger';

/* ============================================================================
 * TYPES
 * ========================================================================== */

type ThermalFormat = '58mm' | '80mm';

interface WarehouseOption {
  id: number; name: string; code?: string | null; location?: string | null;
  company_id?: number | null; branch_id?: number | null;
}

interface Supplier {
  id: number; name: string; code?: string | null; email?: string | null;
  phone?: string | null; gstin?: string | null; gst_number?: string | null;
  pan?: string | null; address?: string | null;
  billing_street?: string | null; billing_city?: string | null;
  billing_state?: string | null; billing_country?: string | null;
  billing_pincode?: string | null;
}

interface PurchaseItem {
  id: number; product_id?: number | null; product_name?: string | null;
  product?: { id: number; name: string; sku?: string | null } | null;
  hsn_sac_code?: string | null; sku?: string | null; unit?: string | null;
  quantity: number | string; free_quantity?: number | string | null;
  received_quantity?: number | string | null;
  purchase_price: number | string;
  discount_type?: string | null; discount_amount?: number | string | null;
  gst_slab?: number | string | null;
  cgst_percent?: number | string | null; sgst_percent?: number | string | null;
  igst_percent?: number | string | null;
  total: number | string;
}

interface PurchasePayment {
  id?: number; amount: number | string;
  payment_method?: string | null; payment_direction?: string | null;
  transaction_date?: string | null; payment_date?: string | null;
  reference_no?: string | null; bank_name?: string | null;
  account_number?: string | null; remarks?: string | null;
  notes?: string | null; status?: string | null; created_at?: string | null;
}

interface GoodsReceiptItemView {
  id: number; goods_receipt_id: number; purchase_invoice_item_id: number;
  product_id?: number | null;
  product?: { id: number; name: string; sku?: string | null } | null;
  ordered_quantity: number | string; received_quantity: number | string;
  unit_price: number | string; remarks?: string | null;
}

interface GoodsReceiptView {
  id: number; receipt_number: string; warehouse_id: number;
  warehouse?: { id: number; name: string } | null;
  receipt_date: string; challan_number?: string | null; status: string;
  notes?: string | null; creator?: { id: number; name: string } | null;
  created_at: string; items?: GoodsReceiptItemView[];
}

interface PurchaseInvoice {
  id: number; purchase_number: string; bill_number?: string | null;
  reference_number?: string | null; supplier_id: number;
  supplier?: Supplier | null;
  grand_total: number | string; paid_amount: number | string;
  subtotal?: number | string | null; tax_amount?: number | string | null;
  order_discount?: number | string | null;
  packing_charges?: number | string | null;
  shipping_charges?: number | string | null;
  other_charges?: number | string | null;
  round_off?: number | string | null;
  status: string; receipt_status?: string | null; received_at?: string | null;
  payment_status: string; purchase_date: string;
  due_date?: string | null; expected_delivery_date?: string | null;
  warehouse_id?: number | null; warehouse?: string | null;
  warehouseRelation?: { id: number; name: string } | null;
  notes?: string | null; internal_remarks?: string | null;
  created_at?: string | null; updated_at?: string | null;
  items?: PurchaseItem[]; payments?: PurchasePayment[];
  goodsReceipts?: GoodsReceiptView[]; goods_receipts?: GoodsReceiptView[];
  company_id?: number;
  company?: {
    id: number; name: string; email?: string; phone?: string;
    address?: string; gstin?: string; pan?: string; city?: string;
    state?: string; pincode?: string;
  } | null;
  branch_id?: number | null;
  branch?: { id: number; name: string; address?: string; phone?: string } | string | null;
}

/* ============================================================================
 * CONSTANTS & HELPERS
 * ========================================================================== */

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank Transfer / NEFT / RTGS' },
  { value: 'upi', label: 'UPI / QR' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'credit_card', label: 'Credit / Debit Card' },
  { value: 'online', label: 'Online / Net Banking' },
  { value: 'other', label: 'Other' },
] as const;

const INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const DATE_FMT = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

function safeNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const p = Number.parseFloat(value);
    return Number.isFinite(p) ? p : 0;
  }
  return 0;
}

function getLocalToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateSafe(value: string | Date | null | undefined): string {
  if (!value) return '—';
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '—' : DATE_FMT.format(value);
  }
  const str = String(value).trim();
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (!Number.isNaN(d.getTime())) return DATE_FMT.format(d);
  }
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? '—' : DATE_FMT.format(d);
}

function formatDateTimeSafe(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const s = String(value).trim();
  // Parse date-only as LOCAL (fixes UTC shift)
  const dOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dOnly) {
    const d = new Date(Number(dOnly[1]), Number(dOnly[2]) - 1, Number(dOnly[3]));
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-IN');
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? formatDateSafe(value) : d.toLocaleString('en-IN');
}

/** UTF-8-safe base64 (fixes btoa crash on ₹/Hindi/emoji) */
function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function formatINR(v: number): string {
  return INR.format(Number.isFinite(v) ? v : 0);
}

const statusBadgeMap: Record<string, { bg: string; text: string; dot: string; label: string }> = {
  received: { bg: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-700', dot: 'bg-emerald-500', label: 'Received' },
  partially_received: { bg: 'bg-sky-50 border-sky-200', text: 'text-sky-700', dot: 'bg-sky-500', label: 'Partially Received' },
  ordered: { bg: 'bg-indigo-50 border-indigo-200', text: 'text-indigo-700', dot: 'bg-indigo-500', label: 'Ordered' },
  pending: { bg: 'bg-amber-50 border-amber-200', text: 'text-amber-700', dot: 'bg-amber-500', label: 'Pending' },
  draft: { bg: 'bg-slate-100 border-slate-200', text: 'text-slate-700', dot: 'bg-slate-400', label: 'Draft' },
  cancelled: { bg: 'bg-rose-50 border-rose-200', text: 'text-rose-700', dot: 'bg-rose-500', label: 'Cancelled' },
  completed: { bg: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-700', dot: 'bg-emerald-500', label: 'Completed' },
};

const paymentBadgeMap: Record<string, { bg: string; text: string; dot: string; label: string }> = {
  paid: { bg: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-700', dot: 'bg-emerald-500', label: 'Fully Paid' },
  partial: { bg: 'bg-sky-50 border-sky-200', text: 'text-sky-700', dot: 'bg-sky-500', label: 'Partially Paid' },
  unpaid: { bg: 'bg-amber-50 border-amber-200', text: 'text-amber-700', dot: 'bg-amber-500', label: 'Unpaid' },
  overdue: { bg: 'bg-rose-50 border-rose-200', text: 'text-rose-700', dot: 'bg-rose-500', label: 'Overdue' },
};

const PAGE_SIZE_DEFAULT = 20;

/* ============================================================================
 * PAGINATION COMPONENT
 * ========================================================================== */

function Paginator({
  page, pageSize, total, onChange,
}: { page: number; pageSize: number; total: number; onChange: (p: number) => void }) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const safe = Math.min(page, totalPages);
  return (
    <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-3 py-2 text-[11px] text-slate-600">
      <span>
        Showing {(safe - 1) * pageSize + 1}–{Math.min(safe * pageSize, total)} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button" onClick={() => onChange(safe - 1)} disabled={safe === 1}
          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 disabled:opacity-40 hover:bg-slate-100"
          aria-label="Previous page"
        >
          <ChevronLeft size={12} />
        </button>
        <span className="px-2 font-mono">{safe}/{totalPages}</span>
        <button
          type="button" onClick={() => onChange(safe + 1)} disabled={safe >= totalPages}
          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 disabled:opacity-40 hover:bg-slate-100"
          aria-label="Next page"
        >
          <ChevronRight size={12} />
        </button>
      </div>
    </div>
  );
}

/* ============================================================================
 * MAIN COMPONENT
 * ========================================================================== */

export function PurchaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showSuccess, showError } = useNotification();
  const { can, isSuperAdmin } = usePermission();

  const [purchase, setPurchase] = useState<PurchaseInvoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);

  const [isActionsOpen, setIsActionsOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement>(null);

  // GRN modal
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [receiptWarehouseId, setReceiptWarehouseId] = useState<number | ''>('');
  const [receiptDate, setReceiptDate] = useState<string>(() => getLocalToday());
  const [receiptChallan, setReceiptChallan] = useState('');
  const [receiptNotes, setReceiptNotes] = useState('');
  const [receivingQuantities, setReceivingQuantities] = useState<Record<number, string>>({});
  const [submittingReceipt, setSubmittingReceipt] = useState(false);
  const receiptModalRef = useRef<HTMLDivElement>(null);
  const receiptIdemKeyRef = useRef<string | null>(null);

  // Payment form
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('bank_transfer');
  const [paymentDate, setPaymentDate] = useState<string>(() => getLocalToday());
  const [paymentReference, setPaymentReference] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [paymentRemarks, setPaymentRemarks] = useState('');
  const [submittingPayment, setSubmittingPayment] = useState(false);

  // Print
  const [showPrintSelector, setShowPrintSelector] = useState(false);
  const printSelectorRef = useRef<HTMLDivElement>(null);

  // Inward tab
  const [inwardTab, setInwardTab] = useState<'progress' | 'history'>('progress');

  // Pagination
  const [itemsPage, setItemsPage] = useState(1);
  const [paymentsPage, setPaymentsPage] = useState(1);
  const [grnPage, setGrnPage] = useState(1);

  // Copy state
  const [copied, setCopied] = useState(false);

  const numericId = Number(id);
  const validPurchaseId = typeof id === 'string' && id.trim().length > 0 && Number.isInteger(numericId) && numericId > 0;

  const canEdit = isSuperAdmin || can('edit purchase invoices') || can('purchases.update');
  const canDelete = isSuperAdmin || can('delete purchase invoices') || can('purchases.delete');
  const canCreate = isSuperAdmin || can('create purchase invoices') || can('purchases.create');
  const canReceiveGoods = isSuperAdmin || can('edit purchase invoices') || can('wms.stock.receive') || can('purchases.update');
  const canAddPayment = isSuperAdmin || can('add purchase invoice payment') || can('edit purchase invoices');

  // Outside-click
  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setIsActionsOpen(false);
      }
    }
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  // Fetch warehouses (after purchase is loaded — scoped to its company)
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const companyId = purchase?.company_id ?? 1;
        const res = await apiClient.getWarehouses(companyId);
        const rows = res?.data?.data || res?.data || (Array.isArray(res) ? res : []);
        if (!cancelled && Array.isArray(rows)) setWarehouses(rows);
      } catch { /* silent */ }
    };
    void run();
    return () => { cancelled = true; };
  }, [purchase?.company_id]);

  // Load purchase with abort
  const loadPurchase = useCallback(async () => {
    if (!validPurchaseId) {
      setError('Invalid purchase invoice ID.');
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    try {
      setLoading(true);
      setError(null);
      const res = await apiClient.getPurchaseInvoice(numericId);
      if (ctrl.signal.aborted) return;
      const data: PurchaseInvoice = res?.data || res;
      if (!data || !data.id) throw new Error('Purchase invoice record not found.');
      setPurchase(data);
      if (data.warehouse_id) setReceiptWarehouseId(data.warehouse_id);
    } catch (err: any) {
      if (ctrl.signal.aborted) return;
      const msg = err?.response?.data?.message || err?.message || 'Failed to load purchase invoice.';
      setError(msg);
      showError('Load Error', msg);
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
    return () => ctrl.abort();
  }, [numericId, validPurchaseId, showError]);

  useEffect(() => {
    const clean = void loadPurchase();
    return () => { /* abort handled internally */ };
  }, [loadPurchase]);

  // Modals: focus trap + Escape
  useEffect(() => {
    if (!isReceiptModalOpen && !showPrintSelector) return;
    const el = isReceiptModalOpen ? receiptModalRef.current : printSelectorRef.current;
    el?.querySelector<HTMLElement>('button, input, select, textarea, [href]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isReceiptModalOpen && !submittingReceipt) setIsReceiptModalOpen(false);
        if (showPrintSelector) setShowPrintSelector(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isReceiptModalOpen, showPrintSelector, submittingReceipt]);

  // Financials
  const grandTotal = useMemo(() => safeNumber(purchase?.grand_total), [purchase?.grand_total]);
  const paidAmount = useMemo(() => safeNumber(purchase?.paid_amount), [purchase?.paid_amount]);
  const subtotal = useMemo(() => safeNumber(purchase?.subtotal), [purchase?.subtotal]);
  const taxAmount = useMemo(() => safeNumber(purchase?.tax_amount), [purchase?.tax_amount]);
  const discountAmount = useMemo(
    () => safeNumber(purchase?.order_discount || (purchase as any)?.general_discount_amount),
    [purchase?.order_discount, purchase]
  );
  const remainingAmount = useMemo(() => Math.max(0, grandTotal - paidAmount), [grandTotal, paidAmount]);
  const isFullyPaid = useMemo(() => remainingAmount <= 0.005 && grandTotal > 0, [remainingAmount, grandTotal]);
  const paymentProgress = useMemo(() => grandTotal <= 0 ? 0 : Math.min(100, Math.max(0, (paidAmount / grandTotal) * 100)), [grandTotal, paidAmount]);

  // Inward fulfillment
  const { totalOrderedQty, totalReceivedQty, totalRemainingQty, fulfillmentPercent, isFullyReceived } = useMemo(() => {
    let ordered = 0, received = 0;
    (purchase?.items || []).forEach((it) => {
      const q = safeNumber(it.quantity);
      const r = safeNumber(it.received_quantity);
      ordered += q;
      received += Math.min(q, r);
    });
    const remaining = Math.max(0, ordered - received);
    const percent = ordered > 0 ? Math.min(100, (received / ordered) * 100) : 0;
    return {
      totalOrderedQty: ordered, totalReceivedQty: received, totalRemainingQty: remaining,
      fulfillmentPercent: percent, isFullyReceived: ordered > 0 && remaining <= 0.001,
    };
  }, [purchase?.items]);

  // Paginated slices
  const itemsList = purchase?.items || [];
  const paymentsList = purchase?.payments || [];
  const receiptsList = purchase?.goodsReceipts || purchase?.goods_receipts || [];

  const paginatedItems = useMemo(
    () => itemsList.slice((itemsPage - 1) * PAGE_SIZE_DEFAULT, itemsPage * PAGE_SIZE_DEFAULT),
    [itemsList, itemsPage]
  );
  const paginatedPayments = useMemo(
    () => paymentsList.slice((paymentsPage - 1) * 10, paymentsPage * 10),
    [paymentsList, paymentsPage]
  );
  const paginatedReceipts = useMemo(
    () => receiptsList.slice((grnPage - 1) * 10, grnPage * 10),
    [receiptsList, grnPage]
  );

  // Open receipt modal — generate idempotency key ONCE
  const openReceiptModal = useCallback(() => {
    if (!purchase?.items) return;
    const initQty: Record<number, string> = {};
    purchase.items.forEach((it) => {
      const rem = Math.max(0, safeNumber(it.quantity) - safeNumber(it.received_quantity));
      initQty[it.id] = rem > 0 ? String(rem) : '0';
    });
    setReceivingQuantities(initQty);
    setReceiptDate(getLocalToday());
    setReceiptChallan('');
    setReceiptNotes('');
    if (purchase.warehouse_id) setReceiptWarehouseId(purchase.warehouse_id);
    else if (warehouses.length > 0) setReceiptWarehouseId(warehouses[0].id);
    else setReceiptWarehouseId('');
    receiptIdemKeyRef.current = `grn-${purchase.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setIsReceiptModalOpen(true);
  }, [purchase, warehouses]);

  const closeReceiptModal = useCallback(() => {
    setIsReceiptModalOpen(false);
    setReceivingQuantities({});
    receiptIdemKeyRef.current = null;
  }, []);

  const handleFillAllRemaining = useCallback(() => {
    if (!purchase?.items) return;
    const m: Record<number, string> = {};
    purchase.items.forEach((it) => {
      m[it.id] = String(Math.max(0, safeNumber(it.quantity) - safeNumber(it.received_quantity)));
    });
    setReceivingQuantities(m);
  }, [purchase?.items]);

  const handleSubmitGoodsReceipt = useCallback(async () => {
    if (!purchase?.id || submittingReceipt) return;
    if (!receiptWarehouseId) {
      showError('Warehouse Required', 'Please select a destination warehouse for goods inward.');
      return;
    }
    const payloadItems: Array<{ purchase_invoice_item_id: number; received_quantity: number }> = [];
    let hasNonZero = false;
    for (const item of purchase.items || []) {
      const entered = safeNumber(receivingQuantities[item.id] || '0');
      const remaining = Math.max(0, safeNumber(item.quantity) - safeNumber(item.received_quantity));
      if (entered > remaining + 0.0001) {
        showError('Quantity Exceeded', `Cannot receive ${entered} for "${item.product_name}". Max is ${remaining}.`);
        return;
      }
      if (entered > 0) {
        hasNonZero = true;
        payloadItems.push({ purchase_invoice_item_id: item.id, received_quantity: entered });
      }
    }
    if (!hasNonZero) {
      showError('No Quantities Entered', 'Enter a received quantity greater than 0 for at least one item.');
      return;
    }
    try {
      setSubmittingReceipt(true);
      const idem = receiptIdemKeyRef.current || `grn-${purchase.id}-${Date.now()}`;
      const res = await apiClient.createPurchaseGoodsReceipt(purchase.id, {
        warehouse_id: Number(receiptWarehouseId),
        receipt_date: receiptDate || getLocalToday(),
        challan_number: receiptChallan.trim() || undefined,
        notes: receiptNotes.trim() || undefined,
        items: payloadItems,
      }, idem);
      const data = res?.data || res;
      if (data?.purchase) setPurchase(data.purchase);
      else await loadPurchase();
      showSuccess('Goods Receipt Created', `Successfully created goods receipt and updated warehouse stock.`);
      closeReceiptModal();
      setInwardTab('history');
      addAppLog({ module: 'Purchases', action: 'CREATE_GOODS_RECEIPT', status: 'success', message: `Goods receipt recorded for ${purchase.purchase_number}` });
    } catch (err: any) {
      showError('Receipt Error', err?.response?.data?.message || err?.message || 'Failed to create goods receipt.');
    } finally {
      setSubmittingReceipt(false);
    }
  }, [purchase, submittingReceipt, receiptWarehouseId, receivingQuantities, receiptDate, receiptChallan, receiptNotes, loadPurchase, showSuccess, showError, closeReceiptModal]);

  // Payment — validates overpayment
  const handleRecordPayment = useCallback(async () => {
    if (!purchase?.id || submittingPayment) return;
    const amt = safeNumber(paymentAmount);
    if (amt <= 0) { showError('Invalid Amount', 'Please enter a valid amount greater than zero.'); return; }
    if (amt > remainingAmount + 0.01) {
      showError('Exceeds Balance', `Cannot pay more than the outstanding balance of ${formatINR(remainingAmount)}.`);
      return;
    }
    try {
      setSubmittingPayment(true);
      const ref = paymentReference.trim() || undefined;
      const res = await apiClient.addPurchaseInvoicePayment(purchase.id, {
        amount: amt,
        payment_method: paymentMethod,
        payment_date: paymentDate || getLocalToday(),
        reference_no: ref,
        reference: ref,          // backward-compat alias
        bank_name: bankName.trim() || undefined,
        account_number: accountNumber.trim() || undefined,
        notes: paymentRemarks.trim() || undefined,
      } as any);
      const updated = res?.data || res;
      if (updated && updated.id) setPurchase(updated);
      else await loadPurchase();
      setPaymentAmount(''); setPaymentReference(''); setPaymentRemarks('');
      setBankName(''); setAccountNumber('');
      showSuccess('Payment Recorded', `Recorded ${formatINR(amt)} successfully.`);
      addAppLog({ module: 'Purchases', action: 'RECORD_PAYMENT', status: 'success', message: `Payment of ${formatINR(amt)} for ${purchase.purchase_number}` });
    } catch (err: any) {
      showError('Payment Error', err?.response?.data?.message || err?.message || 'Failed to record payment.');
    } finally {
      setSubmittingPayment(false);
    }
  }, [purchase, submittingPayment, paymentAmount, paymentMethod, paymentDate, paymentReference, bankName, accountNumber, paymentRemarks, remainingAmount, loadPurchase, showSuccess, showError]);

  // Mark fully paid (with confirm)
  const handleMarkPaid = useCallback(async () => {
    if (!purchase?.id || submittingPayment || remainingAmount <= 0) return;
    if (!window.confirm(`Mark this invoice fully paid with a payment of ${formatINR(remainingAmount)} (Cash)? This cannot be undone.`)) return;
    try {
      setSubmittingPayment(true);
      const res = await apiClient.addPurchaseInvoicePayment(purchase.id, {
        amount: remainingAmount,
        payment_method: 'cash',
        payment_date: getLocalToday(),
        reference_no: 'Full Settlement',
        notes: 'Marked as paid from Purchase View',
      } as any);
      const updated = res?.data || res;
      if (updated && updated.id) setPurchase(updated);
      else await loadPurchase();
      showSuccess('Fully Paid', 'Purchase invoice marked as fully paid.');
      addAppLog({ module: 'Purchases', action: 'MARK_PAID', status: 'success', message: `Marked ${purchase.purchase_number} as paid` });
    } catch (err: any) {
      showError('Payment Error', err?.response?.data?.message || 'Failed to settle invoice.');
    } finally {
      setSubmittingPayment(false);
    }
  }, [purchase, submittingPayment, remainingAmount, loadPurchase, showSuccess, showError]);

  const handleDuplicate = useCallback(async () => {
    if (!purchase?.id) return;
    setIsActionsOpen(false);
    try {
      const res = await apiClient.duplicatePurchase(purchase.id);
      const np = res?.data || res;
      showSuccess('Duplicated', `New purchase record ${np?.purchase_number || ''} created.`);
      navigate(np?.id ? `/purchases/${np.id}` : '/purchases');
    } catch (err: any) {
      showError('Duplicate Failed', err?.response?.data?.message || 'Failed to duplicate purchase.');
    }
  }, [purchase?.id, navigate, showSuccess, showError]);

  const handleDelete = useCallback(async () => {
    if (!purchase?.id) return;
    setIsActionsOpen(false);
    if (!window.confirm(`Delete purchase ${purchase.purchase_number}? This reverses stock and cannot be undone.`)) return;
    try {
      await apiClient.deletePurchaseInvoice(purchase.id);
      addAppLog({ module: 'Purchases', action: 'DELETE', status: 'success', message: `Deleted ${purchase.purchase_number}` });
      showSuccess('Deleted', `Purchase ${purchase.purchase_number} deleted.`);
      navigate('/purchases');
    } catch (err: any) {
      showError('Delete Failed', err?.response?.data?.message || 'Failed to delete purchase.');
    }
  }, [purchase, navigate, showSuccess, showError]);

  const handleShareWhatsApp = useCallback(() => {
    if (!purchase) return;
    setIsActionsOpen(false);
    const lines: string[] = [
      `*PURCHASE ORDER / BILL DETAILS*`,
      `*PO / Bill #:* ${purchase.purchase_number}`,
      purchase.bill_number ? `*Vendor Bill #:* ${purchase.bill_number}` : '',
      `*Supplier:* ${purchase.supplier?.name || 'Vendor'}`,
      `*Date:* ${formatDateSafe(purchase.purchase_date)}`,
      purchase.due_date ? `*Due Date:* ${formatDateSafe(purchase.due_date)}` : '',
      `*Status:* ${purchase.status?.toUpperCase() || 'ORDERED'}`,
      `*Payment:* ${purchase.payment_status?.toUpperCase() || 'UNPAID'}`,
      `--------------------------`,
      `*Grand Total:* ${formatINR(grandTotal)}`,
      `*Paid:* ${formatINR(paidAmount)}`,
      `*Balance Due:* ${formatINR(remainingAmount)}`,
      `--------------------------`,
    ].filter(Boolean);

    if (purchase.items?.length) {
      lines.push(`*Items Summary:*`);
      purchase.items.slice(0, 5).forEach((it, i) => {
        lines.push(`${i + 1}. ${it.product_name || 'Product'} × ${it.quantity} ${it.unit || ''} = ${formatINR(safeNumber(it.total))}`);
      });
      if (purchase.items.length > 5) lines.push(`... and ${purchase.items.length - 5} more line item(s).`);
    }
    const text = encodeURIComponent(lines.join('\n'));
    const phone = purchase.supplier?.phone ? String(purchase.supplier.phone).replace(/[^0-9]/g, '') : '';
    window.open(phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
  }, [purchase, grandTotal, paidAmount, remainingAmount]);

  // A4 print — actually prints the hidden A4 template
  const printA4 = useCallback(() => {
    const el = document.getElementById('print-a4-area');
    if (el) {
      // Unhide during print (handled via @media print CSS block below)
      window.print();
    } else {
      window.print();
    }
  }, []);

  // Thermal print (utf-8 safe)
  const printThermal = useCallback((format: ThermalFormat = '80mm') => {
    if (!purchase) return;
    const colWidth = format === '58mm' ? 32 : 48;
    const divider = '-'.repeat(colWidth);
    let txt = '';
    txt += `\x1B\x40\x1B\x61\x01`;
    txt += `${purchase.company?.name || 'NIXA ERP'}\n`;
    txt += `PURCHASE BILL / INWARD\n${purchase.purchase_number}\n${divider}\n`;
    txt += `\x1B\x61\x00`;
    txt += `Date: ${formatDateSafe(purchase.purchase_date)}\n`;
    if (purchase.bill_number) txt += `Bill #: ${purchase.bill_number}\n`;
    txt += `Supplier: ${purchase.supplier?.name || 'Supplier'}\n${divider}\n`;
    purchase.items?.forEach((it) => {
      const name = (it.product_name || 'Item').slice(0, Math.max(1, colWidth - 14));
      const amt = `Rs ${safeNumber(it.total).toFixed(2)}`;
      txt += `${name.padEnd(Math.max(1, colWidth - amt.length))}${amt}\n`;
      txt += `  ${it.quantity} ${it.unit || ''} @ Rs ${safeNumber(it.purchase_price).toFixed(2)}\n`;
    });
    txt += `${divider}\n`;
    txt += `Subtotal:      Rs ${subtotal.toFixed(2)}\n`;
    if (taxAmount > 0) txt += `Tax:           Rs ${taxAmount.toFixed(2)}\n`;
    txt += `Grand Total:   Rs ${grandTotal.toFixed(2)}\n`;
    txt += `Paid Amount:   Rs ${paidAmount.toFixed(2)}\n`;
    txt += `Balance Due:   Rs ${remainingAmount.toFixed(2)}\n`;
    txt += `${divider}\n\x1B\x61\x01`;
    txt += `Godown Inward Verified\n\n\n\n\x1D\x56\x41\x00`;

    try {
      const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent || '');
      if (isMobile) {
        // utf-8 safe base64
        const b64 = utf8ToBase64(txt);
        window.location.href = `intent:${b64}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
      } else {
        // Desktop fallback: new window with monospace thermal-style preview
        const w = window.open('', '_blank', 'width=400,height=700');
        if (!w) { showError('Pop-up Blocked', 'Allow pop-ups to preview thermal receipt.'); return; }
        w.document.write(`<pre style="font-family:monospace;font-size:12px;padding:8px;">${txt.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')}</pre>`);
        w.document.close();
        w.focus();
        setTimeout(() => { w.print(); w.close(); }, 300);
      }
    } catch (e: any) {
      showError('Print Failed', e?.message || 'Unable to open print dialog.');
    } finally {
      setShowPrintSelector(false);
    }
  }, [purchase, subtotal, taxAmount, grandTotal, paidAmount, remainingAmount, showError]);

  const handleCopyPoNumber = useCallback(() => {
    if (!purchase?.purchase_number) return;
    navigator.clipboard?.writeText(purchase.purchase_number)
      .then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })
      .catch(() => showError('Copy Failed', 'Clipboard access blocked.'));
  }, [purchase?.purchase_number, showError]);

  /* ===== LOADING ===== */
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-6 animate-pulse">
          <div className="flex items-center gap-4">
            <div className="h-10 w-10 bg-slate-200 rounded-xl" />
            <div className="h-8 w-64 bg-slate-200 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="bg-white rounded-xl p-5 border border-slate-200">
                <div className="h-4 w-20 bg-slate-100 rounded mb-3" />
                <div className="h-7 w-28 bg-slate-200 rounded" />
              </div>
            ))}
          </div>
          <div className="bg-white rounded-xl p-6 h-72 border border-slate-200" />
        </div>
      </div>
    );
  }

  if (error || !purchase) {
    return (
      <div className="min-h-screen bg-slate-50 p-4 sm:p-6 flex items-center justify-center">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 max-w-md w-full text-center">
          <div className="w-14 h-14 bg-rose-50 text-rose-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <AlertCircle size={28} />
          </div>
          <h2 className="text-lg font-bold text-slate-900 mb-1.5">Purchase Not Found</h2>
          <p className="text-sm text-slate-500 mb-6">{error || 'The requested purchase invoice does not exist or has been deleted.'}</p>
          <Link to="/purchases" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition">
            <ArrowLeft size={16} /> Back to Purchases
          </Link>
        </div>
      </div>
    );
  }

  const rawStatus = String(purchase.status || 'draft').toLowerCase();
  const rawPaymentStatus = String(purchase.payment_status || 'unpaid').toLowerCase();
  const statusBadge = statusBadgeMap[rawStatus] || statusBadgeMap.draft;
  const paymentBadge = paymentBadgeMap[rawPaymentStatus] || paymentBadgeMap.unpaid;

  const paymentAmountNum = Number(paymentAmount);
  const paymentInvalid =
    !paymentAmount.trim() ||
    !Number.isFinite(paymentAmountNum) ||
    paymentAmountNum <= 0 ||
    paymentAmountNum > remainingAmount + 0.01;

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8 print:bg-white print:p-0">
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #print-a4-area, #print-a4-area * { visibility: visible !important; }
          #print-a4-area {
            display: block !important;
            position: absolute !important;
            left: 0; top: 0; width: 100%;
          }
          .no-print { display: none !important; }
        }
      `}</style>

      <div className="max-w-7xl mx-auto space-y-6 print:max-w-full">
        {/* Breadcrumb */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 no-print">
          <div className="flex items-center gap-2">
            <Link to="/purchases" className="hover:text-indigo-600 transition flex items-center gap-1 font-medium">
              <ArrowLeft size={14} /> Purchases
            </Link>
            <span>/</span>
            <span className="font-semibold text-slate-800 font-mono">{purchase.purchase_number}</span>
            <button
              onClick={handleCopyPoNumber}
              className="ml-1 rounded-md p-1 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition"
              aria-label="Copy purchase number"
              title="Copy PO number"
            >
              {copied ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
            </button>
          </div>
          <div className="flex items-center gap-2 text-slate-400">
            <span>Created {formatDateTimeSafe(purchase.created_at)}</span>
            {purchase.updated_at && <><span>·</span><span>Updated {formatDateTimeSafe(purchase.updated_at)}</span></>}
          </div>
        </div>

        {/* Header */}
        <section className="relative overflow-hidden rounded-2xl md:rounded-3xl border border-slate-800/10 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 p-6 md:p-8 text-white shadow-xl no-print">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-indigo-500/20 blur-3xl" />
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex items-start gap-4">
              <button
                type="button"
                onClick={() => navigate('/purchases')}
                className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition flex items-center justify-center shrink-0"
                title="Back to Purchases"
              >
                <ArrowLeft size={20} />
              </button>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-white">
                    {purchase.purchase_number}
                  </h1>
                  <button
                    onClick={handleCopyPoNumber}
                    className="rounded-md p-1.5 text-slate-300 hover:text-white hover:bg-white/10 transition"
                    title="Copy PO number"
                  >
                    {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                  </button>
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border backdrop-blur ${statusBadge.bg} ${statusBadge.text}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dot}`} />
                    {statusBadge.label}
                  </span>
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border backdrop-blur ${paymentBadge.bg} ${paymentBadge.text}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${paymentBadge.dot}`} />
                    {paymentBadge.label}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-y-1 gap-x-3 text-xs sm:text-sm text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <User size={14} className="text-indigo-400" />
                    <span>Supplier: <strong className="text-white font-medium">{purchase.supplier?.name || 'Walk-in Vendor'}</strong></span>
                  </span>
                  <span>·</span>
                  <span className="flex items-center gap-1.5">
                    <Calendar size={14} className="text-indigo-400" />
                    <span>Purchased {formatDateSafe(purchase.purchase_date)}</span>
                  </span>
                  {purchase.due_date && (
                    <>
                      <span>·</span>
                      <span className="flex items-center gap-1.5">
                        <Clock size={14} className="text-amber-400" />
                        <span>Due {formatDateSafe(purchase.due_date)}</span>
                      </span>
                    </>
                  )}
                  {purchase.bill_number && (
                    <>
                      <span>·</span>
                      <span className="font-mono bg-white/10 px-2 py-0.5 rounded text-white border border-white/15 text-xs">
                        Bill: {purchase.bill_number}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
              {!isFullyReceived && canReceiveGoods && (
                <button
                  type="button"
                  onClick={openReceiptModal}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-b from-indigo-500 to-indigo-600 hover:from-indigo-400 hover:to-indigo-500 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-lg shadow-indigo-600/30 transition"
                >
                  <Truck size={16} /> Receive Goods (GRN)
                </button>
              )}
              {!isFullyPaid && canAddPayment && (
                <button
                  type="button"
                  onClick={handleMarkPaid}
                  disabled={submittingPayment}
                  className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-lg shadow-emerald-500/20 transition disabled:opacity-50"
                >
                  <CheckCircle2 size={16} /> Mark as Paid
                </button>
              )}
              {canEdit && (
                <Link
                  to={`/purchases/${purchase.id}/edit`}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-medium flex items-center gap-2 transition backdrop-blur border border-white/10"
                >
                  <Edit2 size={15} /> Edit
                </Link>
              )}
              <div className="relative" ref={actionsMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsActionsOpen((v) => !v)}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-medium flex items-center gap-1.5 transition backdrop-blur border border-white/10"
                  aria-expanded={isActionsOpen}
                  aria-haspopup="true"
                >
                  <span>More</span>
                  <ChevronDown size={14} className="text-slate-300" />
                </button>
                {isActionsOpen && (
                  <div className="absolute right-0 top-full mt-2 w-52 rounded-2xl border border-slate-200 bg-white shadow-2xl py-2 z-50 text-xs text-slate-800">
                    <button
                      type="button"
                      onClick={() => { setIsActionsOpen(false); setShowPrintSelector(true); }}
                      className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center gap-2.5 transition"
                    >
                      <Printer size={15} className="text-slate-500" />
                      <span>Print Document</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleShareWhatsApp}
                      className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center gap-2.5 transition text-emerald-600 font-medium"
                    >
                      <Share2 size={15} />
                      <span>Share on WhatsApp</span>
                    </button>
                    {canCreate && (
                      <button
                        type="button"
                        onClick={handleDuplicate}
                        className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center gap-2.5 transition text-indigo-600 font-medium"
                      >
                        <Copy size={15} />
                        <span>Duplicate Purchase</span>
                      </button>
                    )}
                    <div className="my-1.5 border-t border-slate-100" />
                    {canDelete && (
                      <button
                        type="button"
                        onClick={handleDelete}
                        className="w-full px-4 py-2.5 text-left text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 transition font-medium"
                      >
                        <Trash2 size={15} />
                        <span>Delete Purchase</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Payment Progress inside Hero */}
          <div className="mt-6 pt-5 border-t border-white/10">
            <div className="flex items-center justify-between mb-2 text-xs sm:text-sm">
              <span className="text-slate-300">Payment Settlement Progress</span>
              <span className="font-semibold text-white">{paymentProgress.toFixed(0)}%</span>
            </div>
            <div className="h-2 bg-white/15 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-400 rounded-full transition-all duration-500"
                style={{ width: `${paymentProgress}%` }}
              />
            </div>
            <div className="mt-2.5 flex flex-wrap justify-between gap-2 text-xs text-slate-300">
              <span>Paid: <strong className="text-white font-mono">{formatINR(paidAmount)}</strong></span>
              <span>Total: <strong className="text-white font-mono">{formatINR(grandTotal)}</strong></span>
              <span>Remaining: <strong className={remainingAmount > 0 ? "text-amber-300 font-mono" : "text-emerald-300 font-mono"}>{formatINR(remainingAmount)}</strong></span>
            </div>
          </div>
        </section>

        {/* KPI cards */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4 no-print">
          <div className="group relative overflow-hidden bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-md">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-[0.14em] block mb-1">Grand Total</span>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 font-mono">{formatINR(grandTotal)}</div>
            <p className="text-xs text-slate-500 mt-1.5">{purchase.items?.length || 0} line item(s)</p>
          </div>
          <div className="group relative overflow-hidden bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-md">
            <span className="text-[11px] font-semibold text-emerald-600 uppercase tracking-[0.14em] block mb-1">Paid to Date</span>
            <div className="text-xl sm:text-2xl font-bold text-emerald-600 font-mono">{formatINR(paidAmount)}</div>
            <p className="text-xs text-slate-500 mt-1.5">{paymentProgress.toFixed(0)}% settled</p>
          </div>
          <div className="group relative overflow-hidden bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-md">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-[0.14em] block mb-1">Remaining Due</span>
            <div className={`text-xl sm:text-2xl font-bold font-mono ${remainingAmount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
              {formatINR(remainingAmount)}
            </div>
            <p className="text-xs text-slate-500 mt-1.5">{isFullyPaid ? 'Settled in full' : `${(100 - paymentProgress).toFixed(0)}% balance pending`}</p>
          </div>
          <div className="group relative overflow-hidden bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-md">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-[0.14em] block mb-1">Goods Inward Status</span>
            <div className="mt-1">
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${isFullyReceived ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : totalReceivedQty > 0 ? 'bg-sky-50 text-sky-700 border border-sky-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                {isFullyReceived ? 'Fully Received' : totalReceivedQty > 0 ? 'Partial Inward' : 'Pending Receipt'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1.5 font-mono">{totalReceivedQty} / {totalOrderedQty} units received</p>
          </div>
          <div className="group relative overflow-hidden bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-md col-span-2 sm:col-span-1">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-[0.14em] block mb-1">Target Godown</span>
            <div className="text-base font-bold text-slate-800 truncate" title={purchase.warehouse || 'Central Godown'}>
              {purchase.warehouse || purchase.warehouseRelation?.name || 'Central Godown'}
            </div>
            <p className="text-xs text-slate-500 mt-1.5 truncate">
              {typeof purchase.branch === 'string' ? purchase.branch : purchase.branch?.name || 'Main Branch'}
            </p>
          </div>
        </section>

        {/* Goods Receipt section */}
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 sm:p-6 no-print space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0"><Truck size={20} /></div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Goods Receipt & Warehouse Inward</h2>
                <p className="text-xs text-slate-500 mt-0.5">Traceable stock receiving and verified inventory ledger entries</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="bg-slate-100 p-0.5 rounded-lg flex items-center text-xs font-semibold">
                <button type="button" onClick={() => setInwardTab('progress')}
                  className={`px-3 py-1.5 rounded-md transition ${inwardTab === 'progress' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
                  Items Progress
                </button>
                <button type="button" onClick={() => setInwardTab('history')}
                  className={`px-3 py-1.5 rounded-md transition flex items-center gap-1.5 ${inwardTab === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
                  <span>Receipts</span>
                  {receiptsList.length > 0 && (
                    <span className="px-1.5 py-0.2 bg-indigo-100 text-indigo-700 rounded-full text-[10px]">{receiptsList.length}</span>
                  )}
                </button>
              </div>
              {!isFullyReceived && canReceiveGoods && (
                <button type="button" onClick={openReceiptModal}
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 transition shadow-sm">
                  <Plus size={14} /> New GRN
                </button>
              )}
            </div>
          </div>

          {inwardTab === 'progress' && (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 uppercase tracking-wide border-y border-slate-100 font-semibold text-[11px]">
                      <th className="py-2.5 px-3 text-left">Product Item</th>
                      <th className="py-2.5 px-2 text-center w-24">HSN/SAC</th>
                      <th className="py-2.5 px-3 text-right w-24">Ordered</th>
                      <th className="py-2.5 px-3 text-right w-28">Received</th>
                      <th className="py-2.5 px-3 text-right w-28">Remaining</th>
                      <th className="py-2.5 px-3 text-center w-36">Inward Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {itemsList.map((it) => {
                      const ord = safeNumber(it.quantity);
                      const rec = safeNumber(it.received_quantity);
                      const rem = Math.max(0, ord - rec);
                      const isComplete = ord > 0 && rem <= 0.001;
                      const hasPartial = rec > 0 && !isComplete;
                      return (
                        <tr key={it.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-3 text-slate-800">
                            <span className="font-semibold text-slate-900 block">{it.product_name || `Item #${it.id}`}</span>
                            {it.sku && <span className="text-[11px] font-mono text-slate-400">SKU: {it.sku}</span>}
                          </td>
                          <td className="py-3 px-2 text-center font-mono text-slate-500">{it.hsn_sac_code || '—'}</td>
                          <td className="py-3 px-3 text-right font-semibold text-slate-800 font-mono">{ord} <span className="text-[10px] text-slate-400 font-normal">{it.unit || ''}</span></td>
                          <td className="py-3 px-3 text-right font-bold text-emerald-700 font-mono">{rec}</td>
                          <td className="py-3 px-3 text-right font-mono font-semibold">
                            <span className={rem > 0 ? 'text-amber-700' : 'text-slate-400'}>{rem}</span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${isComplete ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : hasPartial ? 'bg-sky-50 text-sky-700 border border-sky-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                              {isComplete && <Check size={11} />}
                              {isComplete ? 'Fully Inwarded' : hasPartial ? 'Partially Inwarded' : 'Awaiting Receipt'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-700">Overall Inward Fulfillment:</span>
                  <span className="font-bold text-slate-900 font-mono">{fulfillmentPercent.toFixed(1)}%</span>
                </div>
                <div className="w-full sm:w-64 h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div className="h-full bg-indigo-600 rounded-full transition-all duration-300" style={{ width: `${fulfillmentPercent}%` }} />
                </div>
                <div className="text-slate-500 font-mono">{totalRemainingQty > 0 ? `${totalRemainingQty} units pending` : 'All items in godown'}</div>
              </div>
            </div>
          )}

          {inwardTab === 'history' && (
            <div className="space-y-3">
              {paginatedReceipts.length > 0 ? (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {paginatedReceipts.map((grn) => (
                    <div key={grn.id} className="p-4 bg-white hover:bg-slate-50/70 transition">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-xs text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">{grn.receipt_number}</span>
                          <span className="text-xs text-slate-500">Date: <strong className="text-slate-800">{formatDateSafe(grn.receipt_date)}</strong></span>
                          {grn.challan_number && <span className="text-xs text-slate-500 font-mono">Challan: <strong className="text-slate-800">{grn.challan_number}</strong></span>}
                        </div>
                        <div className="flex items-center gap-3 text-xs text-slate-500">
                          <span className="flex items-center gap-1"><Warehouse size={13} className="text-slate-400" /><span>{grn.warehouse?.name || 'Godown'}</span></span>
                          {grn.creator?.name && <span className="flex items-center gap-1"><User size={13} className="text-slate-400" /><span>{grn.creator.name}</span></span>}
                        </div>
                      </div>
                      {grn.items?.length ? (
                        <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap gap-2 text-[11px]">
                          {grn.items.map((gi) => (
                            <span key={gi.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              <span>{gi.product?.name || `Item #${gi.purchase_invoice_item_id}`}:</span>
                              <strong className="text-emerald-700 font-mono">+{gi.received_quantity}</strong>
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {grn.notes && <p className="text-[11px] text-slate-500 italic mt-2">Note: {grn.notes}</p>}
                    </div>
                  ))}
                  <Paginator page={grnPage} pageSize={10} total={receiptsList.length} onChange={setGrnPage} />
                </div>
              ) : (
                <div className="py-8 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                  <Package size={28} className="mx-auto text-slate-300 mb-2" />
                  <p className="font-semibold text-slate-600">No goods receipts issued yet</p>
                  <p className="text-slate-400 mt-0.5">Click "New GRN" to record the first shipment into your warehouse.</p>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Items */}
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden no-print">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Purchased Items</h2>
              <p className="text-xs text-slate-500 mt-0.5">Itemized lines with rates, discounts, taxes, and values</p>
            </div>
            <span className="text-xs font-semibold text-slate-500 font-mono">{itemsList.length} line item(s)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-500 uppercase tracking-wide border-b border-slate-100 font-semibold text-[11px]">
                  <th className="py-3 px-3 text-center w-10">#</th>
                  <th className="py-3 px-3 text-left">Description</th>
                  <th className="py-3 px-2 text-center w-24">HSN/SAC</th>
                  <th className="py-3 px-3 text-right w-20">Ordered</th>
                  <th className="py-3 px-3 text-right w-20">Inward</th>
                  <th className="py-3 px-3 text-right w-24">Rate (₹)</th>
                  <th className="py-3 px-2 text-right w-20">Disc</th>
                  <th className="py-3 px-2 text-right w-16">GST %</th>
                  <th className="py-3 px-3 text-right w-28">Total (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedItems.length > 0 ? paginatedItems.map((item, i) => {
                  const absoluteIdx = (itemsPage - 1) * PAGE_SIZE_DEFAULT + i + 1;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 text-center text-slate-400 font-mono">{absoluteIdx}</td>
                      <td className="py-3 px-3 text-slate-800">
                        <span className="font-semibold text-slate-900 block">{item.product_name || `Item #${item.id}`}</span>
                        {item.sku && <span className="text-[11px] font-mono text-slate-400">SKU: {item.sku}</span>}
                      </td>
                      <td className="py-3 px-2 text-center font-mono text-slate-500">{item.hsn_sac_code || '—'}</td>
                      <td className="py-3 px-3 text-right font-semibold text-slate-800 font-mono">{item.quantity} <span className="text-[10px] text-slate-400 font-normal">{item.unit || ''}</span></td>
                      <td className="py-3 px-3 text-right font-mono font-semibold">
                        <span className={safeNumber(item.received_quantity) > 0 ? 'text-emerald-700' : 'text-slate-400'}>{safeNumber(item.received_quantity)}</span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-700">{formatINR(safeNumber(item.purchase_price))}</td>
                      <td className="py-3 px-2 text-right font-mono text-slate-500">{safeNumber(item.discount_amount) > 0 ? `-${formatINR(safeNumber(item.discount_amount))}` : '—'}</td>
                      <td className="py-3 px-2 text-right font-mono text-slate-600">{safeNumber(item.gst_slab) > 0 ? `${item.gst_slab}%` : '0%'}</td>
                      <td className="py-3 px-3 text-right font-bold text-slate-900 font-mono">{formatINR(safeNumber(item.total))}</td>
                    </tr>
                  );
                }) : (
                  <tr><td colSpan={9} className="py-8 text-center text-slate-400 text-xs">No line items recorded on this purchase invoice.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <Paginator page={itemsPage} pageSize={PAGE_SIZE_DEFAULT} total={itemsList.length} onChange={setItemsPage} />
        </section>

        {/* Supplier + Financial Breakdown */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 no-print">
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 sm:p-6 space-y-4">
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <User size={16} className="text-indigo-600" /> Supplier & Vendor
              </h2>
              <div className="flex items-start gap-3.5 pt-1">
                <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-black text-lg shrink-0">
                  {(purchase.supplier?.name || 'S')[0].toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-slate-900 text-base leading-snug truncate">{purchase.supplier?.name || 'Walk-in Vendor'}</h3>
                  {purchase.supplier?.code && <span className="text-xs font-mono text-slate-400">Vendor Code: {purchase.supplier.code}</span>}
                </div>
              </div>
              <div className="space-y-2 text-xs text-slate-600 pt-2 border-t border-slate-100">
                {purchase.supplier?.phone && (
                  <div className="flex items-center gap-2">
                    <Phone size={14} className="text-slate-400 shrink-0" />
                    <a href={`tel:${purchase.supplier.phone}`} className="hover:text-indigo-600 transition font-medium">{purchase.supplier.phone}</a>
                  </div>
                )}
                {purchase.supplier?.email && (
                  <div className="flex items-center gap-2">
                    <Mail size={14} className="text-slate-400 shrink-0" />
                    <a href={`mailto:${purchase.supplier.email}`} className="hover:text-indigo-600 transition truncate">{purchase.supplier.email}</a>
                  </div>
                )}
                {(purchase.supplier?.gstin || purchase.supplier?.gst_number) && (
                  <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200/70">
                    <span className="text-slate-500 font-semibold">GSTIN:</span>
                    <span className="font-mono font-bold text-slate-800">{purchase.supplier.gstin || purchase.supplier.gst_number}</span>
                  </div>
                )}
                {purchase.supplier?.pan && (
                  <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200/70">
                    <span className="text-slate-500 font-semibold">PAN:</span>
                    <span className="font-mono font-bold text-slate-800">{purchase.supplier.pan}</span>
                  </div>
                )}
                {(purchase.supplier?.billing_street || purchase.supplier?.address) && (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">Billing Address</span>
                    <p className="text-slate-700 leading-relaxed">
                      {[purchase.supplier.billing_street, purchase.supplier.billing_city, purchase.supplier.billing_state, purchase.supplier.billing_pincode].filter(Boolean).join(', ') || purchase.supplier.address}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {(purchase.notes || purchase.internal_remarks) && (
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 sm:p-6 space-y-3">
                <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <FileText size={16} className="text-amber-500" /> Notes & Internal Instructions
                </h2>
                {purchase.notes && (
                  <div className="text-xs">
                    <span className="text-slate-400 font-medium uppercase tracking-wide block mb-0.5">Public Notes:</span>
                    <p className="text-slate-700 whitespace-pre-wrap">{purchase.notes}</p>
                  </div>
                )}
                {purchase.internal_remarks && (
                  <div className="p-3 bg-amber-50/70 border border-amber-200/70 rounded-xl text-xs">
                    <span className="text-amber-800 font-bold uppercase tracking-wide block mb-0.5">Internal Remarks:</span>
                    <p className="text-amber-900 whitespace-pre-wrap">{purchase.internal_remarks}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2 pb-2 border-b border-slate-100">
              <DollarSign size={16} className="text-emerald-600" /> Financial Breakdown
            </h2>
            <table className="w-full text-xs">
              <tbody className="divide-y divide-slate-100">
                <tr><td className="py-2 text-slate-600">Items Subtotal</td><td className="py-2 text-right font-mono font-semibold text-slate-800">{formatINR(subtotal)}</td></tr>
                {discountAmount > 0 && (
                  <tr className="text-rose-600"><td className="py-2">Discount</td><td className="py-2 text-right font-mono font-semibold">-{formatINR(discountAmount)}</td></tr>
                )}
                {safeNumber(purchase.packing_charges) > 0 && (
                  <tr><td className="py-2 text-slate-600">Packing Charges</td><td className="py-2 text-right font-mono font-semibold text-slate-800">{formatINR(safeNumber(purchase.packing_charges))}</td></tr>
                )}
                {safeNumber(purchase.shipping_charges) > 0 && (
                  <tr><td className="py-2 text-slate-600">Freight & Shipping</td><td className="py-2 text-right font-mono font-semibold text-slate-800">{formatINR(safeNumber(purchase.shipping_charges))}</td></tr>
                )}
                {safeNumber(purchase.other_charges) > 0 && (
                  <tr><td className="py-2 text-slate-600">Other Charges</td><td className="py-2 text-right font-mono font-semibold text-slate-800">{formatINR(safeNumber(purchase.other_charges))}</td></tr>
                )}
                {taxAmount > 0 && (
                  <tr><td className="py-2 text-slate-600">Total GST / Tax</td><td className="py-2 text-right font-mono font-semibold text-slate-800">{formatINR(taxAmount)}</td></tr>
                )}
                {safeNumber(purchase.round_off) !== 0 && (
                  <tr><td className="py-2 text-slate-600">Round Off</td><td className="py-2 text-right font-mono font-semibold text-slate-800">
                    {safeNumber(purchase.round_off) > 0 ? `+${formatINR(safeNumber(purchase.round_off))}` : `-${formatINR(Math.abs(safeNumber(purchase.round_off)))}`}
                  </td></tr>
                )}
                <tr className="border-t-2 border-slate-300 font-bold text-sm">
                  <td className="py-3 text-slate-900">Grand Total</td>
                  <td className="py-3 text-right font-mono text-base text-slate-900">{formatINR(grandTotal)}</td>
                </tr>
                <tr className="text-emerald-700 font-semibold">
                  <td className="py-2">Paid to Date</td>
                  <td className="py-2 text-right font-mono">{formatINR(paidAmount)}</td>
                </tr>
                <tr className="font-bold text-sm">
                  <td className="py-2 text-slate-800">Remaining Balance Due</td>
                  <td className={`py-2 text-right font-mono text-base ${remainingAmount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{formatINR(remainingAmount)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Payments */}
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 sm:p-6 no-print space-y-5">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0"><CreditCard size={20} /></div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Payments Ledger</h2>
                <p className="text-xs text-slate-500 mt-0.5">Outward disbursements and supplier settlement log</p>
              </div>
            </div>
            <span className="text-xs font-semibold text-slate-500 font-mono">{paymentsList.length} transaction(s)</span>
          </div>

          {paymentsList.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 uppercase tracking-wide border-y border-slate-100 font-semibold text-[11px]">
                    <th className="py-2.5 px-3 text-left">Date</th>
                    <th className="py-2.5 px-3 text-left">Reference / UTR</th>
                    <th className="py-2.5 px-3 text-left">Method</th>
                    <th className="py-2.5 px-3 text-left">Bank / Account</th>
                    <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                    <th className="py-2.5 px-3 text-left">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedPayments.map((p, idx) => (
                    <tr key={p.id || idx} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 font-medium text-slate-800 whitespace-nowrap">{formatDateSafe(p.transaction_date || p.payment_date || p.created_at)}</td>
                      <td className="py-3 px-3 font-mono text-slate-600">{p.reference_no || '—'}</td>
                      <td className="py-3 px-3 capitalize">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">{p.payment_method || 'Cash'}</span>
                      </td>
                      <td className="py-3 px-3 text-slate-600">{p.bank_name || p.account_number ? `${p.bank_name || ''} ${p.account_number ? `(${p.account_number})` : ''}` : '—'}</td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700">{formatINR(safeNumber(p.amount))}</td>
                      <td className="py-3 px-3 text-slate-500 truncate max-w-[200px]">{p.remarks || p.notes || '—'}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-slate-200 font-bold bg-slate-50/60">
                    <td colSpan={4} className="py-3 px-3 text-slate-800">Total Paid Outward</td>
                    <td className="py-3 px-3 text-right font-mono text-emerald-700 text-sm">{formatINR(paidAmount)}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
              <Paginator page={paymentsPage} pageSize={10} total={paymentsList.length} onChange={setPaymentsPage} />
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
              No payments have been recorded yet.
            </div>
          )}

          {!isFullyPaid && canAddPayment ? (
            <div className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <Plus size={14} className="text-blue-600" /> Record Outward Payment
                </h3>
                <button
                  type="button"
                  onClick={() => setPaymentAmount(remainingAmount.toFixed(2))}
                  className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Fill remaining ({formatINR(remainingAmount)})
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Amount (₹) *</label>
                  <input type="number" step="0.01" min="0.01" max={remainingAmount} value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)} disabled={submittingPayment}
                    placeholder={`Max ${formatINR(remainingAmount)}`}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500 font-mono" />
                  <p className={`mt-1 text-[10px] ${paymentInvalid && paymentAmount ? 'text-rose-500' : 'text-slate-400'}`}>
                    Balance due: {formatINR(remainingAmount)}
                  </p>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Payment Date *</label>
                  <input type="date" value={paymentDate} max={getLocalToday()}
                    onChange={(e) => setPaymentDate(e.target.value)} disabled={submittingPayment}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Method *</label>
                  <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} disabled={submittingPayment}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500">
                    {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Reference / UTR</label>
                  <input type="text" placeholder="e.g. UTR-987654" value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)} disabled={submittingPayment}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Bank (optional)</label>
                  <input type="text" placeholder="e.g. HDFC Bank" value={bankName}
                    onChange={(e) => setBankName(e.target.value)} disabled={submittingPayment}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Account (optional)</label>
                  <input type="text" placeholder="e.g. 501002345678" value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)} disabled={submittingPayment}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Remarks</label>
                  <input type="text" placeholder="e.g. Bank transfer for raw materials" value={paymentRemarks}
                    onChange={(e) => setPaymentRemarks(e.target.value)} disabled={submittingPayment}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500" />
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button type="button" onClick={handleRecordPayment} disabled={submittingPayment || paymentInvalid}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-2 transition disabled:opacity-50 shadow-sm">
                  <Plus size={14} />
                  {submittingPayment ? 'Recording…' : 'Record Payment'}
                </button>
              </div>
            </div>
          ) : isFullyPaid ? (
            <div className="p-3.5 bg-emerald-50 text-emerald-800 rounded-xl border border-emerald-200 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 size={16} className="text-emerald-600" />
              <span>This purchase invoice is fully settled. No outstanding balance remaining.</span>
            </div>
          ) : null}
        </section>
      </div>

      {/* GRN MODAL */}
      {isReceiptModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto no-print"
          role="dialog" aria-modal="true" aria-labelledby="grn-modal-title"
          onClick={(e) => { if (e.target === e.currentTarget && !submittingReceipt) closeReceiptModal(); }}>
          <div ref={receiptModalRef} className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 id="grn-modal-title" className="text-base font-bold text-slate-900">Create Goods Receipt (GRN)</h2>
                <p className="text-xs text-slate-500 mt-0.5">Record inward shipment for PO #{purchase.purchase_number}</p>
              </div>
              <button type="button" onClick={closeReceiptModal} disabled={submittingReceipt}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 transition" aria-label="Close">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs max-h-[70vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Destination Warehouse *</label>
                  <select value={receiptWarehouseId} onChange={(e) => setReceiptWarehouseId(Number(e.target.value))}
                    disabled={submittingReceipt}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500">
                    <option value="" disabled>Select destination godown</option>
                    {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}{w.code ? ` (${w.code})` : ''}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Receipt Date *</label>
                  <input type="date" value={receiptDate} max={getLocalToday()}
                    onChange={(e) => setReceiptDate(e.target.value)} disabled={submittingReceipt}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Vendor Challan / LR #</label>
                  <input type="text" placeholder="e.g. DC-2026-901" value={receiptChallan}
                    onChange={(e) => setReceiptChallan(e.target.value)} disabled={submittingReceipt}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 font-mono" />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Inspection / Receiving Remarks</label>
                <input type="text" placeholder="e.g. Verified by gate quality check" value={receiptNotes}
                  onChange={(e) => setReceiptNotes(e.target.value)} disabled={submittingReceipt}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500" />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">Receive Quantities</span>
                  <button type="button" onClick={handleFillAllRemaining} disabled={submittingReceipt}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 transition">
                    Receive All Remaining
                  </button>
                </div>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-slate-500 uppercase tracking-wide border-b border-slate-200 font-semibold text-[10px]">
                        <th className="py-2.5 px-3 text-left">Item</th>
                        <th className="py-2.5 px-2 text-right w-20">Ordered</th>
                        <th className="py-2.5 px-2 text-right w-20">Prior</th>
                        <th className="py-2.5 px-2 text-right w-20">Remaining</th>
                        <th className="py-2.5 px-3 text-right w-36">Now Receiving</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {itemsList.map((it) => {
                        const ordered = safeNumber(it.quantity);
                        const prior = safeNumber(it.received_quantity);
                        const rem = Math.max(0, ordered - prior);
                        return (
                          <tr key={it.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 text-slate-800">
                              <span className="font-semibold text-slate-900 block">{it.product_name}</span>
                              {it.sku && <span className="text-[10px] text-slate-400 font-mono">SKU: {it.sku}</span>}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-slate-600">{ordered}</td>
                            <td className="py-2.5 px-2 text-right font-mono text-emerald-700">{prior}</td>
                            <td className="py-2.5 px-2 text-right font-mono font-semibold text-amber-700">{rem}</td>
                            <td className="py-2 px-3 text-right">
                              <input type="number" min="0" max={rem} step="any"
                                value={receivingQuantities[it.id] ?? '0'}
                                onChange={(e) => setReceivingQuantities(prev => ({ ...prev, [it.id]: e.target.value }))}
                                disabled={submittingReceipt || rem <= 0}
                                className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-right font-mono font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 disabled:bg-slate-100 disabled:text-slate-400" />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-3">
              <button type="button" onClick={closeReceiptModal} disabled={submittingReceipt}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-semibold transition">
                Cancel
              </button>
              <button type="button" onClick={handleSubmitGoodsReceipt} disabled={submittingReceipt}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center gap-2 transition disabled:opacity-50 shadow-sm">
                {submittingReceipt && <RefreshCw size={14} className="animate-spin" />}
                <span>{submittingReceipt ? 'Inwarding…' : 'Confirm & Inward'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRINT SELECTOR */}
      {showPrintSelector && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 no-print"
          role="dialog" aria-modal="true" aria-labelledby="print-modal-title"
          onClick={(e) => { if (e.target === e.currentTarget) setShowPrintSelector(false); }}>
          <div ref={printSelectorRef} className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h2 id="print-modal-title" className="text-base font-bold text-slate-900">Print Purchase Document</h2>
              <button type="button" onClick={() => setShowPrintSelector(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600" aria-label="Close">
                <X size={18} />
              </button>
            </div>

            <div className="py-4 space-y-2.5 text-xs">
              <button type="button" onClick={() => { setShowPrintSelector(false); printA4(); }}
                className="w-full p-3.5 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 text-left transition flex items-center justify-between group">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition"><Printer size={18} /></div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Standard A4 Tax Invoice</h3>
                    <p className="text-slate-500 mt-0.5">Full page with GST breakups</p>
                  </div>
                </div>
                <span className="font-bold text-indigo-600">Print →</span>
              </button>
              <button type="button" onClick={() => printThermal('80mm')}
                className="w-full p-3.5 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 text-left transition flex items-center justify-between group">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-sky-50 text-sky-600 group-hover:bg-sky-600 group-hover:text-white transition"><Package size={18} /></div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Thermal 80mm Receipt</h3>
                    <p className="text-slate-500 mt-0.5">POS godown receipt</p>
                  </div>
                </div>
                <span className="font-bold text-sky-600">Print →</span>
              </button>
              <button type="button" onClick={() => printThermal('58mm')}
                className="w-full p-3.5 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 text-left transition flex items-center justify-between group">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white transition"><Tag size={18} /></div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Thermal 58mm Slip</h3>
                    <p className="text-slate-500 mt-0.5">Compact 2-inch format</p>
                  </div>
                </div>
                <span className="font-bold text-emerald-600">Print →</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* A4 PRINT AREA (only visible during @media print) */}
      <div id="print-a4-area" style={{ display: 'none' }}>
        <PurchasePrintA4 purchase={purchase} />
      </div>
    </div>
  );
}

export default PurchaseDetailPage;