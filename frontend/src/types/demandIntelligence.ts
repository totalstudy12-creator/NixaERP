// frontend/src/types/demandIntelligence.ts

export type ForecastPeriod = '7d' | '15d' | '30d' | '60d' | '90d';
export type DemandTrend = 'increasing' | 'declining' | 'stable' | 'volatile' | 'seasonal';
export type ForecastMethod = 'moving_average' | 'weighted_moving_average' | 'exponential_smoothing' | 'croston' | 'seasonal_decomposition' | 'insufficient_data';
export type DataQualityStatus = 'sufficient' | 'moderate' | 'insufficient_data';

export type UrgencyStatus =
  | 'critical_stockout'
  | 'reorder_now'
  | 'reorder_soon'
  | 'sufficient_inventory'
  | 'overstock_risk'
  | 'insufficient_data';

export type ApprovalStatus = 'pending_review' | 'approved' | 'dismissed' | 'converted_to_po';

export type EngagementTrend =
  | 'active_repeat'
  | 'reorder_window_open'
  | 'declining_frequency'
  | 'at_risk_churn'
  | 'churned'
  | 'new_customer';

export interface ProductSummary {
  id: number;
  name: string;
  sku: string;
  barcode?: string;
  brand?: string;
  unit?: string;
  stock_quantity: number;
  purchase_price: number;
  sale_price: number;
}

export interface DemandForecastItem {
  id: number;
  company_id?: number;
  branch_id?: number;
  product_id: number;
  forecast_period: ForecastPeriod;
  forecast_quantity: number;
  daily_avg_demand: number;
  demand_trend: DemandTrend;
  confidence_score: number | null;
  confidence_lower: number | null;
  confidence_upper: number | null;
  forecast_method: ForecastMethod;
  historical_sales_qty: number;
  historical_days_evaluated: number;
  stockout_days_count: number;
  data_quality_status: DataQualityStatus;
  forecast_date: string;
  generated_at?: string;
  product?: ProductSummary;
}

export interface LikelyProduct {
  product_id: number;
  name: string;
  sku: string;
  times_bought: number;
  total_qty: number;
  avg_qty: number;
  avg_unit_price: number;
}

export interface CustomerPredictionItem {
  id: number;
  company_id?: number;
  branch_id?: number;
  customer_id: number;
  last_purchase_date?: string;
  days_since_last_purchase: number;
  avg_purchase_interval_days: number;
  predicted_next_purchase_date?: string;
  repeat_probability: number;
  predicted_order_value: number;
  avg_order_value: number;
  total_orders_count: number;
  engagement_trend: EngagementTrend;
  likely_products?: LikelyProduct[];
  recommended_action?: string;
  data_quality_status: DataQualityStatus;
  calculated_at?: string;
  customer?: {
    id: number;
    name: string;
    phone?: string;
    email?: string;
    billing_city?: string;
    billing_state?: string;
  };
}

export interface ReorderRecommendationItem {
  id: number;
  company_id?: number;
  branch_id?: number;
  warehouse_id?: number;
  product_id: number;
  supplier_id?: number;
  current_stock: number;
  reserved_stock: number;
  available_stock: number;
  pending_po_qty: number;
  avg_daily_demand: number;
  lead_time_days: number;
  safety_stock: number;
  reorder_point: number;
  suggested_reorder_qty: number;
  estimated_cost: number;
  expected_stockout_date?: string;
  suggested_reorder_date?: string;
  urgency_status: UrgencyStatus;
  approval_status: ApprovalStatus;
  approved_by?: number;
  approved_at?: string;
  purchase_invoice_id?: number;
  admin_notes?: string;
  product?: ProductSummary;
  supplier?: {
    id: number;
    name: string;
    phone?: string;
    email?: string;
  };
}

export interface SeasonalCalendarEvent {
  id: number;
  name: string;
  season_type: string;
  start_date: string;
  end_date: string;
  lead_up_days: number;
  lead_up_start: string;
  is_active_now: boolean;
  days_until: number;
  description?: string;
}

export interface WeddingSeasonTarget {
  is_active_now: boolean;
  event_name: string;
  start_date: string;
  end_date: string;
  days_remaining: number;
  target_multiplier: number;
  target_products_count: number;
  top_wedding_products: SeasonalProductItem[];
  procurement_recommendation: string;
}

export interface SeasonalProductItem {
  product_id: number;
  name: string;
  sku: string;
  brand?: string;
  lift_index: number;
  peak_month: string;
  peak_season: string;
  current_stock?: number;
  purchase_price?: number;
  wedding_multiplier?: number;
  suggested_buffer_qty?: number;
  total_annual: number;
  monthly_curve: number[];
}

export interface SlowMovingItem {
  product_id: number;
  name: string;
  sku: string;
  brand?: string;
  current_stock: number;
  purchase_price: number;
  capital_locked: number;
  last_sale_date?: string;
  days_without_sales: number;
  sales_velocity: number;
  estimated_days_of_stock: number;
  severity: 'dead_stock' | 'slow_moving' | 'healthy';
  recommended_action: string;
}

export interface AccuracySnapshotItem {
  product_id: number;
  product_name: string;
  sku: string;
  method: string;
  predicted_qty: number;
  actual_qty: number;
  absolute_error: number;
  bias: number;
  pct_error: number;
}

export interface AccuracyMetrics {
  evaluated_products_count: number;
  mae: number;
  wape: number;
  accuracy_percentage: number | null;
  overall_bias: number;
  bias_direction: string;
  evaluation_window: string;
}

export interface DemandIntelligenceOverviewKPIs {
  active_products_count: number;
  forecasted_products: number;
  critical_stockout_count: number;
  reorder_needed_count: number;
  reorder_soon_count: number;
  overstock_count: number;
  reorder_window_clients: number;
  at_risk_clients: number;
  active_festivals_count: number;
  dead_capital_locked: number;
  total_capital_in_stock: number;
  forecast_accuracy_pct: number | null;
  forecast_wape: number | null;
}
