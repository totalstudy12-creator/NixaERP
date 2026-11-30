// frontend/src/pages/DemandIntelligencePage.tsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import {
  FiTrendingUp,
  FiTrendingDown,
  FiAlertTriangle,
  FiPackage,
  FiUsers,
  FiCalendar,
  FiRefreshCw,
  FiCheckCircle,
  FiInfo,
  FiCpu,
  FiClock,
  FiDollarSign,
  FiActivity,
  FiShield,
  FiArrowRight,
  FiCheck,
  FiX,
  FiSearch,
  FiFilter,
  FiHeart,
} from 'react-icons/fi';
import apiClient from '../api';
import { useNotification } from '../components/NotificationContext';
import {
  DemandForecastItem,
  CustomerPredictionItem,
  ReorderRecommendationItem,
  SeasonalCalendarEvent,
  SeasonalProductItem,
  WeddingSeasonTarget,
  SlowMovingItem,
  AccuracyMetrics,
  AccuracySnapshotItem,
  DemandIntelligenceOverviewKPIs,
  ForecastPeriod,
} from '../types/demandIntelligence';

const formatCurrency = (val: number): string => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(val || 0);
};

export const DemandIntelligencePage: React.FC = () => {
  const { showSuccess, showError } = useNotification();
  const location = useLocation();

  // Active Tab
  const [activeTab, setActiveTab] = useState<
    'overview' | 'forecasts' | 'customers' | 'reorder' | 'seasonal' | 'slow_moving' | 'accuracy'
  >(() => {
    if (location.pathname.includes('sales-prediction')) return 'forecasts';
    if (location.pathname.includes('reorder-suggestions')) return 'reorder';
    if (location.pathname.includes('customer-insights')) return 'customers';
    const params = new URLSearchParams(location.search);
    const tabParam = params.get('tab');
    if (
      tabParam &&
      ['overview', 'forecasts', 'customers', 'reorder', 'seasonal', 'slow_moving', 'accuracy'].includes(tabParam)
    ) {
      return tabParam as any;
    }
    return 'overview';
  });

  // Keep activeTab in sync with route transitions
  useEffect(() => {
    if (location.pathname.includes('sales-prediction')) setActiveTab('forecasts');
    else if (location.pathname.includes('reorder-suggestions')) setActiveTab('reorder');
    else if (location.pathname.includes('customer-insights')) setActiveTab('customers');
    else {
      const params = new URLSearchParams(location.search);
      const tabParam = params.get('tab');
      if (
        tabParam &&
        ['overview', 'forecasts', 'customers', 'reorder', 'seasonal', 'slow_moving', 'accuracy'].includes(tabParam)
      ) {
        setActiveTab(tabParam as any);
      }
    }
  }, [location.pathname, location.search]);

  // Loading States
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [loadingForecasts, setLoadingForecasts] = useState(false);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [loadingReorder, setLoadingReorder] = useState(false);
  const [loadingSeasonal, setLoadingSeasonal] = useState(false);
  const [loadingSlowMoving, setLoadingSlowMoving] = useState(false);
  const [loadingAccuracy, setLoadingAccuracy] = useState(false);
  const [generating, setGenerating] = useState(false);

  // Data States
  const [kpis, setKpis] = useState<DemandIntelligenceOverviewKPIs | null>(null);
  const [topReorders, setTopReorders] = useState<ReorderRecommendationItem[]>([]);
  const [upcomingFestivals, setUpcomingFestivals] = useState<SeasonalCalendarEvent[]>([]);

  // Forecast Tab States
  const [forecasts, setForecasts] = useState<DemandForecastItem[]>([]);
  const [selectedHorizon, setSelectedHorizon] = useState<ForecastPeriod>('30d');
  const [forecastSearch, setForecastSearch] = useState('');
  const [forecastTrendFilter, setForecastTrendFilter] = useState('');

  // Customer Tab States
  const [customerPredictions, setCustomerPredictions] = useState<CustomerPredictionItem[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerTrendFilter, setCustomerTrendFilter] = useState('');

  // Reorder Tab States
  const [reorders, setReorders] = useState<ReorderRecommendationItem[]>([]);
  const [reorderUrgencyFilter, setReorderUrgencyFilter] = useState('');
  const [reorderSearch, setReorderSearch] = useState('');

  // Seasonal Tab States
  const [calendarEvents, setCalendarEvents] = useState<SeasonalCalendarEvent[]>([]);
  const [seasonalProducts, setSeasonalProducts] = useState<SeasonalProductItem[]>([]);
  const [weddingSeasonTarget, setWeddingSeasonTarget] = useState<WeddingSeasonTarget | null>(null);
  const [seasonalSearch, setSeasonalSearch] = useState('');
  const [selectedSeason, setSelectedSeason] = useState('all');

  // Slow Moving Tab States
  const [slowMovingSummary, setSlowMovingSummary] = useState<any>(null);
  const [deadStock, setDeadStock] = useState<SlowMovingItem[]>([]);
  const [slowMoving, setSlowMoving] = useState<SlowMovingItem[]>([]);
  const [slowMovingSearch, setSlowMovingSearch] = useState('');
  const [slowMovingSeverity, setSlowMovingSeverity] = useState('all');

  // Accuracy Tab States
  const [accuracyMetrics, setAccuracyMetrics] = useState<AccuracyMetrics | null>(null);
  const [accuracySnapshots, setAccuracySnapshots] = useState<AccuracySnapshotItem[]>([]);
  const [accuracySearch, setAccuracySearch] = useState('');

  // AI Explanation Modal
  const [explainingProduct, setExplainingProduct] = useState<{
    id: number;
    name: string;
    sku: string;
  } | null>(null);
  const [explanationData, setExplanationData] = useState<{
    explanation: string;
    source: string;
    urgency?: string;
  } | null>(null);
  const [loadingExplanation, setLoadingExplanation] = useState(false);

  // Conversion / Approval Action states
  const [approvingId, setApprovingId] = useState<number | null>(null);
  const [convertingId, setConvertingId] = useState<number | null>(null);

  /* ---------------- Data Loaders ---------------- */

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res: any = await apiClient.getDemandIntelligenceOverview();
      if (res?.data?.kpis) {
        setKpis(res.data.kpis);
        setTopReorders(res.data.top_reorders || []);
        setUpcomingFestivals(res.data.upcoming_festivals || []);
      }
    } catch (err: any) {
      showError('Failed to load demand intelligence overview');
    } finally {
      setLoadingOverview(false);
    }
  }, [showError]);

  const loadForecasts = useCallback(async () => {
    setLoadingForecasts(true);
    try {
      const res: any = await apiClient.getDemandForecasts({
        horizon: selectedHorizon,
        trend: forecastTrendFilter || undefined,
        search: forecastSearch || undefined,
        per_page: 50,
      });
      const list = res?.data?.data || res?.data || [];
      setForecasts(Array.isArray(list) ? list : []);
    } catch (err: any) {
      showError('Failed to load product forecasts');
    } finally {
      setLoadingForecasts(false);
    }
  }, [selectedHorizon, forecastTrendFilter, forecastSearch, showError]);

  const loadCustomerPredictions = useCallback(async () => {
    setLoadingCustomers(true);
    try {
      const res: any = await apiClient.getCustomerPredictions({
        trend: customerTrendFilter || undefined,
        search: customerSearch || undefined,
        per_page: 50,
      });
      const list = res?.data?.data || res?.data || [];
      setCustomerPredictions(Array.isArray(list) ? list : []);
    } catch (err: any) {
      showError('Failed to load customer predictions');
    } finally {
      setLoadingCustomers(false);
    }
  }, [customerTrendFilter, customerSearch, showError]);

  const loadReorders = useCallback(async () => {
    setLoadingReorder(true);
    try {
      const res: any = await apiClient.getReorderRecommendations({
        urgency: reorderUrgencyFilter || undefined,
        search: reorderSearch || undefined,
        per_page: 50,
      });
      const list = res?.data?.data || res?.data || [];
      setReorders(Array.isArray(list) ? list : []);
    } catch (err: any) {
      showError('Failed to load reorder recommendations');
    } finally {
      setLoadingReorder(false);
    }
  }, [reorderUrgencyFilter, reorderSearch, showError]);

  const loadSeasonal = useCallback(async () => {
    setLoadingSeasonal(true);
    try {
      const res: any = await apiClient.getSeasonalForecasts({
        season: selectedSeason !== 'all' ? selectedSeason : undefined,
        search: seasonalSearch || undefined,
      });
      if (res?.data) {
        setCalendarEvents(res.data.calendar_events || []);
        setSeasonalProducts(res.data.seasonal_products || []);
        setWeddingSeasonTarget(res.data.wedding_season_target || null);
      }
    } catch (err: any) {
      showError('Failed to load seasonal forecasts');
    } finally {
      setLoadingSeasonal(false);
    }
  }, [selectedSeason, seasonalSearch, showError]);

  const loadSlowMoving = useCallback(async () => {
    setLoadingSlowMoving(true);
    try {
      const res: any = await apiClient.getSlowMovingInventory({
        search: slowMovingSearch || undefined,
        severity: slowMovingSeverity !== 'all' ? slowMovingSeverity : undefined,
      });
      if (res?.data) {
        setSlowMovingSummary(res.data.summary || null);
        setDeadStock(res.data.dead_stock || []);
        setSlowMoving(res.data.slow_moving || []);
      }
    } catch (err: any) {
      showError('Failed to load slow-moving inventory');
    } finally {
      setLoadingSlowMoving(false);
    }
  }, [slowMovingSearch, slowMovingSeverity, showError]);

  const loadAccuracy = useCallback(async () => {
    setLoadingAccuracy(true);
    try {
      const res: any = await apiClient.getForecastAccuracy();
      if (res?.data) {
        setAccuracyMetrics(res.data.metrics || null);
        setAccuracySnapshots(res.data.product_results || []);
      }
    } catch (err: any) {
      showError('Failed to load forecast accuracy metrics');
    } finally {
      setLoadingAccuracy(false);
    }
  }, [showError]);

  // Initial Load
  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Tab switch loading
  useEffect(() => {
    if (activeTab === 'forecasts') loadForecasts();
    if (activeTab === 'customers') loadCustomerPredictions();
    if (activeTab === 'reorder') loadReorders();
    if (activeTab === 'seasonal') loadSeasonal();
    if (activeTab === 'slow_moving') loadSlowMoving();
    if (activeTab === 'accuracy') loadAccuracy();
  }, [
    activeTab,
    loadForecasts,
    loadCustomerPredictions,
    loadReorders,
    loadSeasonal,
    loadSlowMoving,
    loadAccuracy,
  ]);

  // Trigger Fresh Run
  const handleGenerateAll = async () => {
    setGenerating(true);
    try {
      const res: any = await apiClient.generateDemandIntelligence({ horizon: selectedHorizon });
      showSuccess(res?.message || 'Intelligence updated successfully');
      loadOverview();
      if (activeTab === 'forecasts') loadForecasts();
      if (activeTab === 'customers') loadCustomerPredictions();
      if (activeTab === 'reorder') loadReorders();
      if (activeTab === 'seasonal') loadSeasonal();
      if (activeTab === 'slow_moving') loadSlowMoving();
      if (activeTab === 'accuracy') loadAccuracy();
    } catch (err: any) {
      showError('Failed to calculate intelligence');
    } finally {
      setGenerating(false);
    }
  };

  // Reorder Actions
  const handleApproveReorder = async (id: number) => {
    setApprovingId(id);
    try {
      await apiClient.approveReorderRecommendation(id);
      showSuccess('Reorder recommendation approved successfully');
      loadReorders();
      loadOverview();
    } catch (err: any) {
      showError('Failed to approve recommendation');
    } finally {
      setApprovingId(null);
    }
  };

  const handleConvertToPO = async (id: number) => {
    setConvertingId(id);
    try {
      const res: any = await apiClient.createPurchaseOrderFromReorder(id);
      showSuccess(
        `Draft Purchase Order ${res?.data?.purchase_number || ''} created successfully!`
      );
      loadReorders();
      loadOverview();
    } catch (err: any) {
      showError('Failed to convert recommendation to PO draft');
    } finally {
      setConvertingId(null);
    }
  };

  // AI Explanation
  const handleOpenExplanation = async (product: { id: number; name: string; sku: string }) => {
    setExplainingProduct(product);
    setLoadingExplanation(true);
    setExplanationData(null);
    try {
      const res: any = await apiClient.explainDemandPosition(product.id);
      if (res?.data) {
        setExplanationData(res.data);
      }
    } catch (err: any) {
      showError('Failed to retrieve AI explanation');
    } finally {
      setLoadingExplanation(false);
    }
  };

  // Filtered accuracy snapshots memo
  const filteredAccuracySnapshots = useMemo(() => {
    if (!accuracySearch.trim()) return accuracySnapshots;
    const q = accuracySearch.toLowerCase();
    return accuracySnapshots.filter(
      (s) =>
        s.product_name.toLowerCase().includes(q) ||
        s.method.toLowerCase().includes(q)
    );
  }, [accuracySnapshots, accuracySearch]);

  /* ---------------- Urgency & Trend Badges ---------------- */

  const renderTrendBadge = (trend: string) => {
    switch (trend) {
      case 'increasing':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
            <FiTrendingUp className="text-emerald-500" /> Increasing
          </span>
        );
      case 'declining':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700 border border-rose-200">
            <FiTrendingDown className="text-rose-500" /> Declining
          </span>
        );
      case 'volatile':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 border border-amber-200">
            <FiActivity className="text-amber-500" /> Volatile
          </span>
        );
      case 'seasonal':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-purple-50 px-2 py-0.5 text-xs font-semibold text-purple-700 border border-purple-200">
            <FiCalendar className="text-purple-500" /> Seasonal
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
            Stable
          </span>
        );
    }
  };

  const renderUrgencyBadge = (urgency: string) => {
    switch (urgency) {
      case 'critical_stockout':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800 border border-rose-300">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-600 animate-pulse" /> Critical Stockout
          </span>
        );
      case 'reorder_now':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 border border-amber-300">
            Reorder Now
          </span>
        );
      case 'reorder_soon':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 border border-blue-200">
            Reorder Soon
          </span>
        );
      case 'overstock_risk':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-medium text-purple-700 border border-purple-200">
            Overstock Risk
          </span>
        );
      case 'insufficient_data':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500">
            Insufficient Data
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 border border-emerald-200">
            Sufficient Stock
          </span>
        );
    }
  };

  const renderEngagementBadge = (trend: string) => {
    switch (trend) {
      case 'reorder_window_open':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 border border-emerald-300">
            Reorder Window Open
          </span>
        );
      case 'active_repeat':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 border border-indigo-200">
            Active Repeat Buyer
          </span>
        );
      case 'declining_frequency':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 border border-amber-200">
            Cadence Slowing
          </span>
        );
      case 'at_risk_churn':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-700 border border-rose-200">
            At Risk of Churn
          </span>
        );
      case 'churned':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500">
            Inactive Account
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
            New Client
          </span>
        );
    }
  };

  return (
    <div className="min-h-screen space-y-6 bg-slate-50/60 p-4 sm:p-6 lg:p-8">
      {/* ── Top Header ── */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-800 text-white shadow-md shadow-indigo-500/20">
              <FiCpu size={22} />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                AI Demand Intelligence & Sales Forecasting
              </h1>
              <p className="text-xs font-medium text-slate-500">
                Statistical Product Demand, Customer Buying Windows & Replenishment Intelligence
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleGenerateAll}
            disabled={generating}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
          >
            <FiRefreshCw className={generating ? 'animate-spin' : ''} size={14} />
            {generating ? 'Calculating Intelligence…' : 'Recalculate Predictions'}
          </button>
        </div>
      </div>

      {/* ── Navigation Tabs ── */}
      <div className="flex overflow-x-auto border-b border-slate-200/80 bg-white px-2 py-1.5 rounded-xl shadow-xs">
        {[
          { key: 'overview', label: 'Demand Overview', icon: FiActivity },
          { key: 'forecasts', label: 'Product Forecasts', icon: FiTrendingUp },
          { key: 'customers', label: 'Customer Buying Windows', icon: FiUsers },
          { key: 'reorder', label: 'Smart Reorders', icon: FiPackage },
          { key: 'seasonal', label: 'Seasonal & Festival Calendar', icon: FiCalendar },
          { key: 'slow_moving', label: 'Slow & Dead Stock', icon: FiClock },
          { key: 'accuracy', label: 'Forecast Accuracy & Backtest', icon: FiShield },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key as any)}
              className={`inline-flex shrink-0 items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-all ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon size={14} className={isActive ? 'text-indigo-600' : 'text-slate-400'} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ──────────────── TAB 1: OVERVIEW ──────────────── */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Executive KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wider">Forecasted Products</span>
                <span className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
                  <FiTrendingUp size={16} />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                {kpis?.forecasted_products ?? 0}
                <span className="text-xs font-normal text-slate-400"> / {kpis?.active_products_count ?? 0} active</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Active forward 30-day statistical demand models</p>
            </div>

            <div className="rounded-2xl border border-rose-200/80 bg-rose-50/30 p-5 shadow-xs">
              <div className="flex items-center justify-between text-rose-700">
                <span className="text-xs font-semibold uppercase tracking-wider">Critical Stockouts</span>
                <span className="rounded-lg bg-rose-100 p-2 text-rose-600">
                  <FiAlertTriangle size={16} />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold tracking-tight text-rose-900">
                {kpis?.critical_stockout_count ?? 0}
              </div>
              <p className="mt-1 text-[11px] text-rose-600">
                {kpis?.reorder_needed_count ?? 0} items at or below Reorder Point
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/30 p-5 shadow-xs">
              <div className="flex items-center justify-between text-emerald-700">
                <span className="text-xs font-semibold uppercase tracking-wider">Reorder Opportunities</span>
                <span className="rounded-lg bg-emerald-100 p-2 text-emerald-600">
                  <FiUsers size={16} />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold tracking-tight text-emerald-900">
                {kpis?.reorder_window_clients ?? 0}
              </div>
              <p className="mt-1 text-[11px] text-emerald-600">Clients currently in estimated reorder window</p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wider">Dead Stock Capital</span>
                <span className="rounded-lg bg-amber-50 p-2 text-amber-600">
                  <FiDollarSign size={16} />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                {formatCurrency(kpis?.dead_capital_locked ?? 0)}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Capital locked in items with zero sales &gt; 90 days</p>
            </div>
          </div>

          {/* Dual Column: Top Reorders & Festivals */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Top Critical Reorder Items */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-7">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Critical Replenishment Urgencies</h2>
                  <p className="text-xs text-slate-500">Items requiring immediate purchase order generation</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('reorder')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  View All Reorders <FiArrowRight size={12} />
                </button>
              </div>

              <div className="mt-4 divide-y divide-slate-100">
                {topReorders.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    <FiCheckCircle className="mx-auto text-emerald-500" size={28} />
                    <p className="mt-2 font-semibold text-slate-700">No critical stockout risks detected</p>
                    <p className="text-slate-400">Inventory levels are currently above reorder thresholds.</p>
                  </div>
                ) : (
                  topReorders.map((r) => (
                    <div key={r.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-800 text-xs">{r.product?.name}</span>
                          <span className="text-[10px] text-slate-400 font-mono">({r.product?.sku})</span>
                          {renderUrgencyBadge(r.urgency_status)}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          Stock: <b className="text-slate-700">{r.current_stock}</b> | ROP: <b>{r.reorder_point}</b> | Daily Demand: <b>{r.avg_daily_demand}</b>/d
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          Qty: {r.suggested_reorder_qty} ({formatCurrency(r.estimated_cost)})
                        </span>
                        <button
                          type="button"
                          onClick={() => handleConvertToPO(r.id)}
                          disabled={convertingId === r.id}
                          className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
                        >
                          {convertingId === r.id ? 'Creating...' : 'Draft PO'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Upcoming Indian Festival Surge Calendar */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Festive & Seasonal Demand Calendar</h2>
                  <p className="text-xs text-slate-500">Historical seasonal demand periods</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('seasonal')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Full Calendar <FiArrowRight size={12} />
                </button>
              </div>

              <div className="mt-4 space-y-3">
                {upcomingFestivals.map((ev) => (
                  <div
                    key={ev.id}
                    className={`rounded-xl border p-3.5 transition-all ${
                      ev.is_active_now
                        ? 'border-purple-200 bg-purple-50/40'
                        : 'border-slate-100 bg-slate-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-slate-800">{ev.name}</span>
                      {ev.is_active_now ? (
                        <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-700 animate-pulse">
                          Surge Window Active
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-medium">
                          In {ev.days_until} days
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      Window: {ev.start_date} to {ev.end_date} (Lead-up: {ev.lead_up_days}d)
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600 line-clamp-1">{ev.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ──────────────── TAB 2: PRODUCT DEMAND FORECASTS ──────────────── */}
      {activeTab === 'forecasts' && (
        <div className="space-y-4">
          {/* Controls Bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-600">Horizon:</span>
              {(['7d', '15d', '30d', '60d', '90d'] as ForecastPeriod[]).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setSelectedHorizon(h)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    selectedHorizon === h
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {h.toUpperCase()}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <FiSearch className="absolute left-3 top-2.5 text-slate-400" size={14} />
                <input
                  type="text"
                  placeholder="Search product or SKU..."
                  value={forecastSearch}
                  onChange={(e) => setForecastSearch(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <select
                value={forecastTrendFilter}
                onChange={(e) => setForecastTrendFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white py-1.5 px-3 text-xs focus:border-indigo-500 focus:outline-none"
              >
                <option value="">All Trends</option>
                <option value="increasing">Increasing</option>
                <option value="declining">Declining</option>
                <option value="stable">Stable</option>
                <option value="volatile">Volatile</option>
              </select>
            </div>
          </div>

          {/* Forecasts Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/75 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Product / SKU</th>
                    <th className="px-4 py-3">Current Stock</th>
                    <th className="px-4 py-3">Historical ({selectedHorizon})</th>
                    <th className="px-4 py-3">Projected Demand</th>
                    <th className="px-4 py-3">Daily Velocity</th>
                    <th className="px-4 py-3">Demand Trend</th>
                    <th className="px-4 py-3">Confidence & Interval</th>
                    <th className="px-4 py-3">Model</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {loadingForecasts ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-xs text-slate-400">
                        <FiRefreshCw className="mx-auto animate-spin text-indigo-500" size={24} />
                        <p className="mt-2">Computing statistical projections…</p>
                      </td>
                    </tr>
                  ) : forecasts.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-xs text-slate-400">
                        <FiInfo className="mx-auto text-slate-400" size={24} />
                        <p className="mt-2 font-semibold text-slate-600">No product forecasts found</p>
                        <p className="mt-0.5 text-slate-400">
                          Click "Recalculate Predictions" above to build initial statistical models.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    forecasts.map((f) => (
                      <tr key={f.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{f.product?.name}</div>
                          <div className="text-[10px] text-slate-400 font-mono">SKU: {f.product?.sku}</div>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-800">{f.product?.stock_quantity ?? 0}</td>
                        <td className="px-4 py-3 font-mono text-slate-600">{f.historical_sales_qty} units</td>
                        <td className="px-4 py-3">
                          <span className="font-bold text-slate-900 text-sm">
                            {f.forecast_quantity} {f.product?.unit || 'PCS'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600">{f.daily_avg_demand}/d</td>
                        <td className="px-4 py-3">{renderTrendBadge(f.demand_trend)}</td>
                        <td className="px-4 py-3">
                          {f.confidence_score !== null ? (
                            <div>
                              <span className="font-semibold text-slate-800">{f.confidence_score}%</span>
                              <div className="text-[10px] text-slate-400 font-mono">
                                [{f.confidence_lower} – {f.confidence_upper}]
                              </div>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400 italic">Insufficient Data</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 capitalize">
                            {f.forecast_method.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenExplanation({
                                id: f.product_id,
                                name: f.product?.name || 'Product',
                                sku: f.product?.sku || '',
                              })
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 transition"
                          >
                            Explain
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ──────────────── TAB 3: CUSTOMER BUYING WINDOWS ──────────────── */}
      {activeTab === 'customers' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600">Engagement:</span>
              <select
                value={customerTrendFilter}
                onChange={(e) => setCustomerTrendFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white py-1.5 px-3 text-xs focus:border-indigo-500 focus:outline-none"
              >
                <option value="">All Customer Patterns</option>
                <option value="reorder_window_open">Reorder Window Open</option>
                <option value="active_repeat">Active Repeat Buyers</option>
                <option value="declining_frequency">Declining Cadence</option>
                <option value="at_risk_churn">At Risk of Churn</option>
              </select>
            </div>

            <div className="relative">
              <FiSearch className="absolute left-3 top-2.5 text-slate-400" size={14} />
              <input
                type="text"
                placeholder="Search customer name or phone..."
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/75 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Customer Profile</th>
                    <th className="px-4 py-3">Lifetime Orders</th>
                    <th className="px-4 py-3">Last Purchase</th>
                    <th className="px-4 py-3">Purchase Cadence</th>
                    <th className="px-4 py-3">Predicted Next Date</th>
                    <th className="px-4 py-3">Repeat Likelihood</th>
                    <th className="px-4 py-3">Lifecycle Trend</th>
                    <th className="px-4 py-3">Likely Products</th>
                    <th className="px-4 py-3">Actionable CRM Strategy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {loadingCustomers ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-xs text-slate-400">
                        <FiRefreshCw className="mx-auto animate-spin text-indigo-500" size={24} />
                        <p className="mt-2">Evaluating purchase cycles and repeat behavior…</p>
                      </td>
                    </tr>
                  ) : customerPredictions.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-xs text-slate-400">
                        <FiUsers className="mx-auto text-slate-400" size={24} />
                        <p className="mt-2 font-semibold text-slate-600">No customer predictions available</p>
                        <p className="mt-0.5 text-slate-400">
                          Invoices with customer transactions will automatically generate reorder windows.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    customerPredictions.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{c.customer?.name}</div>
                          <div className="text-[10px] text-slate-400">
                            {c.customer?.phone || c.customer?.billing_city || 'Registered Client'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-800">{c.total_orders_count} orders</div>
                          <div className="text-[10px] text-slate-400">AOV: {formatCurrency(c.avg_order_value)}</div>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-700">
                          {c.last_purchase_date || 'N/A'}
                          <div className="text-[10px] text-slate-400">{c.days_since_last_purchase}d ago</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700">
                          Every ~{c.avg_purchase_interval_days}d
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-bold text-indigo-700">
                            {c.predicted_next_purchase_date || 'Estimated Soon'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <div className="h-1.5 w-12 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full ${
                                  c.repeat_probability >= 70
                                    ? 'bg-emerald-500'
                                    : c.repeat_probability >= 40
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                                }`}
                                style={{ width: `${c.repeat_probability}%` }}
                              />
                            </div>
                            <span className="font-semibold text-slate-800">{c.repeat_probability}%</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">{renderEngagementBadge(c.engagement_trend)}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1 max-w-[200px]">
                            {c.likely_products && c.likely_products.length > 0 ? (
                              c.likely_products.slice(0, 2).map((p, idx) => (
                                <span
                                  key={idx}
                                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 truncate max-w-[120px]"
                                  title={`${p.name} (avg qty: ${p.avg_qty})`}
                                >
                                  {p.name}
                                </span>
                              ))
                            ) : (
                              <span className="text-[10px] text-slate-400">General Catalog</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 max-w-xs text-[11px]">
                          {c.recommended_action}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ──────────────── TAB 4: SMART REORDER RECOMMENDATIONS ──────────────── */}
      {activeTab === 'reorder' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600">Urgency:</span>
              <select
                value={reorderUrgencyFilter}
                onChange={(e) => setReorderUrgencyFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white py-1.5 px-3 text-xs focus:border-indigo-500 focus:outline-none"
              >
                <option value="">All Recommendations</option>
                <option value="critical_stockout">Critical Stockouts</option>
                <option value="reorder_now">Reorder Now</option>
                <option value="reorder_soon">Reorder Soon</option>
                <option value="overstock_risk">Overstock Risk</option>
              </select>
            </div>

            <div className="relative">
              <FiSearch className="absolute left-3 top-2.5 text-slate-400" size={14} />
              <input
                type="text"
                placeholder="Search product name or SKU..."
                value={reorderSearch}
                onChange={(e) => setReorderSearch(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/75 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Product / SKU</th>
                    <th className="px-4 py-3">Current Stock</th>
                    <th className="px-4 py-3">Daily Velocity</th>
                    <th className="px-4 py-3">Safety Stock & ROP</th>
                    <th className="px-4 py-3">Urgency Status</th>
                    <th className="px-4 py-3">Stockout Date</th>
                    <th className="px-4 py-3">Suggested Reorder</th>
                    <th className="px-4 py-3">Estimated Cost</th>
                    <th className="px-4 py-3">Preferred Supplier</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {loadingReorder ? (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-xs text-slate-400">
                        <FiRefreshCw className="mx-auto animate-spin text-indigo-500" size={24} />
                        <p className="mt-2">Computing replenishment parameters…</p>
                      </td>
                    </tr>
                  ) : reorders.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-xs text-slate-400">
                        <FiPackage className="mx-auto text-slate-400" size={24} />
                        <p className="mt-2 font-semibold text-slate-600">No reorder recommendations found</p>
                      </td>
                    </tr>
                  ) : (
                    reorders.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{r.product?.name}</div>
                          <div className="text-[10px] text-slate-400 font-mono">SKU: {r.product?.sku}</div>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-800">
                          {r.current_stock}
                          {r.pending_po_qty > 0 && (
                            <div className="text-[10px] text-blue-600">+{r.pending_po_qty} on PO</div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600">{r.avg_daily_demand}/d</td>
                        <td className="px-4 py-3 text-[11px] text-slate-600">
                          Safety: {r.safety_stock} | <b>ROP: {r.reorder_point}</b>
                        </td>
                        <td className="px-4 py-3">{renderUrgencyBadge(r.urgency_status)}</td>
                        <td className="px-4 py-3 font-medium text-slate-700">
                          {r.expected_stockout_date ? (
                            <span className="text-rose-600 font-bold">{r.expected_stockout_date}</span>
                          ) : (
                            <span className="text-slate-400">Covered</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-900 text-sm">
                          {r.suggested_reorder_qty} {r.product?.unit || 'PCS'}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-800">
                          {formatCurrency(r.estimated_cost)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {r.supplier?.name || 'Primary Supplier'}
                          <div className="text-[10px] text-slate-400 font-mono">Lead: {r.lead_time_days}d</div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {r.approval_status === 'converted_to_po' ? (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                <FiCheck size={12} /> PO Created
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleConvertToPO(r.id)}
                                  disabled={convertingId === r.id || r.suggested_reorder_qty <= 0}
                                  className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 transition disabled:opacity-40"
                                >
                                  {convertingId === r.id ? 'Creating…' : 'Create Draft PO'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenExplanation({
                                      id: r.product_id,
                                      name: r.product?.name || 'Product',
                                      sku: r.product?.sku || '',
                                    })
                                  }
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-50 transition"
                                >
                                  Explain
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ──────────────── TAB 5: SEASONAL & FESTIVAL CALENDAR ──────────────── */}
      {activeTab === 'seasonal' && (
        <div className="space-y-6">
          {/* Wedding Season (Lagan) Special Target Banner */}
          <div className="relative overflow-hidden rounded-2xl border border-rose-300 bg-gradient-to-br from-rose-50 via-amber-50/60 to-purple-50/50 p-6 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2 max-w-2xl">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white shadow-xs">
                    <span className="h-2 w-2 rounded-full bg-white animate-ping" />
                    Special Target: Wedding Season (Lagan) Active
                  </span>
                  <span className="rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                    {weddingSeasonTarget?.days_remaining ?? 93} Days Remaining
                  </span>
                </div>
                <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                  High-Demand Wedding & Banquet Season Replenishment Window
                </h2>
                <p className="text-xs leading-relaxed text-slate-700">
                  {weddingSeasonTarget?.procurement_recommendation ||
                    'Winter Lagan season requires 1.5x - 2.0x buffer quantity across banquet commodities, catering staples, packaging, edible oils, and gift collections.'}
                </p>
                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-600 font-medium">
                  <span>
                    Active Window: <b className="text-slate-900">{weddingSeasonTarget?.start_date || '2026-11-15'} → {weddingSeasonTarget?.end_date || '2027-02-28'}</b>
                  </span>
                  <span>
                    Target Demand Multiplier: <b className="text-rose-700 font-bold">{weddingSeasonTarget?.target_multiplier ?? 1.75}x (+75% surge)</b>
                  </span>
                  <span>
                    Cataloged Products: <b className="text-slate-900">{weddingSeasonTarget?.target_products_count ?? 0} commodities</b>
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSeason('wedding');
                    setSeasonalSearch('');
                  }}
                  className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold shadow-xs transition ${
                    selectedSeason === 'wedding'
                      ? 'bg-rose-700 text-white ring-2 ring-rose-400'
                      : 'bg-rose-600 text-white hover:bg-rose-700'
                  }`}
                >
                  <FiHeart size={14} />
                  {selectedSeason === 'wedding' ? 'Filtered: Wedding Catalog' : 'Filter Wedding Products (Lagan)'}
                </button>
                {selectedSeason !== 'all' && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSeason('all');
                      setSeasonalSearch('');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                  >
                    <FiX size={13} /> Clear Season Filter
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Seasonal Filters & Search Bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-600 flex items-center gap-1">
                <FiFilter size={13} /> Season / Festival:
              </span>
              <select
                value={selectedSeason}
                onChange={(e) => setSelectedSeason(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white py-1.5 px-3 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">All Seasons & Festivals</option>
                <option value="wedding">Wedding Season (Lagan)</option>
                <option value="festive">Diwali & Festive Peak</option>
                <option value="summer">Summer Season</option>
                <option value="winter">Winter Demand</option>
                <option value="holi">Holi / Spring</option>
              </select>
            </div>

            <div className="relative">
              <FiSearch className="absolute left-3 top-2.5 text-slate-400" size={14} />
              <input
                type="text"
                placeholder="Search seasonal product or SKU..."
                value={seasonalSearch}
                onChange={(e) => setSeasonalSearch(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none w-64"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Festival Calendar Events */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                Configured Festival & Seasonal Calendar
              </h3>
              <div className="space-y-3">
                {calendarEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className={`rounded-xl border p-4 transition ${
                      ev.is_active_now
                        ? 'border-purple-300 bg-purple-50/50 shadow-xs'
                        : 'border-slate-100 bg-slate-50/40'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900">{ev.name}</span>
                      {ev.is_active_now ? (
                        <span className="rounded-full bg-purple-600 px-2.5 py-0.5 text-xs font-bold text-white shadow-xs animate-pulse">
                          Surge Active Now
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500 font-medium">In {ev.days_until} days</span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-slate-600 font-medium">
                      Event Dates: {ev.start_date} → {ev.end_date} (Lead-up Window: {ev.lead_up_days}d)
                    </div>
                    <p className="mt-1.5 text-xs text-slate-500">{ev.description}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Products with High Seasonal Lift */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Products with Seasonal Demand Lift ({seasonalProducts.length})
                </h3>
                {selectedSeason === 'wedding' && (
                  <span className="rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 text-[11px] font-bold">
                    Lagan Specific Items
                  </span>
                )}
              </div>
              {loadingSeasonal ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  <FiRefreshCw className="mx-auto animate-spin text-indigo-500" size={24} />
                  <p className="mt-2">Analyzing seasonal demand patterns…</p>
                </div>
              ) : seasonalProducts.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  <FiCalendar className="mx-auto text-slate-400" size={28} />
                  <p className="mt-2 font-semibold text-slate-600">No seasonal spikes match the filter</p>
                  <p className="text-slate-400">Try selecting "All Seasons & Festivals" or clearing search query.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto pr-1">
                  {seasonalProducts.map((p) => (
                    <div key={p.product_id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 text-xs">{p.name}</span>
                          <span className="font-mono text-[10px] text-slate-400">({p.sku})</span>
                          {p.wedding_multiplier && p.wedding_multiplier > 1.0 ? (
                            <span className="rounded-md bg-rose-50 border border-rose-200 text-rose-700 px-1.5 py-0.5 text-[10px] font-bold">
                              Lagan Target: {p.wedding_multiplier}x
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Peak: <b className="text-slate-700">{p.peak_month}</b> ({p.peak_season}) | Current Stock: <b className="text-slate-800">{p.current_stock ?? 0}</b>
                        </div>
                        {p.suggested_buffer_qty && p.suggested_buffer_qty > 0 ? (
                          <div className="text-[10px] font-semibold text-rose-600 mt-0.5">
                            Suggested Lagan Buffer: +{p.suggested_buffer_qty} units
                          </div>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2 sm:text-right">
                        <div>
                          <span className="rounded-lg bg-purple-50 px-2 py-1 text-xs font-bold text-purple-700 border border-purple-200">
                            {p.lift_index}x Lift
                          </span>
                          <div className="text-[10px] text-slate-400 mt-0.5">Annual: {p.total_annual} units</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenExplanation({ id: p.product_id, name: p.name, sku: p.sku })}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-50 transition"
                        >
                          Explain
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ──────────────── TAB 6: SLOW-MOVING & DEAD STOCK ──────────────── */}
      {activeTab === 'slow_moving' && (
        <div className="space-y-6">
          {/* Summary Banner */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <span className="text-xs font-semibold text-slate-500">Total Capital in Stock</span>
              <div className="mt-1 text-xl font-bold text-slate-900">
                {formatCurrency(slowMovingSummary?.total_capital_in_stock ?? 0)}
              </div>
            </div>
            <div className="rounded-2xl border border-rose-200/80 bg-rose-50/30 p-4 shadow-xs">
              <span className="text-xs font-semibold text-rose-700">Dead Stock Capital Locked</span>
              <div className="mt-1 text-xl font-bold text-rose-900">
                {formatCurrency(slowMovingSummary?.dead_capital_locked ?? 0)}
              </div>
            </div>
            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/30 p-4 shadow-xs">
              <span className="text-xs font-semibold text-amber-700">Aging Products Count</span>
              <div className="mt-1 text-xl font-bold text-amber-900">
                {(slowMovingSummary?.dead_stock_count ?? 0) + (slowMovingSummary?.slow_moving_count ?? 0)} items
              </div>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600 flex items-center gap-1">
                <FiFilter size={13} /> Severity:
              </span>
              <select
                value={slowMovingSeverity}
                onChange={(e) => setSlowMovingSeverity(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white py-1.5 px-3 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">All Aging Products</option>
                <option value="dead_stock">Dead Stock Only (&gt; 90 Days Inactive)</option>
                <option value="slow_moving">Slow-Moving Only (Turnover &lt; 0.05/d)</option>
              </select>
            </div>

            <div className="relative">
              <FiSearch className="absolute left-3 top-2.5 text-slate-400" size={14} />
              <input
                type="text"
                placeholder="Search aging product, SKU or brand..."
                value={slowMovingSearch}
                onChange={(e) => setSlowMovingSearch(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none w-64"
              />
            </div>
          </div>

          {/* Dead Stock Table */}
          {(slowMovingSeverity === 'all' || slowMovingSeverity === 'dead_stock') && (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Dead Stock Items (&gt; 90 Days Without Sale)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Items with positive inventory on hand but zero sales transactions in the past 90 days.
                  </p>
                </div>
                <span className="rounded-full bg-rose-100 text-rose-800 px-2.5 py-0.5 text-xs font-bold">
                  {deadStock.length} items
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/75 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Product / SKU</th>
                      <th className="px-4 py-3">Stock on Hand</th>
                      <th className="px-4 py-3">Purchase Cost</th>
                      <th className="px-4 py-3">Capital Locked</th>
                      <th className="px-4 py-3">Days Since Sale</th>
                      <th className="px-4 py-3">Actionable Recommendation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {loadingSlowMoving ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-xs text-slate-400">
                          <FiRefreshCw className="mx-auto animate-spin text-indigo-500" size={24} />
                          <p className="mt-2">Scanning inventory ledger for dormant capital…</p>
                        </td>
                      </tr>
                    ) : deadStock.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-xs text-slate-400">
                          <FiCheckCircle className="mx-auto text-emerald-500" size={24} />
                          <p className="mt-2 font-semibold text-slate-600">No dead stock matching filter</p>
                        </td>
                      </tr>
                    ) : (
                      deadStock.map((d) => (
                        <tr key={d.product_id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{d.name}</div>
                            <div className="text-[10px] text-slate-400 font-mono">SKU: {d.sku}</div>
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-800">{d.current_stock}</td>
                          <td className="px-4 py-3">{formatCurrency(d.purchase_price)}</td>
                          <td className="px-4 py-3 font-bold text-rose-700">
                            {formatCurrency(d.capital_locked)}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-700">
                            {d.days_without_sales >= 999 ? 'Never Sold' : `${d.days_without_sales} days`}
                          </td>
                          <td className="px-4 py-3 text-[11px] text-slate-600 max-w-sm">
                            {d.recommended_action}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Slow-Moving Table */}
          {(slowMovingSeverity === 'all' || slowMovingSeverity === 'slow_moving') && (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Slow-Moving Items (Cover &gt; 120 Days or Low Velocity)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Products with excess stock relative to sales velocity or turnover under 0.05 units/day.
                  </p>
                </div>
                <span className="rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-xs font-bold">
                  {slowMoving.length} items
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/75 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Product / SKU</th>
                      <th className="px-4 py-3">Stock on Hand</th>
                      <th className="px-4 py-3">Purchase Cost</th>
                      <th className="px-4 py-3">Capital Locked</th>
                      <th className="px-4 py-3">Daily Velocity</th>
                      <th className="px-4 py-3">Est. Days of Stock</th>
                      <th className="px-4 py-3">Actionable Recommendation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {loadingSlowMoving ? (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-xs text-slate-400">
                          <FiRefreshCw className="mx-auto animate-spin text-indigo-500" size={24} />
                          <p className="mt-2">Computing sales turnover velocity…</p>
                        </td>
                      </tr>
                    ) : slowMoving.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-xs text-slate-400">
                          <FiCheckCircle className="mx-auto text-emerald-500" size={24} />
                          <p className="mt-2 font-semibold text-slate-600">No slow-moving inventory detected</p>
                        </td>
                      </tr>
                    ) : (
                      slowMoving.map((s) => (
                        <tr key={s.product_id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{s.name}</div>
                            <div className="text-[10px] text-slate-400 font-mono">SKU: {s.sku}</div>
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-800">{s.current_stock}</td>
                          <td className="px-4 py-3">{formatCurrency(s.purchase_price)}</td>
                          <td className="px-4 py-3 font-bold text-amber-700">
                            {formatCurrency(s.capital_locked)}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-700">{s.sales_velocity}/d</td>
                          <td className="px-4 py-3 font-mono text-slate-700">
                            {s.estimated_days_of_stock >= 999 ? 'Excessive' : `${s.estimated_days_of_stock}d`}
                          </td>
                          <td className="px-4 py-3 text-[11px] text-slate-600 max-w-sm">
                            {s.recommended_action}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ──────────────── TAB 7: FORECAST ACCURACY & BACKTESTING ──────────────── */}
      {activeTab === 'accuracy' && (
        <div className="space-y-6">
          {/* Accuracy Metrics Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <span className="text-xs font-semibold text-slate-500">Backtested Accuracy</span>
              <div className="mt-1 text-2xl font-bold text-indigo-700">
                {accuracyMetrics?.accuracy_percentage !== null
                  ? `${accuracyMetrics?.accuracy_percentage}%`
                  : 'N/A'}
              </div>
              <p className="mt-0.5 text-[10px] text-slate-400">100 - WAPE over 30d split</p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <span className="text-xs font-semibold text-slate-500">WAPE (Weighted Error)</span>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {accuracyMetrics?.wape !== null ? `${accuracyMetrics?.wape}%` : '0%'}
              </div>
              <p className="mt-0.5 text-[10px] text-slate-400">Weighted Absolute % Error</p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <span className="text-xs font-semibold text-slate-500">Mean Absolute Error (MAE)</span>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {accuracyMetrics?.mae ?? 0} <span className="text-xs font-normal">units</span>
              </div>
              <p className="mt-0.5 text-[10px] text-slate-400">Average absolute unit error</p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <span className="text-xs font-semibold text-slate-500">Forecast Bias</span>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {accuracyMetrics?.overall_bias ?? 0}
              </div>
              <p className="mt-0.5 text-[10px] text-slate-400 capitalize">
                Direction: {accuracyMetrics?.bias_direction?.replace(/_/g, ' ') || 'Balanced'}
              </p>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Historical Backtesting Snapshots</h3>
              <p className="text-xs text-slate-500">
                Time-based train/test verification: Evaluates model projections against actual subsequent sales without lookahead bias.
              </p>
            </div>

            <div className="relative">
              <FiSearch className="absolute left-3 top-2.5 text-slate-400" size={14} />
              <input
                type="text"
                placeholder="Filter by product name or algorithm..."
                value={accuracySearch}
                onChange={(e) => setAccuracySearch(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none w-64"
              />
            </div>
          </div>

          {/* Backtesting Product Breakdown */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/75 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Product / SKU</th>
                    <th className="px-4 py-3">Model Used</th>
                    <th className="px-4 py-3">Predicted Qty</th>
                    <th className="px-4 py-3">Actual Observed Qty</th>
                    <th className="px-4 py-3">Absolute Error</th>
                    <th className="px-4 py-3">Model Bias</th>
                    <th className="px-4 py-3">% Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {loadingAccuracy ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-xs text-slate-400">
                        <FiRefreshCw className="mx-auto animate-spin text-indigo-500" size={24} />
                        <p className="mt-2">Computing time-series backtests…</p>
                      </td>
                    </tr>
                  ) : filteredAccuracySnapshots.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-xs text-slate-400">
                        <FiShield className="mx-auto text-slate-400" size={24} />
                        <p className="mt-2 font-semibold text-slate-600">No backtesting snapshots match query</p>
                        <p className="text-slate-400">Click "Recalculate Predictions" to run time-split backtesting.</p>
                      </td>
                    </tr>
                  ) : (
                    filteredAccuracySnapshots.map((s, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-4 py-3 font-semibold text-slate-900">{s.product_name}</td>
                        <td className="px-4 py-3">
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                            {s.method.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-slate-900">{s.predicted_qty}</td>
                        <td className="px-4 py-3 font-mono text-slate-700">{s.actual_qty}</td>
                        <td className="px-4 py-3 font-mono text-slate-700">{s.absolute_error}</td>
                        <td className="px-4 py-3 font-mono">
                          <span className={s.bias > 0 ? 'text-blue-600' : s.bias < 0 ? 'text-amber-600' : 'text-slate-600'}>
                            {s.bias > 0 ? `+${s.bias}` : s.bias}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-800">{s.pct_error}%</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ──────────────── AI EXPLANATION MODAL ──────────────── */}
      {explainingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
                  <FiCpu size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">AI Demand Analysis</h3>
                  <p className="text-[11px] text-slate-400">
                    {explainingProduct.name} ({explainingProduct.sku})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExplainingProduct(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
              >
                <FiX size={16} />
              </button>
            </div>

            <div className="mt-4">
              {loadingExplanation ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  <FiRefreshCw className="mx-auto animate-spin text-indigo-500" size={24} />
                  <p className="mt-2 font-medium text-slate-600">Synthesizing inventory intelligence…</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
                    <p className="text-xs leading-relaxed text-slate-800">
                      {explanationData?.explanation || 'No explanation available.'}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                    <span>Source: {explanationData?.source === 'google_gemini' ? 'Google Gemini AI' : 'Statistical Decision Engine'}</span>
                    <span className="font-semibold text-indigo-600">Human Approval Required</span>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setExplainingProduct(null)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DemandIntelligencePage;
