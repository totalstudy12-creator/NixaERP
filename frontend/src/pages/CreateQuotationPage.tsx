import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  memo,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Building,
  CheckCircle,
  Clock,
  FileText,
  Plus,
  RefreshCw,
  Save,
  Send,
  Trash2,
  User,
  X,
  Search,
  Package,
  Tag,
  AlertTriangle,
  Loader2,
  Info,
  Truck,
  ShoppingBag,
  Boxes,
  UserCircle,
} from 'lucide-react';
import { apiClient } from '../api';
import { useAuthStore } from '../store/auth';
import { StateDistrictSelect } from '../components/StateDistrictSelect';
import { DEFAULT_STATE, DEFAULT_DISTRICT } from '../data/indiaLocations';

/* ============================================================
 * Types
 * ========================================================== */
interface QuotationLineItem {
  uid: string;
  product_id?: number | null;
  item_name: string;
  description?: string;
  hsn_code?: string;
  quantity: number;
  unit_price: number;
  discount_percent: number;
  discount_amount: number;
  gst_slab: number;
  is_inter_state: boolean;
  stock_quantity?: number | null;
  unit?: string;
  sku?: string;
}

type CustomerType = 'customer' | 'dealer' | 'distributor';

interface MetaState {
  quotation_number: string;
  company_id: string;
  branch_id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  billing_address: string;
  shipping_address: string;
  gstin: string;
  pan: string;
  quotation_date: string;
  valid_until: string;
  estimated_delivery_date: string;
  status: string;
  notes: string;
  terms_and_conditions: string;
}

interface ChargesState {
  shipping_charges: number;
  other_charges: number;
  round_off: number;
}

type FieldErrors = Partial<Record<keyof MetaState | 'items', string>>;

/* ============================================================
 * Limits
 * ========================================================== */
const LIMITS = {
  quotationNumberMin: 1,
  quotationNumberMax: 40,
  nameMin: 1,
  nameMax: 200,
  descriptionMax: 500,
  notesMax: 2000,
  addressMax: 500,
  cityMax: 100,
  stateMax: 100,
  contactPersonMax: 100,
  skuMax: 50,
  hsnMin: 2,
  hsnMax: 8,
  pincodeMin: 4,
  pincodeMax: 10,
  phoneMin: 7,
  phoneMax: 20,
  emailMax: 120,
  gstinLength: 15,
  panLength: 10,
  quantityMin: 0.01,
  quantityMax: 1_000_000,
  unitPriceMin: 0,
  unitPriceMax: 100_000_000,
  discountMin: 0,
  discountMax: 100,
  taxMin: 0,
  taxMax: 100,
  stockMin: 0,
  stockMax: 10_000_000,
  chargesMin: 0,
  chargesMax: 10_000_000,
  roundOffMin: -10_000,
  roundOffMax: 10_000,
} as const;

const GST_SLABS = [0, 5, 12, 18, 28] as const;

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+]?[\d\s\-()]{7,20}$/;
const QUOTATION_NUMBER_REGEX = /^[A-Z0-9\-_/]{1,40}$/;

const MAX_TEXT = LIMITS.nameMax;
const MAX_NOTES = LIMITS.notesMax;
const PRODUCT_SELECT_LIMIT = 500;
const SEARCH_DEBOUNCE_MS = 250;

const UNIT_OPTIONS = [
  'Piece', 'Box', 'Kg', 'Gram', 'Liter', 'Milliliter', 'Meter',
  'Centimeter', 'Pack', 'Set', 'Carton', 'Bag', 'Bottle', 'Dozen',
  'Bundle', 'Roll', 'Sheet', 'Drum', 'Pallet', 'Hour', 'Day',
] as const;

/* ============================================================
 * Utility
 * ========================================================== */
const newUid = () =>
  `li_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const emptyItem = (): QuotationLineItem => ({
  uid: newUid(),
  product_id: null,
  item_name: '',
  description: '',
  hsn_code: '',
  quantity: 1,
  unit_price: 0,
  discount_percent: 0,
  discount_amount: 0,
  gst_slab: 18,
  is_inter_state: false,
});

const formatMoney = (n: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0);

const safeNum = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? 0));
  return Number.isFinite(n) ? n : 0;
};

/**
 * Coerce a GST slab value while preserving a legitimate 0.
 * Returns fallback ONLY when the raw value is truly missing/invalid.
 */
const coerceGstSlab = (raw: unknown, fallback = 18): number => {
  if (raw === null || raw === undefined || raw === '') return fallback;
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw));
  if (!Number.isFinite(n) || n < 0 || n > 100) return fallback;
  // If it's exactly one of the standard slabs, use it verbatim
  if ((GST_SLABS as readonly number[]).includes(n)) return n;
  return n; // keep custom slab values (e.g. 7) as-is
};

/** Coerce quantity — defaults ONLY when missing/invalid, NOT when 0. */
const coerceQuantity = (raw: unknown, fallback = 1): number => {
  if (raw === null || raw === undefined || raw === '') return fallback;
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

/** Coerce numeric value with fallback that also preserves 0. */
const coerceNumeric = (raw: unknown, fallback = 0): number => {
  if (raw === null || raw === undefined || raw === '') return fallback;
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw));
  return Number.isFinite(n) ? n : fallback;
};

const clampStr = (v: unknown, max: number): string =>
  String(v ?? '').slice(0, max);

const clampNum = (v: number, min: number, max: number): number => {
  if (!Number.isFinite(v)) return min;
  return Math.min(Math.max(v, min), max);
};

const digitsOnly = (v: string): string => v.replace(/\D/g, '');
const phoneSafe = (v: string): string => v.replace(/[^\d+\s\-()]/g, '');
const upperOnly = (v: string): string => v.toUpperCase();
const alnumUpper = (v: string): string =>
  v.toUpperCase().replace(/[^A-Z0-9\-_/]/g, '');

const pickProductPrice = (p: any): number => {
  const raw = p?.sale_price ?? p?.price ?? p?.unit_price ?? p?.selling_price;
  return coerceNumeric(raw, 0);
};

/** Product tax — preserves 0%, only defaults to 18 when field is absent/invalid. */
const pickProductTax = (p: any): number => {
  const raw = p?.tax_rate ?? p?.gst_rate ?? p?.gst_slab;
  return coerceGstSlab(raw, 18);
};

const pickProductHsn = (p: any): string =>
  String(p?.hsn_code ?? p?.hsn_sac_code ?? '');

const todayISO = (offsetDays = 0) => {
  const d = new Date();
  if (offsetDays) d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/* ============================================================
 * Validation
 * ========================================================== */
function validateMeta(meta: MetaState): FieldErrors {
  const e: FieldErrors = {};

  const qn = meta.quotation_number.trim();
  if (!qn) e.quotation_number = 'Quotation number is required';
  else if (qn.length < LIMITS.quotationNumberMin)
    e.quotation_number = `Min ${LIMITS.quotationNumberMin} characters`;
  else if (qn.length > LIMITS.quotationNumberMax)
    e.quotation_number = `Max ${LIMITS.quotationNumberMax} characters`;
  else if (!QUOTATION_NUMBER_REGEX.test(qn))
    e.quotation_number = 'Only A-Z, 0-9, -, _, / allowed';

  if (!meta.company_id) e.company_id = 'Company is required';
  if (!meta.branch_id) e.branch_id = 'Branch is required';

  const cn = meta.customer_name.trim();
  if (!cn) e.customer_name = 'Customer name is required';
  else if (cn.length < LIMITS.nameMin)
    e.customer_name = `Min ${LIMITS.nameMin} character`;
  else if (cn.length > LIMITS.nameMax)
    e.customer_name = `Max ${LIMITS.nameMax} characters`;

  if (meta.customer_email) {
    if (meta.customer_email.length > LIMITS.emailMax)
      e.customer_email = `Max ${LIMITS.emailMax} characters`;
    else if (!EMAIL_REGEX.test(meta.customer_email))
      e.customer_email = 'Invalid email format';
  }

  if (meta.customer_phone) {
    const digits = digitsOnly(meta.customer_phone);
    if (digits.length < LIMITS.phoneMin)
      e.customer_phone = `Min ${LIMITS.phoneMin} digits`;
    else if (meta.customer_phone.length > LIMITS.phoneMax)
      e.customer_phone = `Max ${LIMITS.phoneMax} characters`;
    else if (!PHONE_REGEX.test(meta.customer_phone))
      e.customer_phone = 'Invalid phone format';
  }

  if (meta.gstin) {
    if (meta.gstin.length !== LIMITS.gstinLength)
      e.gstin = `GSTIN must be ${LIMITS.gstinLength} characters`;
    else if (!GSTIN_REGEX.test(meta.gstin.toUpperCase()))
      e.gstin = 'Invalid GSTIN format';
  }

  if (meta.pan) {
    if (meta.pan.length !== LIMITS.panLength)
      e.pan = `PAN must be ${LIMITS.panLength} characters`;
    else if (!PAN_REGEX.test(meta.pan.toUpperCase()))
      e.pan = 'Invalid PAN format';
  }

  if (meta.billing_address && meta.billing_address.length > LIMITS.addressMax)
    e.billing_address = `Max ${LIMITS.addressMax} characters`;

  if (!meta.quotation_date) e.quotation_date = 'Date is required';
  if (
    meta.valid_until &&
    meta.quotation_date &&
    new Date(meta.valid_until) < new Date(meta.quotation_date)
  )
    e.valid_until = 'Valid-until must be on or after quotation date';
  if (
    meta.estimated_delivery_date &&
    meta.quotation_date &&
    new Date(meta.estimated_delivery_date) < new Date(meta.quotation_date)
  )
    e.estimated_delivery_date = 'Delivery date cannot be before quotation date';

  if (meta.notes && meta.notes.length > LIMITS.notesMax)
    e.notes = `Max ${LIMITS.notesMax} characters`;
  if (meta.terms_and_conditions && meta.terms_and_conditions.length > LIMITS.notesMax)
    e.terms_and_conditions = `Max ${LIMITS.notesMax} characters`;

  return e;
}

function validateItems(items: QuotationLineItem[]): string | null {
  if (items.length === 0) return 'At least one line item is required';
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const name = it.item_name.trim();
    if (!name) return `Row ${i + 1}: item name is required`;
    if (name.length > LIMITS.nameMax)
      return `Row ${i + 1}: item name max ${LIMITS.nameMax} characters`;
    if (!Number.isFinite(it.quantity) || it.quantity < LIMITS.quantityMin)
      return `Row ${i + 1}: quantity must be ≥ ${LIMITS.quantityMin}`;
    if (it.quantity > LIMITS.quantityMax)
      return `Row ${i + 1}: quantity max ${LIMITS.quantityMax.toLocaleString()}`;
    if (it.unit_price < LIMITS.unitPriceMin)
      return `Row ${i + 1}: rate cannot be negative`;
    if (it.unit_price > LIMITS.unitPriceMax)
      return `Row ${i + 1}: rate max ${LIMITS.unitPriceMax.toLocaleString()}`;
    if (it.discount_percent < LIMITS.discountMin || it.discount_percent > LIMITS.discountMax)
      return `Row ${i + 1}: discount must be between ${LIMITS.discountMin} and ${LIMITS.discountMax}`;
    if (it.hsn_code && it.hsn_code.length > LIMITS.hsnMax)
      return `Row ${i + 1}: HSN/SAC max ${LIMITS.hsnMax} digits`;
  }
  return null;
}

function validateCharges(charges: ChargesState): string | null {
  if (charges.shipping_charges < LIMITS.chargesMin || charges.shipping_charges > LIMITS.chargesMax)
    return `Shipping must be between ${LIMITS.chargesMin} and ${LIMITS.chargesMax.toLocaleString()}`;
  if (charges.other_charges < LIMITS.chargesMin || charges.other_charges > LIMITS.chargesMax)
    return `Other charges must be between ${LIMITS.chargesMin} and ${LIMITS.chargesMax.toLocaleString()}`;
  if (charges.round_off < LIMITS.roundOffMin || charges.round_off > LIMITS.roundOffMax)
    return `Round off must be between ${LIMITS.roundOffMin} and ${LIMITS.roundOffMax}`;
  return null;
}

/* ============================================================
 * Hooks
 * ========================================================== */
function useDebouncedValue<T>(value: T, delay: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

/* ============================================================
 * Toast
 * ========================================================== */
type Toast = { id: number; type: 'success' | 'error' | 'info'; message: string };

/* ============================================================
 * Main Component
 * ========================================================== */
export function CreateQuotationPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id?: string }>();
  const isEditing = Boolean(id);
  const user = useAuthStore((s) => s.user);
  const isBranchLocked = Boolean(user?.tenant_scope === 'branch' || (user && !user.can_switch_context && user.company_id));

  const [loadingInitial, setLoadingInitial] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [toasts, setToasts] = useState<Toast[]>([]);

  const pushToast = useCallback((type: Toast['type'], message: string) => {
    const t: Toast = { id: Date.now() + Math.random(), type, message };
    setToasts((prev) => [...prev, t]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== t.id));
    }, 4500);
  }, []);

  const [branches, setBranches] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);

  const [meta, setMeta] = useState<MetaState>(() => ({
    quotation_number: '',
    company_id: (user as any)?.company_id ? String((user as any).company_id) : '',
    branch_id: (user as any)?.branch_id ? String((user as any).branch_id) : '',
    customer_id: '',
    customer_name: '',
    customer_email: '',
    customer_phone: '',
    billing_address: '',
    shipping_address: '',
    gstin: '',
    pan: '',
    quotation_date: todayISO(),
    valid_until: todayISO(30),
    estimated_delivery_date: todayISO(7),
    status: 'draft',
    notes: '',
    terms_and_conditions:
      '1. Quotation valid for 30 days from date of issue.\n2. Goods once sold will not be taken back without prior authorization.\n3. Payment terms as agreed upon invoice generation.',
  }));
  const [items, setItems] = useState<QuotationLineItem[]>([emptyItem()]);
  const [charges, setCharges] = useState<ChargesState>({
    shipping_charges: 0,
    other_charges: 0,
    round_off: 0,
  });

  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [customerSubmitting, setCustomerSubmitting] = useState(false);
  const [newCustomerForm, setNewCustomerForm] = useState({
    type: 'customer' as CustomerType,
    company_id: '',
    branch_id: '',
    name: '',
    contact_person: '',
    phone: '',
    email: '',
    gst_number: '',
    pan: '',
    billing_street: '',
    billing_city: DEFAULT_DISTRICT,
    billing_state: DEFAULT_STATE,
    billing_pincode: '',
  });

  const [showProductModal, setShowProductModal] = useState(false);
  const [productSubmitting, setProductSubmitting] = useState(false);
  const [newProductForm, setNewProductForm] = useState({
    company_id: '',
    branch_id: '',
    name: '',
    sku: '',
    unit: 'Piece',
    sale_price: '',
    hsn_sac_code: '',
    tax_rate: '18',
    stock_quantity: '0',
    description: '',
  });

  const snapshotRef = useRef<string>('');
  useEffect(() => {
    if (!loadingInitial) {
      snapshotRef.current = JSON.stringify({ meta, items, charges });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingInitial]);
  const isDirty = useMemo(() => {
    if (!snapshotRef.current) return false;
    return JSON.stringify({ meta, items, charges }) !== snapshotRef.current;
  }, [meta, items, charges]);

  useEffect(() => {
    if (!isDirty || saving) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty, saving]);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const [b, c, cu, p] = await Promise.all([
          apiClient.getBranches(1),
          apiClient.getCompanies(),
          apiClient.getAllCustomers().catch(() => apiClient.getCustomers(1)),
          apiClient.getAllProducts().catch(() => apiClient.getProducts(1)),
        ]);
        if (controller.signal.aborted) return;
        const bList = Array.isArray(b) ? b : (b as any)?.data || [];
        const cList = Array.isArray(c) ? c : (c as any)?.data || [];
        const cuList = Array.isArray(cu) ? cu : (cu as any)?.data || [];
        const pList = Array.isArray(p) ? p : (p as any)?.data || [];
        setBranches(bList);
        setCompanies(cList);
        setCustomers(cuList);
        setProducts(pList);

        if (!isEditing) {
          setMeta((prev) => ({
            ...prev,
            company_id: prev.company_id || (cList[0]?.id ? String(cList[0].id) : ''),
            branch_id: prev.branch_id || (bList[0]?.id ? String(bList[0].id) : ''),
          }));
          try {
            const next: any = await apiClient.getNextQuotationNumber();
            if (!controller.signal.aborted && next?.next_quotation_number) {
              setMeta((prev) => ({
                ...prev,
                quotation_number: next.next_quotation_number,
              }));
            }
          } catch {
            /* non-fatal */
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error('Aux data load failed', err);
          pushToast('error', 'Could not load some form data. You can still create a quotation.');
        }
      }
    })();
    return () => controller.abort();
  }, [isEditing, pushToast]);

  /* ----------------------------------------------------------
   * LOAD QUOTATION FOR EDIT
   * ----------------------------------------------------------
   * FIX: uses coerceGstSlab / coerceQuantity so a saved 0% GST
   * (or a fractional qty) is preserved instead of being replaced
   * by the fallback (18% / 1) due to `0 || 18` short-circuit.
   * -------------------------------------------------------- */
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    (async () => {
      setLoadingInitial(true);
      try {
        const res: any = await apiClient.getQuotation(Number(id));
        if (controller.signal.aborted) return;
        const q = res?.data || res;
        if (!q) throw new Error('Quotation not found');
        if (q.status === 'converted') {
          pushToast('error', 'This quotation was converted to an invoice and cannot be edited.');
          setTimeout(() => navigate(`/quotations/${q.id}`), 1500);
          return;
        }
        setMeta({
          quotation_number: q.quotation_number || '',
          company_id: q.company_id ? String(q.company_id) : '',
          branch_id: q.branch_id ? String(q.branch_id) : '',
          customer_id: q.customer_id ? String(q.customer_id) : '',
          customer_name: q.customer_name || '',
          customer_email: q.customer_email || '',
          customer_phone: q.customer_phone || '',
          billing_address: q.billing_address || '',
          shipping_address: q.shipping_address || '',
          gstin: q.gstin || '',
          pan: q.pan || '',
          quotation_date: q.quotation_date?.slice(0, 10) || '',
          valid_until: q.valid_until?.slice(0, 10) || '',
          estimated_delivery_date: q.estimated_delivery_date?.slice(0, 10) || '',
          status: q.status || 'draft',
          notes: q.notes || '',
          terms_and_conditions: q.terms_and_conditions || '',
        });
        setCharges({
          shipping_charges: coerceNumeric(q.shipping_charges, 0),
          other_charges: coerceNumeric(q.other_charges, 0),
          round_off: coerceNumeric(q.round_off, 0),
        });
        setItems(
          (q.items || []).map((it: any) => ({
            uid: newUid(),
            product_id: it.product_id ?? null,
            item_name: it.item_name || '',
            description: it.description || '',
            hsn_code: it.hsn_code || '',
            // FIXED — preserves 0 qty and fractional qty; falls back to 1 only when absent
            quantity: coerceQuantity(it.quantity, 1),
            unit_price: coerceNumeric(it.unit_price, 0),
            discount_percent: coerceNumeric(it.discount_percent, 0),
            discount_amount: coerceNumeric(it.discount_amount, 0),
            // FIXED — preserves 0% GST; falls back to 18 only when absent/invalid
            gst_slab: coerceGstSlab(it.gst_slab, 18),
            is_inter_state: Boolean(it.is_inter_state),
          })),
        );
        if (!q.items || q.items.length === 0) setItems([emptyItem()]);
      } catch (err: any) {
        if (!controller.signal.aborted) {
          pushToast('error', err?.message || 'Could not load quotation');
        }
      } finally {
        if (!controller.signal.aborted) setLoadingInitial(false);
      }
    })();
    return () => controller.abort();
  }, [id, navigate, pushToast]);

  const updateMeta = useCallback(<K extends keyof MetaState>(key: K, value: MetaState[K]) => {
    setMeta((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }, []);

  const updateCharge = useCallback(<K extends keyof ChargesState>(key: K, value: number) => {
    setCharges((prev) => ({ ...prev, [key]: Number.isFinite(value) ? value : 0 }));
  }, []);

  const updateItem = useCallback((idx: number, patch: Partial<QuotationLineItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }, []);

  const addItemRow = useCallback(() => {
    setItems((prev) => [...prev, emptyItem()]);
  }, []);

  const removeItemRow = useCallback((idx: number) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  }, []);

  /* ---- Customer search ---- */
  const [customerSearch, setCustomerSearch] = useState('');
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [customerHighlightIndex, setCustomerHighlightIndex] = useState(-1);
  const customerDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (customerDropdownRef.current && !customerDropdownRef.current.contains(e.target as Node)) {
        setShowCustomerDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 15);
    return customers
      .filter((c) => {
        const name = (c.name || '').toLowerCase();
        const phone = (c.phone || c.contact_no || c.mobile || '').toLowerCase();
        const email = (c.email || '').toLowerCase();
        const gstin = (c.gst_number || c.gstin || '').toLowerCase();
        const city = (c.billing_city || c.city || '').toLowerCase();
        const code = (c.customer_code || c.code || '').toLowerCase();
        const contact = (c.contact_person || '').toLowerCase();
        return (
          name.includes(q) ||
          phone.includes(q) ||
          email.includes(q) ||
          gstin.includes(q) ||
          city.includes(q) ||
          code.includes(q) ||
          contact.includes(q)
        );
      })
      .slice(0, 25);
  }, [customers, customerSearch]);

  useEffect(() => {
    if (meta.customer_id && customers.length > 0) {
      const c = customers.find((cust) => String(cust.id) === String(meta.customer_id));
      if (c && !customerSearch) {
        setCustomerSearch(c.name || '');
      }
    }
  }, [meta.customer_id, customers, customerSearch]);

  const handleSelectCustomer = useCallback(
    (cust: any) => {
      if (!cust) {
        updateMeta('customer_id', '');
        setCustomerSearch('');
        return;
      }
      const billing = [cust.billing_street, cust.billing_city, cust.billing_state]
        .filter(Boolean)
        .join(', ');
      const shipping = [cust.shipping_street, cust.shipping_city, cust.shipping_state]
        .filter(Boolean)
        .join(', ');
      setMeta((prev) => ({
        ...prev,
        customer_id: String(cust.id),
        customer_name: cust.name || '',
        customer_email: cust.email || '',
        customer_phone: cust.phone || cust.contact_no || cust.mobile || '',
        branch_id: cust.branch_id ? String(cust.branch_id) : prev.branch_id,
        billing_address: billing || cust.address || '',
        shipping_address: shipping || billing || cust.address || '',
        gstin: cust.gst_number || cust.gstin || '',
        pan: cust.pan || cust.pan_number || '',
      }));
      setCustomerSearch(cust.name || '');
      setShowCustomerDropdown(false);
      setCustomerHighlightIndex(-1);
    },
    [updateMeta],
  );

  const handleClearCustomer = useCallback(() => {
    updateMeta('customer_id', '');
    setCustomerSearch('');
    setShowCustomerDropdown(false);
  }, [updateMeta]);

  const branchesForCustomerModal = useMemo(() => {
    if (!newCustomerForm.company_id) return branches;
    const list = branches.filter(
      (b) => !b.company_id || String(b.company_id) === String(newCustomerForm.company_id),
    );
    return list.length > 0 ? list : branches;
  }, [branches, newCustomerForm.company_id]);

  const branchesForProductModal = useMemo(() => {
    if (!newProductForm.company_id) return branches;
    const list = branches.filter(
      (b) => !b.company_id || String(b.company_id) === String(newProductForm.company_id),
    );
    return list.length > 0 ? list : branches;
  }, [branches, newProductForm.company_id]);

  const openCustomerModal = useCallback(() => {
    setNewCustomerForm({
      type: 'customer',
      company_id: meta.company_id || (companies[0]?.id ? String(companies[0].id) : ''),
      branch_id: meta.branch_id || '',
      name: '',
      contact_person: '',
      phone: '',
      email: '',
      gst_number: '',
      pan: '',
      billing_street: '',
      billing_city: DEFAULT_DISTRICT,
      billing_state: DEFAULT_STATE,
      billing_pincode: '',
    });
    setShowCustomerModal(true);
  }, [meta.company_id, meta.branch_id, companies]);

  const openProductModal = useCallback((prefillName?: string) => {
    setNewProductForm({
      company_id: meta.company_id || (companies[0]?.id ? String(companies[0].id) : ''),
      branch_id: meta.branch_id || '',
      name: prefillName ?? '',
      sku: `PRD-${Date.now().toString(36).toUpperCase()}`,
      unit: 'Piece',
      sale_price: '',
      hsn_sac_code: '',
      tax_rate: '18',
      stock_quantity: '0',
      description: '',
    });
    setShowProductModal(true);
  }, [meta.company_id, meta.branch_id, companies]);

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomerForm.name.trim()) {
      pushToast('error', 'Customer name is required');
      return;
    }
    if (!newCustomerForm.company_id) {
      pushToast('error', 'Company is required');
      return;
    }
    if (newCustomerForm.email && !EMAIL_REGEX.test(newCustomerForm.email)) {
      pushToast('error', 'Invalid email format');
      return;
    }
    if (newCustomerForm.phone) {
      const digits = digitsOnly(newCustomerForm.phone);
      if (digits.length < LIMITS.phoneMin) {
        pushToast('error', `Phone must be at least ${LIMITS.phoneMin} digits`);
        return;
      }
    }
    if (newCustomerForm.gst_number && !GSTIN_REGEX.test(newCustomerForm.gst_number)) {
      pushToast('error', 'Invalid GSTIN format');
      return;
    }
    if (newCustomerForm.pan && !PAN_REGEX.test(newCustomerForm.pan)) {
      pushToast('error', 'Invalid PAN format');
      return;
    }

    setCustomerSubmitting(true);
    try {
      const payload: any = {
        company_id: Number(newCustomerForm.company_id),
        branch_id: newCustomerForm.branch_id ? Number(newCustomerForm.branch_id) : null,
        type: newCustomerForm.type || 'customer',
        name: newCustomerForm.name.trim(),
        contact_person: newCustomerForm.contact_person.trim() || null,
        phone: newCustomerForm.phone.trim() || null,
        contact_no: newCustomerForm.phone.trim() || null,
        email: newCustomerForm.email.trim() || null,
        gst_number: newCustomerForm.gst_number.trim() || null,
        pan: newCustomerForm.pan.trim() || null,
        billing_street: newCustomerForm.billing_street.trim() || null,
        billing_city: newCustomerForm.billing_city.trim() || null,
        billing_state: newCustomerForm.billing_state.trim() || null,
        billing_pincode: newCustomerForm.billing_pincode.trim() || null,
        is_active: true,
      };
      const res: any = await apiClient.createCustomer(payload);
      const created = res?.data || res;
      setCustomers((prev) => [created, ...prev]);
      handleSelectCustomer(created);
      setShowCustomerModal(false);
      const label = newCustomerForm.type === 'dealer' ? 'Dealer' :
        newCustomerForm.type === 'distributor' ? 'Distributor' : 'Customer';
      pushToast('success', `${label} "${created.name}" created and selected!`);
    } catch (err: any) {
      pushToast('error', err?.message || 'Failed to create customer');
    } finally {
      setCustomerSubmitting(false);
    }
  };

  /* Uses pickProductTax → preserves 0% on any product */
  const handleSelectProductFromSearch = useCallback((prod: any) => {
    if (!prod) return;
    const row: QuotationLineItem = {
      uid: newUid(),
      product_id: prod.id,
      item_name: prod.name || '',
      description: prod.description || '',
      hsn_code: pickProductHsn(prod),
      quantity: 1,
      unit_price: pickProductPrice(prod),
      discount_percent: 0,
      discount_amount: 0,
      gst_slab: pickProductTax(prod),
      is_inter_state: false,
      stock_quantity: prod.stock_quantity ?? 0,
      unit: prod.unit || 'Piece',
      sku: prod.sku || '',
    };
    setItems((prev) => {
      const lastIdx = prev.length - 1;
      const lastBlank =
        lastIdx >= 0 &&
        !prev[lastIdx].product_id &&
        !prev[lastIdx].item_name.trim() &&
        prev[lastIdx].unit_price === 0;
      if (lastBlank) {
        const next = [...prev];
        next[lastIdx] = row;
        return next;
      }
      return [...prev, row];
    });
  }, []);

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProductForm.name.trim()) {
      pushToast('error', 'Product name is required');
      return;
    }
    if (!newProductForm.company_id) {
      pushToast('error', 'Company is required');
      return;
    }
    const salePrice = safeNum(newProductForm.sale_price);
    if (!Number.isFinite(salePrice) || salePrice < LIMITS.unitPriceMin) {
      pushToast('error', 'Sale price must be a non-negative number');
      return;
    }
    if (salePrice > LIMITS.unitPriceMax) {
      pushToast('error', `Sale price max ${LIMITS.unitPriceMax.toLocaleString()}`);
      return;
    }
    const taxRate = safeNum(newProductForm.tax_rate);
    if (taxRate < LIMITS.taxMin || taxRate > LIMITS.taxMax) {
      pushToast('error', 'Tax rate must be between 0 and 100');
      return;
    }
    const stock = parseInt(newProductForm.stock_quantity || '0', 10);
    if (!Number.isFinite(stock) || stock < LIMITS.stockMin || stock > LIMITS.stockMax) {
      pushToast('error', `Stock must be between ${LIMITS.stockMin} and ${LIMITS.stockMax.toLocaleString()}`);
      return;
    }

    const sku = newProductForm.sku.trim() || `PRD-${Date.now().toString(36).toUpperCase()}`;

    setProductSubmitting(true);
    try {
      const payload: any = {
        company_id: Number(newProductForm.company_id),
        branch_id: newProductForm.branch_id ? Number(newProductForm.branch_id) : null,
        name: newProductForm.name.trim(),
        sku,
        unit: newProductForm.unit || 'Piece',
        sale_price: salePrice,
        purchase_price: 0,
        tax_rate: taxRate,
        hsn_sac_code: newProductForm.hsn_sac_code.trim() || null,
        stock_quantity: stock,
        description: newProductForm.description.trim() || null,
        active: true,
      };
      const created: any = await apiClient.createProduct(payload);
      setProducts((prev) => [created, ...prev]);
      handleSelectProductFromSearch(created);
      setShowProductModal(false);
      pushToast('success', `Product "${created.name}" created and added to quotation!`);
    } catch (err: any) {
      pushToast('error', err?.message || 'Failed to create product');
    } finally {
      setProductSubmitting(false);
    }
  };

  /* Uses pickProductTax → preserves 0% when selecting from catalog */
  const handleProductSelect = useCallback(
    (index: number, productIdStr: string) => {
      const pId = productIdStr ? Number(productIdStr) : null;
      const prod = pId ? products.find((p) => p.id === pId) : null;
      if (!prod) {
        updateItem(index, { product_id: null, stock_quantity: null });
        return;
      }
      updateItem(index, {
        product_id: prod.id,
        item_name: prod.name || '',
        unit_price: pickProductPrice(prod),
        hsn_code: pickProductHsn(prod),
        gst_slab: pickProductTax(prod),
        stock_quantity: prod.stock_quantity ?? 0,
        unit: prod.unit || 'Piece',
        sku: prod.sku || '',
      });
    },
    [products, updateItem],
  );

  const [catalogSearch, setCatalogSearch] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const debouncedQuery = useDebouncedValue(catalogSearch, SEARCH_DEBOUNCE_MS);

  const filteredProducts = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    if (!q) return [];
    const out: any[] = [];
    for (const p of products) {
      const name = (p.name || '').toLowerCase();
      const sku = (p.sku || '').toLowerCase();
      const barcode = (p.barcode || '').toLowerCase();
      const brand = (p.brand || '').toLowerCase();
      if (name.includes(q) || sku.includes(q) || barcode.includes(q) || brand.includes(q)) {
        out.push(p);
        if (out.length >= 12) break;
      }
    }
    return out;
  }, [products, debouncedQuery]);

  const filteredBranches = useMemo(() => {
    if (!meta.company_id) return branches;
    const list = branches.filter(
      (b) => !b.company_id || String(b.company_id) === String(meta.company_id),
    );
    return list.length > 0 ? list : branches;
  }, [branches, meta.company_id]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let discount = 0;
    let taxable = 0;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;

    for (const it of items) {
      const gross = safeNum(it.quantity) * safeNum(it.unit_price);
      let disc = safeNum(it.discount_amount);
      if (it.discount_percent > 0) disc = (gross * safeNum(it.discount_percent)) / 100;
      disc = Math.min(Math.max(0, disc), gross);
      const taxBase = Math.max(0, gross - disc);
      const slab = safeNum(it.gst_slab);

      subtotal += gross;
      discount += disc;
      taxable += taxBase;

      if (slab > 0) {
        if (it.is_inter_state) igst += (taxBase * slab) / 100;
        else {
          cgst += (taxBase * (slab / 2)) / 100;
          sgst += (taxBase * (slab / 2)) / 100;
        }
      }
    }

    const tax = cgst + sgst + igst;
    const grand =
      taxable +
      tax +
      safeNum(charges.shipping_charges) +
      safeNum(charges.other_charges) +
      safeNum(charges.round_off);
    return { subtotal, discount, taxable, cgst, sgst, igst, tax, grand };
  }, [items, charges]);

  const handleSubmit = useCallback(
    async (targetStatus?: string) => {
      const mErr = validateMeta(meta);
      const itemErr = validateItems(items);
      const chargesErr = validateCharges(charges);
      if (Object.keys(mErr).length > 0 || itemErr || chargesErr) {
        setFieldErrors({ ...mErr, ...(itemErr ? { items: itemErr } : {}) });
        pushToast('error', itemErr || chargesErr || 'Please fix the highlighted fields.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setSaving(true);
      setFieldErrors({});
      try {
        const payload: any = {
          ...meta,
          company_id: meta.company_id || companies[0]?.id || 1,
          branch_id: meta.branch_id ? Number(meta.branch_id) : null,
          status: targetStatus || meta.status || 'draft',
          estimated_delivery_date: meta.estimated_delivery_date || null,
          valid_until: meta.valid_until || null,
          shipping_charges: safeNum(charges.shipping_charges),
          other_charges: safeNum(charges.other_charges),
          round_off: safeNum(charges.round_off),
          items: items.map((it) => ({
            product_id: it.product_id ?? null,
            item_name: it.item_name.trim(),
            description: it.description?.trim() || '',
            hsn_code: it.hsn_code?.trim() || '',
            quantity: safeNum(it.quantity),
            unit_price: safeNum(it.unit_price),
            discount_percent: safeNum(it.discount_percent),
            discount_amount: safeNum(it.discount_amount),
            gst_slab: safeNum(it.gst_slab),
            is_inter_state: Boolean(it.is_inter_state),
          })),
        };
        let quoteId: string | number | undefined = id;
        if (isEditing) {
          await apiClient.updateQuotation(Number(id), payload);
        } else {
          const res: any = await apiClient.createQuotation(payload);
          quoteId = res?.data?.id || res?.id;
        }
        snapshotRef.current = JSON.stringify({ meta, items, charges });
        pushToast('success', isEditing ? 'Quotation updated' : 'Quotation created');
        setTimeout(() => {
          navigate(quoteId ? `/quotations/${quoteId}` : '/quotations');
        }, 400);
      } catch (err: any) {
        pushToast('error', err?.message || 'Failed to save quotation.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } finally {
        setSaving(false);
      }
    },
    [meta, items, charges, companies, isEditing, id, navigate, pushToast],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!saving) void handleSubmit('draft');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSubmit, saving]);

  const handleBack = useCallback(() => {
    if (isDirty && !saving) {
      if (!window.confirm('You have unsaved changes. Discard and leave?')) return;
    }
    navigate('/quotations');
  }, [isDirty, saving, navigate]);

  if (loadingInitial) {
    return (
      <div className="min-h-screen bg-slate-50/60 p-6">
        <div className="mx-auto max-w-7xl animate-pulse space-y-4">
          <div className="h-16 rounded-2xl bg-white" />
          <div className="h-32 rounded-2xl bg-white" />
          <div className="h-32 rounded-2xl bg-white" />
          <div className="h-64 rounded-2xl bg-white" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/60 pb-28">
      <div className="pointer-events-none fixed right-4 top-20 z-[60] flex w-full max-w-sm flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-lg animate-slide-in ${
              t.type === 'success'
                ? 'border-emerald-200 bg-white text-emerald-800'
                : t.type === 'info'
                  ? 'border-blue-200 bg-white text-blue-800'
                  : 'border-rose-200 bg-white text-rose-800'
            }`}
          >
            {t.type === 'success' ? (
              <CheckCircle size={16} className="mt-0.5 flex-shrink-0 text-emerald-600" />
            ) : t.type === 'info' ? (
              <Info size={16} className="mt-0.5 flex-shrink-0 text-blue-600" />
            ) : (
              <AlertCircle size={16} className="mt-0.5 flex-shrink-0 text-rose-600" />
            )}
            <span className="flex-1">{t.message}</span>
            <button
              onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))}
              className="text-slate-400 transition hover:text-slate-600"
              aria-label="Dismiss"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>

      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-100"
              aria-label="Back to quotations"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px]">
                <span className="font-semibold uppercase tracking-wider text-indigo-600">
                  Sales Document
                </span>
                <span className="text-slate-300">/</span>
                <span className="truncate text-slate-500">
                  {isEditing ? `Edit ${meta.quotation_number || ''}` : 'New Proposal'}
                </span>
              </div>
              <h1 className="truncate text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                {isEditing ? `Edit Quotation` : 'Create New Quotation'}
              </h1>
            </div>
          </div>

          <div className="flex flex-shrink-0 items-center gap-2">
            {isDirty && !saving && (
              <span className="hidden items-center gap-1 text-[11px] font-medium text-amber-600 sm:inline-flex">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
                Unsaved changes
              </span>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit('draft')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
            >
              <Save size={14} />
              <span className="hidden sm:inline">Save Draft</span>
              <span className="sm:hidden">Draft</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit('sent')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              <span className="hidden sm:inline">Save &amp; Send</span>
              <span className="sm:hidden">Send</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <SectionHeading
            icon={<Building size={16} className="text-indigo-600" />}
            title="Quotation Context & Company / Branch"
            hint="Required fields marked *"
          />
          <div className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Quotation Number *" error={fieldErrors.quotation_number}>
              <input
                type="text"
                value={meta.quotation_number}
                onChange={(e) =>
                  updateMeta('quotation_number', alnumUpper(clampStr(e.target.value, LIMITS.quotationNumberMax)))
                }
                placeholder="QT-2026-0001"
                className="field-input font-mono font-bold"
                minLength={LIMITS.quotationNumberMin}
                maxLength={LIMITS.quotationNumberMax}
                pattern="[A-Za-z0-9\-_/]+"
                autoComplete="off"
                spellCheck={false}
              />
            </Field>

            <Field label="Company *" error={fieldErrors.company_id}>
              {isBranchLocked ? (
                <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-700 flex items-center justify-between">
                  <span>{user?.active_company_name || user?.company_name || 'Assigned Company'}</span>
                  <span className="text-xs bg-slate-200 text-slate-600 px-2 py-0.5 rounded-md font-semibold">Assigned</span>
                </div>
              ) : (
                <select
                  value={meta.company_id}
                  onChange={(e) => {
                    const compId = e.target.value;
                    const match = branches.filter(
                      (b) => !b.company_id || String(b.company_id) === String(compId),
                    );
                    setMeta((prev) => ({
                      ...prev,
                      company_id: compId,
                      branch_id: match.length > 0 ? String(match[0].id) : '',
                    }));
                  }}
                  className="field-input"
                  required
                >
                  <option value="">-- Choose Company --</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              )}
            </Field>

            <Field label="Branch *" error={fieldErrors.branch_id}>
              {isBranchLocked && (user?.active_branch_id || user?.branch_id) ? (
                <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-700 flex items-center justify-between">
                  <span>{user?.active_branch_name || user?.branch_name || 'Assigned Branch'}</span>
                  <span className="text-xs bg-slate-200 text-slate-600 px-2 py-0.5 rounded-md font-semibold">Assigned</span>
                </div>
              ) : (
                <select
                  value={meta.branch_id}
                  onChange={(e) => updateMeta('branch_id', e.target.value)}
                  className="field-input"
                  required
                >
                  <option value="">-- Choose Branch --</option>
                  {filteredBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code || 'BR'})
                    </option>
                  ))}
                </select>
              )}
            </Field>

            <Field label="Quotation Date *" error={fieldErrors.quotation_date}>
              <input
                type="date"
                value={meta.quotation_date}
                onChange={(e) => updateMeta('quotation_date', e.target.value)}
                className="field-input"
                required
              />
            </Field>

            <Field label="Valid Until" error={fieldErrors.valid_until}>
              <input
                type="date"
                value={meta.valid_until}
                onChange={(e) => updateMeta('valid_until', e.target.value)}
                className="field-input"
                min={meta.quotation_date || undefined}
              />
            </Field>

            <Field label="Estimated Delivery Date" error={fieldErrors.estimated_delivery_date}>
              <div className="relative">
                <Truck
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="date"
                  value={meta.estimated_delivery_date}
                  onChange={(e) => updateMeta('estimated_delivery_date', e.target.value)}
                  className="field-input pl-8"
                  min={meta.quotation_date || undefined}
                />
              </div>
            </Field>
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <SectionHeading icon={<User size={16} className="text-indigo-600" />} title="Customer & Billing" />
            <button
              type="button"
              onClick={openCustomerModal}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 shadow-sm transition hover:bg-indigo-100"
            >
              <Plus size={13} /> New Customer / Dealer
            </button>
          </div>
          <div className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Select Existing Customer" className="sm:col-span-2">
              <div ref={customerDropdownRef} className="relative">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => {
                      setCustomerSearch(clampStr(e.target.value, LIMITS.nameMax));
                      setShowCustomerDropdown(true);
                      setCustomerHighlightIndex(-1);
                      if (meta.customer_id && e.target.value !== meta.customer_name) {
                        updateMeta('customer_id', '');
                      }
                    }}
                    onFocus={() => setShowCustomerDropdown(true)}
                    onKeyDown={(e) => {
                      if (!showCustomerDropdown || filteredCustomers.length === 0) return;
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setCustomerHighlightIndex((prev) => (prev + 1) % filteredCustomers.length);
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setCustomerHighlightIndex((prev) =>
                          prev <= 0 ? filteredCustomers.length - 1 : prev - 1,
                        );
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        if (customerHighlightIndex >= 0 && customerHighlightIndex < filteredCustomers.length) {
                          handleSelectCustomer(filteredCustomers[customerHighlightIndex]);
                        } else if (filteredCustomers.length > 0) {
                          handleSelectCustomer(filteredCustomers[0]);
                        }
                      } else if (e.key === 'Escape') {
                        setShowCustomerDropdown(false);
                      }
                    }}
                    placeholder="Search customer by name, phone, email, GSTIN, city..."
                    className="field-input pl-8 pr-20"
                    maxLength={LIMITS.nameMax}
                    autoComplete="off"
                  />

                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                    {meta.customer_id ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                        <CheckCircle size={10} /> Linked
                      </span>
                    ) : null}
                    {customerSearch && (
                      <button
                        type="button"
                        onClick={handleClearCustomer}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
                        title="Clear customer search"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </div>

                {showCustomerDropdown && (
                  <div className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl divide-y divide-slate-100">
                    <div className="bg-slate-50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 flex justify-between items-center">
                      <span>Directory ({filteredCustomers.length})</span>
                      {customerSearch ? <span>Matches for &ldquo;{customerSearch}&rdquo;</span> : <span>Click to select</span>}
                    </div>

                    {filteredCustomers.length === 0 ? (
                      <div className="p-3 text-center text-xs text-slate-500">
                        No customers found matching &ldquo;<span className="font-semibold text-slate-700">{customerSearch}</span>&rdquo;. You can enter custom client details directly.
                      </div>
                    ) : (
                      filteredCustomers.map((c, idx) => {
                        const isHighlighted = idx === customerHighlightIndex;
                        const isSelected = String(c.id) === String(meta.customer_id);
                        const phone = c.phone || c.contact_no || c.mobile;
                        const gstin = c.gst_number || c.gstin;
                        const city = c.billing_city || c.city;
                        const typeLabel = c.type || 'customer';
                        const typeBadge = typeLabel === 'dealer'
                          ? 'bg-violet-100 text-violet-700'
                          : typeLabel === 'distributor'
                            ? 'bg-teal-100 text-teal-700'
                            : 'bg-emerald-100 text-emerald-700';

                        return (
                          <div
                            key={c.id}
                            onMouseEnter={() => setCustomerHighlightIndex(idx)}
                            onClick={() => handleSelectCustomer(c)}
                            className={`w-full text-left p-2.5 transition flex items-center justify-between gap-3 cursor-pointer ${
                              isSelected
                                ? 'bg-indigo-50/90 text-indigo-900 font-medium'
                                : isHighlighted
                                ? 'bg-slate-50'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-xs text-slate-900 truncate">{c.name}</span>
                                <span className={`inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-semibold capitalize ${typeBadge}`}>
                                  {typeLabel}
                                </span>
                                {isSelected && (
                                  <span className="text-[10px] text-indigo-600 font-bold flex items-center gap-0.5">
                                    <CheckCircle size={10} /> Active
                                  </span>
                                )}
                              </div>
                              {c.contact_person && (
                                <p className="text-[11px] text-slate-600 mt-0.5">👤 {c.contact_person}</p>
                              )}
                              <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                                {phone && <span>📞 {phone}</span>}
                                {c.email && <span>✉️ {c.email}</span>}
                                {gstin && <span className="font-mono text-slate-600">GST: {gstin}</span>}
                                {city && <span>📍 {city}</span>}
                              </div>
                            </div>

                            <span className="shrink-0 rounded-lg px-2 py-1 text-[10px] font-semibold bg-slate-100 hover:bg-indigo-600 hover:text-white transition text-slate-700">
                              Select
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </Field>

            <Field label="Customer Name *" error={fieldErrors.customer_name}>
              <input
                type="text"
                value={meta.customer_name}
                onChange={(e) => updateMeta('customer_name', clampStr(e.target.value, LIMITS.nameMax))}
                placeholder="Full customer name"
                className="field-input"
                required
                minLength={LIMITS.nameMin}
                maxLength={LIMITS.nameMax}
                autoComplete="name"
              />
            </Field>

            <Field label="Phone / WhatsApp" error={fieldErrors.customer_phone}>
              <input
                type="tel"
                inputMode="tel"
                value={meta.customer_phone}
                onChange={(e) =>
                  updateMeta('customer_phone', phoneSafe(clampStr(e.target.value, LIMITS.phoneMax)))
                }
                placeholder="+91 98xxx xxxxx"
                className="field-input"
                minLength={LIMITS.phoneMin}
                maxLength={LIMITS.phoneMax}
                pattern="[+]?[0-9\s\-()]{7,20}"
                autoComplete="tel"
              />
            </Field>

            <Field label="Email" error={fieldErrors.customer_email}>
              <input
                type="email"
                inputMode="email"
                value={meta.customer_email}
                onChange={(e) => updateMeta('customer_email', clampStr(e.target.value, LIMITS.emailMax))}
                placeholder="client@example.com"
                className="field-input"
                maxLength={LIMITS.emailMax}
                autoComplete="email"
              />
            </Field>

            <Field label="GSTIN" error={fieldErrors.gstin}>
              <input
                type="text"
                value={meta.gstin}
                onChange={(e) =>
                  updateMeta('gstin', upperOnly(alnumUpper(clampStr(e.target.value, LIMITS.gstinLength))))
                }
                placeholder="27AAAAA0000A1Z5"
                className="field-input font-mono"
                minLength={LIMITS.gstinLength}
                maxLength={LIMITS.gstinLength}
                pattern="[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]"
                spellCheck={false}
              />
            </Field>

            <Field label="PAN" error={fieldErrors.pan}>
              <input
                type="text"
                value={meta.pan}
                onChange={(e) =>
                  updateMeta('pan', upperOnly(clampStr(e.target.value.replace(/[^A-Za-z0-9]/g, ''), LIMITS.panLength)))
                }
                placeholder="ABCDE1234F"
                className="field-input font-mono"
                minLength={LIMITS.panLength}
                maxLength={LIMITS.panLength}
                pattern="[A-Z]{5}[0-9]{4}[A-Z]"
                spellCheck={false}
              />
            </Field>

            <Field label="Billing Address" className="sm:col-span-2 lg:col-span-4">
              <textarea
                value={meta.billing_address}
                onChange={(e) => updateMeta('billing_address', clampStr(e.target.value, LIMITS.addressMax))}
                placeholder="Street, city, state, pin"
                className="field-input resize-y py-2"
                maxLength={LIMITS.addressMax}
                rows={2}
                autoComplete="street-address"
              />
              <p className="mt-1 text-[10px] text-slate-400 text-right">
                {meta.billing_address.length} / {LIMITS.addressMax}
              </p>
            </Field>
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <FileText size={16} className="text-indigo-600" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">Line Items</h2>
                <p className="text-[11px] text-slate-500">
                  Search the catalog to add items with live stock &amp; prices.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openProductModal()}
                className="inline-flex items-center gap-1.5 self-start rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 sm:self-auto"
              >
                <Plus size={13} /> New Product
              </button>
              <button
                type="button"
                onClick={addItemRow}
                className="inline-flex items-center gap-1.5 self-start rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 sm:self-auto"
              >
                <Plus size={14} /> Add Line
              </button>
            </div>
          </div>

          {fieldErrors.items && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <AlertCircle size={14} /> {fieldErrors.items}
            </div>
          )}

          <div className="relative">
            <div className="relative">
              <Search
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => {
                  setCatalogSearch(clampStr(e.target.value, LIMITS.nameMax));
                  setShowDropdown(true);
                  setHighlight(-1);
                }}
                onFocus={() => catalogSearch.trim() && setShowDropdown(true)}
                onKeyDown={(e) => {
                  if (!showDropdown || filteredProducts.length === 0) {
                    if (e.key === 'Escape') setShowDropdown(false);
                    return;
                  }
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setHighlight((i) => (i + 1) % filteredProducts.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setHighlight((i) => (i <= 0 ? filteredProducts.length - 1 : i - 1));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const chosen =
                      highlight >= 0 ? filteredProducts[highlight] : filteredProducts[0];
                    if (chosen) {
                      handleSelectProductFromSearch(chosen);
                      setCatalogSearch('');
                      setShowDropdown(false);
                    }
                  } else if (e.key === 'Escape') {
                    setShowDropdown(false);
                  }
                }}
                placeholder="Search products by name, SKU, barcode, or brand…"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/60 py-2.5 pl-10 pr-10 text-xs shadow-inner transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100 md:text-sm"
                aria-autocomplete="list"
                aria-expanded={showDropdown}
                maxLength={LIMITS.nameMax}
                autoComplete="off"
              />
              {catalogSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setCatalogSearch('');
                    setShowDropdown(false);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {showDropdown && catalogSearch.trim() && (
              <div className="absolute left-0 right-0 z-50 mt-1.5 max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
                {filteredProducts.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">
                    <p>
                      No products found for &ldquo;
                      <span className="font-semibold text-slate-700">{catalogSearch}</span>
                      &rdquo;.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        openProductModal(catalogSearch.trim());
                        setShowDropdown(false);
                      }}
                      className="mt-2 inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline"
                    >
                      <Plus size={12} /> Create product &ldquo;{catalogSearch}&rdquo;
                    </button>
                  </div>
                ) : (
                  filteredProducts.map((p, idx) => (
                    <ProductSearchRow
                      key={p.id}
                      product={p}
                      highlighted={idx === highlight}
                      onClick={() => {
                        handleSelectProductFromSearch(p);
                        setCatalogSearch('');
                        setShowDropdown(false);
                      }}
                      onHover={() => setHighlight(idx)}
                    />
                  ))
                )}
              </div>
            )}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Item</th>
                  <th className="w-28 px-3 py-3">HSN</th>
                  <th className="w-24 px-3 py-3">Qty</th>
                  <th className="w-28 px-3 py-3">Rate (₹)</th>
                  <th className="w-24 px-3 py-3">Disc %</th>
                  <th className="w-24 px-3 py-3">GST</th>
                  <th className="w-16 px-3 py-3 text-center">Inter</th>
                  <th className="w-32 px-4 py-3 text-right">Total</th>
                  <th className="w-10 px-2 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item, idx) => (
                  <LineItemRow
                    key={item.uid}
                    index={idx}
                    item={item}
                    products={products}
                    canRemove={items.length > 1}
                    onUpdate={updateItem}
                    onRemove={removeItemRow}
                    onProductSelect={handleProductSelect}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Terms &amp; Remarks</h2>
            <Field label="Terms and Conditions" error={fieldErrors.terms_and_conditions}>
              <textarea
                rows={4}
                value={meta.terms_and_conditions}
                onChange={(e) =>
                  updateMeta('terms_and_conditions', clampStr(e.target.value, LIMITS.notesMax))
                }
                className="field-input resize-y py-2"
                maxLength={LIMITS.notesMax}
              />
              <p className="mt-1 text-[10px] text-slate-400 text-right">
                {meta.terms_and_conditions.length} / {LIMITS.notesMax}
              </p>
            </Field>
            <Field label="Internal Notes" error={fieldErrors.notes}>
              <textarea
                rows={2}
                value={meta.notes}
                onChange={(e) => updateMeta('notes', clampStr(e.target.value, LIMITS.notesMax))}
                placeholder="Optional internal remarks"
                className="field-input resize-y py-2"
                maxLength={LIMITS.notesMax}
              />
              <p className="mt-1 text-[10px] text-slate-400 text-right">
                {meta.notes.length} / {LIMITS.notesMax}
              </p>
            </Field>
          </div>

          <div className="sticky top-20 space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-sm">
            <h2 className="border-b border-slate-100 pb-2 text-sm font-bold text-slate-900">
              Financial Summary
            </h2>
            <SummaryLine label="Gross Subtotal" value={formatMoney(totals.subtotal)} />
            {totals.discount > 0 && (
              <SummaryLine label="Discount" value={`- ${formatMoney(totals.discount)}`} tone="emerald" />
            )}
            <SummaryLine label="Taxable Value" value={formatMoney(totals.taxable)} bold />
            {totals.cgst > 0 && <SummaryLine label="CGST" value={formatMoney(totals.cgst)} muted />}
            {totals.sgst > 0 && <SummaryLine label="SGST" value={formatMoney(totals.sgst)} muted />}
            {totals.igst > 0 && <SummaryLine label="IGST" value={formatMoney(totals.igst)} muted />}

            <ChargeInput
              label="Shipping / Freight"
              value={charges.shipping_charges}
              onChange={(v) => updateCharge('shipping_charges', clampNum(v, LIMITS.chargesMin, LIMITS.chargesMax))}
              min={LIMITS.chargesMin}
              max={LIMITS.chargesMax}
            />
            <ChargeInput
              label="Packing & Other"
              value={charges.other_charges}
              onChange={(v) => updateCharge('other_charges', clampNum(v, LIMITS.chargesMin, LIMITS.chargesMax))}
              min={LIMITS.chargesMin}
              max={LIMITS.chargesMax}
            />
            <ChargeInput
              label="Round Off"
              value={charges.round_off}
              onChange={(v) => updateCharge('round_off', clampNum(v, LIMITS.roundOffMin, LIMITS.roundOffMax))}
              allowNegative
              min={LIMITS.roundOffMin}
              max={LIMITS.roundOffMax}
            />

            <div className="flex items-center justify-between border-t-2 border-slate-900 pt-3 text-sm font-bold text-slate-900">
              <span>Grand Total</span>
              <span className="text-xl text-indigo-600">{formatMoney(totals.grand)}</span>
            </div>
          </div>
        </section>
      </main>

      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
          >
            Cancel
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit('draft')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
            >
              <Save size={15} /> Save Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit('sent')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-6 py-2.5 text-xs font-semibold text-white shadow-md transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              {saving ? 'Saving…' : 'Save & View'}
            </button>
          </div>
        </div>
      </div>

      {showCustomerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <User className="text-indigo-600" size={18} />
                <h3 className="text-sm font-bold text-slate-900">
                  Add New {newCustomerForm.type === 'dealer' ? 'Dealer' : newCustomerForm.type === 'distributor' ? 'Distributor' : 'Customer'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomerModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateCustomer} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Type *</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { value: 'customer', label: 'Customer', icon: User },
                      { value: 'dealer', label: 'Dealer', icon: ShoppingBag },
                      { value: 'distributor', label: 'Distributor', icon: Boxes },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = newCustomerForm.type === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setNewCustomerForm((p) => ({ ...p, type: opt.value }))}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                          active
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-100'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <Icon size={13} />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Company *</label>
                  <select
                    required
                    value={newCustomerForm.company_id}
                    onChange={(e) => {
                      const compId = e.target.value;
                      const matches = branches.filter(
                        (b) => !b.company_id || String(b.company_id) === String(compId),
                      );
                      setNewCustomerForm((p) => ({
                        ...p,
                        company_id: compId,
                        branch_id: matches.length > 0 ? String(matches[0].id) : '',
                      }));
                    }}
                    className="field-input w-full"
                  >
                    <option value="">-- Choose Company --</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Branch</label>
                  <select
                    value={newCustomerForm.branch_id}
                    onChange={(e) => setNewCustomerForm((p) => ({ ...p, branch_id: e.target.value }))}
                    className="field-input w-full"
                  >
                    <option value="">-- No Branch --</option>
                    {branchesForCustomerModal.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code || 'BR'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  {newCustomerForm.type === 'customer' ? 'Customer' : newCustomerForm.type === 'dealer' ? 'Dealer' : 'Distributor'} / Company Name *
                </label>
                <input
                  type="text"
                  required
                  value={newCustomerForm.name}
                  onChange={(e) => setNewCustomerForm((p) => ({ ...p, name: clampStr(e.target.value, LIMITS.nameMax) }))}
                  placeholder="e.g. Acme Enterprises Ltd."
                  className="field-input w-full"
                  minLength={LIMITS.nameMin}
                  maxLength={LIMITS.nameMax}
                  autoComplete="organization"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Contact Person
                </label>
                <div className="relative">
                  <UserCircle
                    size={14}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="text"
                    value={newCustomerForm.contact_person}
                    onChange={(e) =>
                      setNewCustomerForm((p) => ({ ...p, contact_person: clampStr(e.target.value, LIMITS.contactPersonMax) }))
                    }
                    placeholder="e.g. Rahul Sharma (Manager)"
                    className="field-input w-full pl-8"
                    maxLength={LIMITS.contactPersonMax}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Phone / WhatsApp</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={newCustomerForm.phone}
                    onChange={(e) =>
                      setNewCustomerForm((p) => ({ ...p, phone: phoneSafe(clampStr(e.target.value, LIMITS.phoneMax)) }))
                    }
                    placeholder="9876543210"
                    className="field-input w-full"
                    minLength={LIMITS.phoneMin}
                    maxLength={LIMITS.phoneMax}
                    pattern="[+]?[0-9\s\-()]{7,20}"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    inputMode="email"
                    value={newCustomerForm.email}
                    onChange={(e) =>
                      setNewCustomerForm((p) => ({ ...p, email: clampStr(e.target.value, LIMITS.emailMax) }))
                    }
                    placeholder="billing@acme.com"
                    className="field-input w-full"
                    maxLength={LIMITS.emailMax}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">GSTIN</label>
                  <input
                    type="text"
                    value={newCustomerForm.gst_number}
                    onChange={(e) =>
                      setNewCustomerForm((p) => ({
                        ...p,
                        gst_number: upperOnly(alnumUpper(clampStr(e.target.value, LIMITS.gstinLength))),
                      }))
                    }
                    placeholder="22AAAAA0000A1Z5"
                    className="field-input w-full font-mono uppercase"
                    minLength={LIMITS.gstinLength}
                    maxLength={LIMITS.gstinLength}
                    pattern="[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]"
                    spellCheck={false}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">PAN</label>
                  <input
                    type="text"
                    value={newCustomerForm.pan}
                    onChange={(e) =>
                      setNewCustomerForm((p) => ({
                        ...p,
                        pan: upperOnly(clampStr(e.target.value.replace(/[^A-Za-z0-9]/g, ''), LIMITS.panLength)),
                      }))
                    }
                    placeholder="ABCDE1234F"
                    className="field-input w-full font-mono uppercase"
                    minLength={LIMITS.panLength}
                    maxLength={LIMITS.panLength}
                    pattern="[A-Z]{5}[0-9]{4}[A-Z]"
                    spellCheck={false}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Street Address</label>
                <textarea
                  rows={2}
                  value={newCustomerForm.billing_street}
                  onChange={(e) => setNewCustomerForm((p) => ({ ...p, billing_street: clampStr(e.target.value, LIMITS.addressMax) }))}
                  placeholder="Office #101, Industrial Area"
                  className="field-input w-full"
                  maxLength={LIMITS.addressMax}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <StateDistrictSelect
                  layout="contents"
                  stateValue={newCustomerForm.billing_state}
                  districtValue={newCustomerForm.billing_city}
                  onStateChange={(v) => setNewCustomerForm((p) => ({ ...p, billing_state: v }))}
                  onDistrictChange={(v) => setNewCustomerForm((p) => ({ ...p, billing_city: v }))}
                  stateLabel="State"
                  districtLabel="City / District"
                />
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Pincode</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={newCustomerForm.billing_pincode}
                    onChange={(e) =>
                      setNewCustomerForm((p) => ({
                        ...p,
                        billing_pincode: digitsOnly(clampStr(e.target.value, LIMITS.pincodeMax)),
                      }))
                    }
                    placeholder="110001"
                    className="field-input w-full font-mono"
                    minLength={LIMITS.pincodeMin}
                    maxLength={LIMITS.pincodeMax}
                    pattern="[0-9]{4,10}"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCustomerModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={customerSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
                >
                  {customerSubmitting && <Loader2 size={13} className="animate-spin" />}
                  {customerSubmitting ? 'Creating…' : 'Save & Select'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showProductModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Package className="text-emerald-600" size={18} />
                <h3 className="text-sm font-bold text-slate-900">Add New Product</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateProduct} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Company *</label>
                  <select
                    required
                    value={newProductForm.company_id}
                    onChange={(e) => {
                      const compId = e.target.value;
                      const matches = branches.filter(
                        (b) => !b.company_id || String(b.company_id) === String(compId),
                      );
                      setNewProductForm((p) => ({
                        ...p,
                        company_id: compId,
                        branch_id: matches.length > 0 ? String(matches[0].id) : '',
                      }));
                    }}
                    className="field-input w-full"
                  >
                    <option value="">-- Choose Company --</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Branch</label>
                  <select
                    value={newProductForm.branch_id}
                    onChange={(e) => setNewProductForm((p) => ({ ...p, branch_id: e.target.value }))}
                    className="field-input w-full"
                  >
                    <option value="">-- No Branch --</option>
                    {branchesForProductModal.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code || 'BR'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Product Name *</label>
                <input
                  type="text"
                  required
                  value={newProductForm.name}
                  onChange={(e) => setNewProductForm((p) => ({ ...p, name: clampStr(e.target.value, LIMITS.nameMax) }))}
                  placeholder="e.g. Premium Hydraulic Valve 1/2"
                  className="field-input w-full"
                  minLength={LIMITS.nameMin}
                  maxLength={LIMITS.nameMax}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">SKU</label>
                  <input
                    type="text"
                    value={newProductForm.sku}
                    onChange={(e) => setNewProductForm((p) => ({ ...p, sku: alnumUpper(clampStr(e.target.value, LIMITS.skuMax)) }))}
                    placeholder="Auto-generated if empty"
                    className="field-input w-full font-mono"
                    maxLength={LIMITS.skuMax}
                    spellCheck={false}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Unit</label>
                  <select
                    value={newProductForm.unit}
                    onChange={(e) => setNewProductForm((p) => ({ ...p, unit: e.target.value }))}
                    className="field-input w-full"
                  >
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Sale Price (₹) *</label>
                  <input
                    type="number"
                    required
                    inputMode="decimal"
                    step="0.01"
                    min={LIMITS.unitPriceMin}
                    max={LIMITS.unitPriceMax}
                    value={newProductForm.sale_price}
                    onChange={(e) => setNewProductForm((p) => ({ ...p, sale_price: e.target.value }))}
                    placeholder="0.00"
                    className="field-input w-full"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">HSN / SAC Code</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={newProductForm.hsn_sac_code}
                    onChange={(e) =>
                      setNewProductForm((p) => ({
                        ...p,
                        hsn_sac_code: digitsOnly(clampStr(e.target.value, LIMITS.hsnMax)),
                      }))
                    }
                    placeholder="8481"
                    className="field-input w-full font-mono"
                    maxLength={LIMITS.hsnMax}
                    pattern="[0-9]{0,8}"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">GST Tax Rate (%)</label>
                  <select
                    value={newProductForm.tax_rate}
                    onChange={(e) => setNewProductForm((p) => ({ ...p, tax_rate: e.target.value }))}
                    className="field-input w-full"
                  >
                    <option value="0">0%</option>
                    <option value="5">5%</option>
                    <option value="12">12%</option>
                    <option value="18">18%</option>
                    <option value="28">28%</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Initial Stock</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={LIMITS.stockMin}
                    max={LIMITS.stockMax}
                    step="1"
                    value={newProductForm.stock_quantity}
                    onChange={(e) => setNewProductForm((p) => ({ ...p, stock_quantity: digitsOnly(e.target.value) }))}
                    placeholder="0"
                    className="field-input w-full"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={newProductForm.description}
                  onChange={(e) => setNewProductForm((p) => ({ ...p, description: clampStr(e.target.value, LIMITS.descriptionMax) }))}
                  placeholder="Item details, model, specifications…"
                  className="field-input w-full"
                  maxLength={LIMITS.descriptionMax}
                />
                <p className="mt-1 text-[10px] text-slate-400 text-right">
                  {newProductForm.description.length} / {LIMITS.descriptionMax}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowProductModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={productSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white shadow-sm hover:bg-emerald-500 disabled:opacity-50"
                >
                  {productSubmitting && <Loader2 size={13} className="animate-spin" />}
                  {productSubmitting ? 'Creating…' : 'Save & Add Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <style>{`
        @keyframes slideIn { from { opacity:0; transform: translateX(20px); } to { opacity:1; transform: translateX(0); } }
        .animate-slide-in { animation: slideIn 0.22s ease-out; }
        .field-input {
          margin-top: 6px;
          height: 40px;
          width: 100%;
          border-radius: 12px;
          border: 1px solid #e2e8f0;
          padding-left: 12px;
          padding-right: 12px;
          font-size: 12px;
          outline: none;
          transition: border-color .15s, box-shadow .15s;
        }
        .field-input:focus {
          border-color: #6366f1;
          box-shadow: 0 0 0 3px rgba(99,102,241,.12);
        }
        textarea.field-input { height: auto; padding-top: 8px; padding-bottom: 8px; }
      `}</style>
    </div>
  );
}

/* ============================================================
 * Subcomponents
 * ========================================================== */

function SectionHeading({
  icon,
  title,
  hint,
}: {
  icon: React.ReactNode;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
      <div className="flex items-center gap-2">
        {icon}
        <h2 className="text-sm font-bold text-slate-900">{title}</h2>
      </div>
      {hint && <span className="text-[11px] text-slate-400">{hint}</span>}
    </div>
  );
}

function Field({
  label,
  error,
  children,
  className = '',
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="block font-medium text-slate-700">{label}</label>
      {children}
      {error && (
        <p className="mt-1 flex items-center gap-1 text-[10px] font-medium text-rose-600">
          <AlertCircle size={10} /> {error}
        </p>
      )}
    </div>
  );
}

function SummaryLine({
  label,
  value,
  bold,
  muted,
  tone,
}: {
  label: string;
  value: string;
  bold?: boolean;
  muted?: boolean;
  tone?: 'emerald';
}) {
  return (
    <div className="flex justify-between py-0.5">
      <span className={muted ? 'text-slate-500' : 'text-slate-700'}>{label}</span>
      <span
        className={`${bold ? 'font-semibold text-slate-900' : 'text-slate-700'} ${
          tone === 'emerald' ? 'text-emerald-600 font-semibold' : ''
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function ChargeInput({
  label,
  value,
  onChange,
  allowNegative,
  min,
  max,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  allowNegative?: boolean;
  min?: number;
  max?: number;
}) {
  return (
    <div className="flex items-center justify-between pt-2">
      <span className="text-slate-600">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        step="0.01"
        min={allowNegative ? min : (min ?? 0)}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-8 w-32 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-right text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
      />
    </div>
  );
}

function ProductSearchRow({
  product,
  highlighted,
  onClick,
  onHover,
}: {
  product: any;
  highlighted: boolean;
  onClick: () => void;
  onHover: () => void;
}) {
  const stock = safeNum(product.stock_quantity);
  const reorder = safeNum(product.reorder_level) || 5;
  const price = pickProductPrice(product);
  const unit = product.unit || 'pcs';
  const gst = pickProductTax(product);
  const isOut = stock <= 0;
  const isLow = !isOut && stock <= reorder;

  return (
    <div
      onMouseEnter={onHover}
      onClick={onClick}
      role="option"
      aria-selected={highlighted}
      className={`flex cursor-pointer items-center justify-between gap-3 p-3 transition ${
        highlighted ? 'bg-indigo-50/80' : 'hover:bg-slate-50'
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-xs font-semibold text-slate-900">{product.name}</span>
          {product.sku && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
              {product.sku}
            </span>
          )}
        </div>
        <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-500">
          {product.brand && <span>{product.brand}</span>}
          <span>GST {gst}%</span>
          {product.unit && <span>{product.unit}</span>}
        </div>
      </div>

      <div className="flex flex-shrink-0 items-center gap-2">
        {isOut ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" /> Out
          </span>
        ) : isLow ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> {stock} {unit}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> {stock} {unit}
          </span>
        )}
        <div className="text-xs font-bold text-slate-900">₹{price.toFixed(2)}</div>
        <span className="rounded-lg bg-indigo-600 px-2 py-1 text-[10px] font-semibold text-white">
          + Add
        </span>
      </div>
    </div>
  );
}

/* ============================================================
 * Memoized line item row
 * ========================================================== */
interface LineItemRowProps {
  index: number;
  item: QuotationLineItem;
  products: any[];
  canRemove: boolean;
  onUpdate: (idx: number, patch: Partial<QuotationLineItem>) => void;
  onRemove: (idx: number) => void;
  onProductSelect: (idx: number, productIdStr: string) => void;
}

const LineItemRow = memo(function LineItemRow({
  index,
  item,
  products,
  canRemove,
  onUpdate,
  onRemove,
  onProductSelect,
}: LineItemRowProps) {
  const gross = safeNum(item.quantity) * safeNum(item.unit_price);
  const disc = (gross * safeNum(item.discount_percent)) / 100;
  const taxable = Math.max(0, gross - disc);
  const tax = (taxable * safeNum(item.gst_slab)) / 100;
  const lineTotal = taxable + tax;

  const productMeta = useMemo(() => {
    if (!item.product_id) return null;
    const p = products.find((x) => x.id === item.product_id);
    if (!p) return null;
    const stock = item.stock_quantity ?? p.stock_quantity ?? 0;
    const unit = item.unit || p.unit || 'units';
    const catalogRate = pickProductPrice(p);
    const exceeds = safeNum(item.quantity) > stock;
    return { stock, unit, catalogRate, exceeds };
  }, [item.product_id, item.stock_quantity, item.unit, item.quantity, products]);

  const productOptions = useMemo(() => {
    if (products.length > PRODUCT_SELECT_LIMIT) return null;
    return products.map((p) => {
      const pStock = p.stock_quantity ?? 0;
      const price = pickProductPrice(p);
      return (
        <option key={p.id} value={p.id}>
          {p.name} {p.sku ? `[${p.sku}]` : ''} — ₹{price.toFixed(2)}{' '}
          {pStock <= 0 ? '(Out of stock)' : `(Stock: ${pStock})`}
        </option>
      );
    });
  }, [products]);

  return (
    <tr className="hover:bg-slate-50/50">
      <td className="space-y-1.5 px-4 py-3">
        {productOptions ? (
          <select
            value={item.product_id || ''}
            onChange={(e) => onProductSelect(index, e.target.value)}
            className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs focus:border-indigo-500"
          >
            <option value="">— Choose from catalog —</option>
            {productOptions}
          </select>
        ) : (
          <div className="rounded-lg bg-slate-50 px-2 py-1.5 text-[10px] text-slate-500">
            Use search above to add from {products.length.toLocaleString()} products
          </div>
        )}

        <input
          type="text"
          value={item.item_name}
          onChange={(e) => onUpdate(index, { item_name: clampStr(e.target.value, LIMITS.nameMax) })}
          placeholder="Item name"
          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs font-semibold focus:border-indigo-500 focus:outline-none"
          maxLength={LIMITS.nameMax}
          required
        />

        {productMeta ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold ${
                productMeta.stock <= 0
                  ? 'border border-rose-200 bg-rose-50 text-rose-700'
                  : productMeta.exceeds
                    ? 'border border-amber-200 bg-amber-50 text-amber-700'
                    : 'border border-emerald-200 bg-emerald-50 text-emerald-700'
              }`}
            >
              <Package size={10} /> Stock: {productMeta.stock} {productMeta.unit}
            </span>
            {productMeta.exceeds && (
              <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100/70 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                <AlertTriangle size={10} className="text-amber-600" /> Exceeds stock
              </span>
            )}
            {productMeta.catalogRate > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                <Tag size={10} /> ₹{productMeta.catalogRate.toFixed(2)}
              </span>
            )}
          </div>
        ) : (
          <div className="text-[10px] italic text-slate-400">Custom non-catalog item</div>
        )}
      </td>

      <td className="px-3 py-3">
        <input
          type="text"
          inputMode="numeric"
          value={item.hsn_code || ''}
          onChange={(e) =>
            onUpdate(index, { hsn_code: digitsOnly(clampStr(e.target.value, LIMITS.hsnMax)) })
          }
          placeholder="HSN/SAC"
          className="h-8 w-full rounded-lg border border-slate-200 px-2 font-mono text-xs focus:border-indigo-500 focus:outline-none"
          maxLength={LIMITS.hsnMax}
          pattern="[0-9]{0,8}"
        />
      </td>

      <td className="px-3 py-3">
        <input
          type="number"
          inputMode="decimal"
          step="0.01"
          min={LIMITS.quantityMin}
          max={LIMITS.quantityMax}
          value={item.quantity}
          onChange={(e) => onUpdate(index, { quantity: Number(e.target.value) })}
          className="h-8 w-full rounded-lg border border-slate-200 px-2 text-xs font-medium focus:border-indigo-500 focus:outline-none"
        />
      </td>

      <td className="px-3 py-3">
        <input
          type="number"
          inputMode="decimal"
          step="0.01"
          min={LIMITS.unitPriceMin}
          max={LIMITS.unitPriceMax}
          value={item.unit_price}
          onChange={(e) => onUpdate(index, { unit_price: Number(e.target.value) })}
          className="h-8 w-full rounded-lg border border-slate-200 px-2 text-xs font-medium focus:border-indigo-500 focus:outline-none"
        />
      </td>

      <td className="px-3 py-3">
        <input
          type="number"
          inputMode="decimal"
          step="0.01"
          min={LIMITS.discountMin}
          max={LIMITS.discountMax}
          value={item.discount_percent}
          onChange={(e) =>
            onUpdate(index, {
              discount_percent: clampNum(Number(e.target.value), LIMITS.discountMin, LIMITS.discountMax),
            })
          }
          className="h-8 w-full rounded-lg border border-slate-200 px-2 text-xs focus:border-indigo-500 focus:outline-none"
        />
      </td>

      <td className="px-3 py-3">
        <select
          value={item.gst_slab}
          onChange={(e) => onUpdate(index, { gst_slab: Number(e.target.value) })}
          className="h-8 w-full rounded-lg border border-slate-200 px-2 text-xs focus:border-indigo-500"
        >
          {GST_SLABS.map((s) => (
            <option key={s} value={s}>
              {s}%
            </option>
          ))}
        </select>
      </td>

      <td className="px-3 py-3 text-center">
        <input
          type="checkbox"
          checked={item.is_inter_state}
          onChange={(e) => onUpdate(index, { is_inter_state: e.target.checked })}
          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
        />
      </td>

      <td className="px-4 py-3 text-right font-bold text-slate-900">{formatMoney(lineTotal)}</td>

      <td className="px-2 py-3 text-center">
        <button
          type="button"
          disabled={!canRemove}
          onClick={() => onRemove(index)}
          className="rounded-lg p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 disabled:cursor-not-allowed disabled:opacity-30"
          aria-label={`Remove row ${index + 1}`}
        >
          <Trash2 size={14} />
        </button>
      </td>
    </tr>
  );
});

export default CreateQuotationPage;