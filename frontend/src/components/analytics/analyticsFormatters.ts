import { AnalyticsFilterState } from '../../types/analytics';

export const formatInr = (value: number | null | undefined, decimals = 0): string => {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number(value));
};

export const formatNumber = (value: number | null | undefined, decimals = 0): string => {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number(value));
};

export const formatPct = (value: number | null | undefined, decimals = 1): string => {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  return `${Number(value).toFixed(decimals)}%`;
};

export const buildAnalyticsQueryParams = (filters: AnalyticsFilterState, extra: Record<string, unknown> = {}): Record<string, unknown> => {
  const params: Record<string, unknown> = {
    period: filters.period || undefined,
    from: filters.from || undefined,
    to: filters.to || undefined,
    compare_mode: filters.compare_mode || undefined,
    group_by: filters.group_by || undefined,
    company_id: filters.company_id && filters.company_id !== 'all' ? filters.company_id : undefined,
    branch_id: filters.branch_id && filters.branch_id !== 'all' ? filters.branch_id : undefined,
    salesperson_id: filters.salesperson_id && filters.salesperson_id !== 'all' ? filters.salesperson_id : undefined,
    product_id: filters.product_id && filters.product_id !== 'all' ? filters.product_id : undefined,
    category: filters.category && filters.category !== 'all' ? filters.category : undefined,
    brand: filters.brand && filters.brand !== 'all' ? filters.brand : undefined,
    customer_type: filters.customer_type && filters.customer_type !== 'all' ? filters.customer_type : undefined,
    customer_classification: filters.customer_classification && filters.customer_classification !== 'all' ? filters.customer_classification : undefined,
    invoice_status: filters.invoice_status && filters.invoice_status !== 'all' ? filters.invoice_status : undefined,
    payment_status: filters.payment_status && filters.payment_status !== 'all' ? filters.payment_status : undefined,
    customer_cohort_type: filters.customer_cohort_type && filters.customer_cohort_type !== 'all' ? filters.customer_cohort_type : undefined,
    inactivity_days: filters.inactivity_days || undefined,
    lost_days: filters.lost_days || undefined,
    search: filters.search?.trim() || undefined,
    ...extra,
  };

  // When period is custom, don't send preset period name
  if (filters.period === 'custom') {
    delete params.period;
  } else {
    delete params.from;
    delete params.to;
  }

  return params;
};

export const DEFAULT_ANALYTICS_FILTERS: AnalyticsFilterState = {
  period: '30d',
  from: '',
  to: '',
  compare_mode: 'previous_period',
  group_by: 'monthly',
  company_id: 'all',
  branch_id: 'all',
  salesperson_id: 'all',
  product_id: 'all',
  category: 'all',
  brand: 'all',
  customer_type: 'all',
  customer_classification: 'all',
  invoice_status: 'all',
  payment_status: 'all',
  customer_cohort_type: 'all',
  inactivity_days: 60,
  lost_days: 180,
  search: '',
};
