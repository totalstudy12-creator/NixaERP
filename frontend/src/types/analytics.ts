export type AnalyticsGroupBy = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
export type AnalyticsCompareMode = 'previous_period' | 'previous_month' | 'previous_quarter' | 'previous_year';

export interface AnalyticsFilterState {
  period: string;
  from: string;
  to: string;
  compare_mode: AnalyticsCompareMode;
  group_by: AnalyticsGroupBy;
  company_id: string;
  branch_id: string;
  salesperson_id: string;
  product_id: string;
  category: string;
  brand: string;
  customer_type: string;
  customer_classification: string;
  invoice_status: string;
  payment_status: string;
  customer_cohort_type: string;
  inactivity_days: number;
  lost_days: number;
  search: string;
}

export interface AnalyticsAccessFlags {
  can_view_financials: boolean;
  can_view_salesperson: boolean;
  can_view_branch: boolean;
  can_export: boolean;
}

export interface MetricWithComparison<T = number> {
  value: T;
  previous: T;
  change_pct: number | null;
}

export interface CustomerOverviewResponse {
  period: {
    from: string;
    to: string;
    prev_from: string;
    prev_to: string;
    days: number;
    inactivity_days: number;
    lost_days: number;
    timezone: string;
    amount_basis: string;
  };
  kpis: {
    total_unique_customers: MetricWithComparison;
    new_customers: MetricWithComparison;
    returning_customers: MetricWithComparison;
    repeat_purchasers: MetricWithComparison;
    no_repeat_customers: MetricWithComparison;
    active_customers: MetricWithComparison;
    inactive_customers: MetricWithComparison;
    lost_customers: MetricWithComparison;
    avg_purchase_frequency: MetricWithComparison;
    avg_days_between_purchases: MetricWithComparison;
    walk_in_invoice_count: number;
    returning_customer_revenue?: MetricWithComparison;
    new_customer_revenue?: MetricWithComparison;
    avg_invoice_value?: MetricWithComparison;
    returning_revenue_pct?: MetricWithComparison;
    total_identified_revenue?: MetricWithComparison;
  };
  access: AnalyticsAccessFlags;
}

export interface ReturningCustomerSeriesPoint {
  period: string;
  new_customers: number;
  returning_customers: number;
  repeat_customers: number;
  total_customers: number;
  invoice_count: number;
  returning_customer_pct: number;
  repeat_purchase_frequency: number;
  new_revenue?: number;
  returning_revenue?: number;
  repeat_revenue?: number;
  total_revenue?: number;
  returning_revenue_pct?: number;
  avg_invoice_value?: number;
}

export interface ReturningCustomerResponse {
  group_by: AnalyticsGroupBy;
  summary: {
    total_invoice_count: number;
    unique_customers: number;
    new_customers: number;
    returning_customers: number;
    repeat_customers: number;
    avg_invoices_per_customer: number;
    amount_basis: string;
    new_customer_revenue?: number;
    returning_customer_revenue?: number;
    repeat_customer_revenue?: number;
    total_net_revenue?: number;
    total_gross_invoice_value?: number;
    sales_returns_deducted?: number;
    returning_revenue_pct?: number;
    new_revenue_pct?: number;
    avg_revenue_per_customer?: number;
    avg_invoice_value?: number;
    avg_order_value?: number;
    returning_revenue_growth_pct?: number | null;
  };
  series: ReturningCustomerSeriesPoint[];
  access: AnalyticsAccessFlags;
}

export interface CustomerPurchaseHistoryRow {
  customer_id: number;
  customer_name: string;
  mobile_number?: string | null;
  customer_type?: string | null;
  first_invoice_date: string;
  latest_invoice_date: string;
  total_invoices: number;
  in_period_invoices: number;
  is_returning_in_period: boolean;
  is_new_in_period: boolean;
  avg_days_between_purchases?: number | null;
  days_since_last_purchase: number;
  customer_classification: string;
  classification_reason: string;
  assigned_salesperson_id?: number | null;
  assigned_salesperson: string;
  total_purchase_amount?: number;
  gross_purchase_amount?: number;
  total_payments?: number;
  outstanding_balance?: number;
  average_invoice_value?: number;
}

export interface PaginationMeta {
  current_page: number;
  per_page: number;
  total: number;
  last_page: number;
}

export interface CustomerRetentionResponse {
  summary: {
    total_identified_customers: number;
    active_customers: number;
    lapsed_customers: number;
    churn_lapse_rate: number | null;
    overall_repeat_rate: number | null;
    inactivity_threshold_days: number;
  };
  monthly_series: Array<{
    month: string;
    is_current_incomplete: boolean;
    total_customers: number;
    new_customers: number;
    returning_customers: number;
    repeat_customers: number;
    repeat_purchase_rate: number | null;
    retention_rate: number | null;
    returning_revenue_rate: number | null;
    new_revenue?: number;
    returning_revenue?: number;
    total_revenue?: number;
  }>;
  access: AnalyticsAccessFlags;
}

export interface CohortRow {
  cohort_month: string;
  initial_count: number;
  periods: Array<{
    offset: number;
    month: string;
    customers_count: number;
    retention_pct: number;
    revenue?: number;
  }>;
}

export interface CustomerCohortsResponse {
  cohorts: CohortRow[];
  max_offset: number;
  definition: string;
  access: AnalyticsAccessFlags;
}

export interface SegmentRules {
  inactivity_days: number;
  lost_days: number;
  at_risk_multiplier: number;
  new_customer_days: number;
  regular_min_invoices: number;
  frequent_min_invoices: number;
  high_value_min_revenue: number;
  rfm_recency_thresholds: number[];
  rfm_frequency_thresholds: number[];
  rfm_monetary_thresholds: number[];
}

export interface CustomerSegmentRow {
  customer_id: number;
  customer_name: string;
  phone?: string | null;
  customer_type?: string | null;
  first_invoice_date: string;
  latest_invoice_date: string;
  total_invoices: number;
  days_since_last_purchase: number;
  avg_days_between_purchases?: number | null;
  segment: string;
  segment_reason: string;
  rfm: {
    r: number;
    f: number;
    m: number | null;
    total: number | null;
    label: string;
  };
  net_revenue?: number;
  gross_total?: number;
  avg_invoice_value?: number;
}

export interface CustomerSegmentsResponse {
  rules: SegmentRules;
  distribution: Array<{
    segment: string;
    count: number;
    net_revenue?: number;
  }>;
  data: CustomerSegmentRow[];
  meta: PaginationMeta & { as_of: string };
  access: AnalyticsAccessFlags;
}

export interface CustomerPurchaseIntelligenceResponse {
  customer: {
    id: number;
    name: string;
    type?: string | null;
    phone?: string | null;
    whatsapp_number?: string | null;
    whatsapp_consent_status: string;
    email?: string | null;
    gst_number?: string | null;
    company?: string | null;
    branch?: string | null;
    billing_city?: string | null;
    billing_state?: string | null;
  };
  overview: {
    total_lifetime_invoices: number;
    first_purchase?: string | null;
    last_purchase?: string | null;
    days_since_last_purchase?: number | null;
    avg_purchase_interval_days?: number | null;
    purchase_frequency_monthly: number;
    segment: string;
    segment_reason: string;
    clv_formula: string;
    total_lifetime_sales?: number;
    total_lifetime_gross?: number;
    sales_returns_total?: number;
    total_payments?: number;
    actual_outstanding_balance?: number;
    average_invoice_value?: number;
    customer_lifetime_value?: number;
    highest_value_invoice?: { invoice_id: number; invoice_no: string; invoice_date: string; amount: number } | null;
    lowest_value_invoice?: { invoice_id: number; invoice_no: string; invoice_date: string; amount: number } | null;
  };
  purchase_timeline: Array<{
    invoice_id: number;
    invoice_no: string;
    invoice_date: string;
    due_date?: string | null;
    status: string;
    payment_bucket: string;
    item_count: number;
    detail_url: string;
    net_sales?: number;
    tax_amount?: number;
    invoice_total?: number;
    paid_amount?: number;
    due_amount?: number;
    items: Array<{
      product_id: number | null;
      product_name: string;
      sku?: string | null;
      brand?: string | null;
      category?: string | null;
      quantity: number;
      unit: string;
      unit_price?: number;
      total?: number;
    }>;
  }>;
  behaviour: {
    top_products: Array<{
      product_id: number;
      product_name: string;
      sku?: string | null;
      brand?: string | null;
      category?: string | null;
      purchase_count: number;
      total_qty: number;
      total_spent?: number;
    }>;
    top_categories: Array<{
      category: string;
      purchase_count: number;
      total_qty: number;
      total_spent?: number;
    }>;
    monthly_trends: Array<{
      month: string;
      invoice_count: number;
      net_sales?: number;
      gross_sales?: number;
    }>;
    seasonal_months: Array<{
      month_num: number;
      month_name: string;
      invoice_count: number;
      net_sales?: number;
    }>;
  };
  access: AnalyticsAccessFlags;
}

export interface InvoiceOverviewResponse {
  period: {
    from: string;
    to: string;
    prev_from: string;
    prev_to: string;
    days: number;
    amount_basis: string;
  };
  kpis: {
    total_finalized_invoices: MetricWithComparison;
    avg_daily_invoice_count: MetricWithComparison;
    new_customer_invoice_count: MetricWithComparison;
    returning_customer_invoice_count: MetricWithComparison;
    walk_in_invoice_count: MetricWithComparison;
    paid_invoices: MetricWithComparison;
    partially_paid_invoices: MetricWithComparison;
    unpaid_invoices: MetricWithComparison;
    overdue_invoices: MetricWithComparison;
    total_invoice_value?: MetricWithComparison;
    net_sales?: MetricWithComparison;
    total_tax?: MetricWithComparison;
    discounts?: MetricWithComparison;
    sales_returns_credit_notes?: MetricWithComparison;
    cash_collections?: MetricWithComparison;
    outstanding_receivables?: MetricWithComparison;
    average_invoice_value?: MetricWithComparison;
    highest_value_invoice?: { invoice_id: number; invoice_no: string; amount: number; date: string } | null;
    lowest_value_invoice?: { invoice_id: number; invoice_no: string; amount: number; date: string } | null;
    avg_daily_sales?: MetricWithComparison;
  };
  access: AnalyticsAccessFlags;
}

export interface InvoiceTrendsResponse {
  group_by: AnalyticsGroupBy;
  series: Array<{
    period: string;
    invoice_count: number;
    new_invoices: number;
    returning_invoices: number;
    walk_in_invoices: number;
    gross_value?: number;
    net_sales?: number;
    avg_invoice_value?: number;
    collections?: number;
  }>;
  value_distribution: Array<{
    range: string;
    count: number;
    total_value?: number;
  }>;
  salesperson_performance: Array<{
    salesperson_id: number | null;
    salesperson_name: string;
    invoice_count: number;
    returning_invoices: number;
    new_invoices: number;
    net_sales?: number;
    gross_total?: number;
    collected?: number;
    avg_invoice_value?: number;
  }>;
  branch_performance: Array<{
    branch_id: number | null;
    branch_name: string;
    invoice_count: number;
    returning_invoices: number;
    net_sales?: number;
    gross_total?: number;
    outstanding?: number;
  }>;
  category_contribution: Array<{
    category: string;
    invoice_count: number;
    total_qty: number;
    net_sales?: number;
  }>;
  access: AnalyticsAccessFlags;
}

export interface InvoicePaymentAnalysisResponse {
  status_breakdown: Array<{
    status: string;
    count: number;
    total_amount?: number;
    paid_amount?: number;
    due_amount?: number;
  }>;
  payment_methods: Array<{
    method: string;
    amount: number;
    count: number;
  }>;
  summary: {
    total_billed?: number;
    allocated_paid?: number;
    cash_collections?: number;
    outstanding_receivables?: number;
    collection_rate_pct?: number | null;
  };
  invoices: Array<{
    invoice_id: number;
    invoice_no: string;
    invoice_date: string;
    due_date?: string | null;
    customer_id?: number | null;
    customer_name: string;
    customer_cohort: string;
    branch_name: string;
    salesperson_name: string;
    status: string;
    payment_bucket: string;
    is_overdue: boolean;
    net_sales?: number;
    discount_amount?: number;
    tax_amount?: number;
    total_amount?: number;
    paid_amount?: number;
    due_amount?: number;
  }>;
  meta: PaginationMeta;
  access: AnalyticsAccessFlags;
}

export interface RepeatPurchaseProductResponse {
  products: Array<{
    product_id: number;
    product_name: string;
    sku?: string | null;
    brand?: string | null;
    category?: string | null;
    unit: string;
    invoice_count: number;
    unique_customers: number;
    repeat_customers: number;
    returning_customers_buying: number;
    repeat_purchase_rate_pct: number;
    total_qty: number;
    avg_qty_per_purchase: number;
    avg_days_between_purchases?: number | null;
    net_revenue?: number;
    returning_customer_revenue?: number;
  }>;
  categories: Array<{
    category: string;
    invoice_count: number;
    unique_customers: number;
    repeat_customers: number;
    returning_customers_buying: number;
    repeat_purchase_rate_pct: number;
    total_qty: number;
    net_revenue?: number;
  }>;
  customer_product_relations: Array<{
    customer_id: number;
    customer_name: string;
    product_id: number;
    product_name: string;
    category: string;
    purchase_count: number;
    total_qty: number;
    last_purchased: string;
    net_revenue?: number;
  }>;
  meta: PaginationMeta;
  access: AnalyticsAccessFlags;
}

export interface OpportunityCustomerItem {
  customer_id: number;
  customer_name: string;
  phone?: string | null;
  whatsapp_number?: string | null;
  whatsapp_consent_status: string;
  last_purchase: string;
  days_since_last_purchase: number;
  total_invoices: number;
  avg_purchase_interval?: number | null;
  assigned_salesperson_id?: number | null;
  assigned_salesperson: string;
  opportunity_type: 'due_for_followup' | 'at_risk' | 'high_value_inactive' | 'new_without_repeat';
  reason: string;
  historical_revenue?: number;
  outstanding_balance?: number;
}

export interface FollowUpOpportunitiesResponse {
  counts: {
    due_for_followup: number;
    at_risk: number;
    high_value_inactive: number;
    new_without_repeat: number;
  };
  due_for_followup: OpportunityCustomerItem[];
  at_risk: OpportunityCustomerItem[];
  high_value_inactive: OpportunityCustomerItem[];
  new_without_repeat: OpportunityCustomerItem[];
  access: AnalyticsAccessFlags;
}

export interface CrmFollowUpTaskItem {
  id: number;
  customer_id: number;
  title: string;
  task_type: string;
  priority: string;
  status: string;
  source_segment?: string | null;
  due_date?: string | null;
  notes?: string | null;
  customer?: { id: number; name: string; phone?: string | null };
  assignee?: { id: number; name: string } | null;
  creator?: { id: number; name: string } | null;
  created_at: string;
}

export interface AnalyticsFilterOptionsResponse {
  companies: Array<{ id: number; name: string }>;
  branches: Array<{ id: number; company_id: number; name: string }>;
  salespersons: Array<{ id: number; name: string }>;
  products: Array<{ id: number; name: string; sku?: string; brand?: string }>;
  brands: string[];
  categories: string[];
  customer_types: string[];
  access: AnalyticsAccessFlags;
}

export interface AnalyticsFilterPresetItem {
  id: number;
  scope: string;
  name: string;
  filters: Partial<AnalyticsFilterState>;
  is_default: boolean;
}
