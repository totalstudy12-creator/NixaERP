import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  CreditCard,
  Download,
  FileText,
  History,
  Layers,
  LayoutGrid,
  Package,
  RefreshCw,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import apiClient from '../api';
import { useAuthStore } from '../store/auth';
import { useNotification } from '../components/NotificationContext';
import {
  AnalyticsFilterOptionsResponse,
  AnalyticsFilterPresetItem,
  AnalyticsFilterState,
  CrmFollowUpTaskItem,
  CustomerCohortsResponse,
  CustomerOverviewResponse,
  CustomerPurchaseHistoryRow,
  CustomerRetentionResponse,
  CustomerSegmentsResponse,
  FollowUpOpportunitiesResponse,
  InvoiceOverviewResponse,
  InvoicePaymentAnalysisResponse,
  InvoiceTrendsResponse,
  PaginationMeta,
  RepeatPurchaseProductResponse,
  ReturningCustomerResponse,
  SegmentRules,
} from '../types/analytics';
import { AnalyticsExportDialog } from '../components/analytics/AnalyticsExportDialog';
import { AnalyticsFilterBar } from '../components/analytics/AnalyticsFilterBar';
import {
  buildAnalyticsQueryParams,
  DEFAULT_ANALYTICS_FILTERS,
} from '../components/analytics/analyticsFormatters';
import { CustomerCohortTable } from '../components/analytics/CustomerCohortTable';
import { CustomerOpportunityList } from '../components/analytics/CustomerOpportunityList';
import { CustomerPurchaseHistory } from '../components/analytics/CustomerPurchaseHistory';
import { CustomerRetentionChart } from '../components/analytics/CustomerRetentionChart';
import { CustomerSegmentationTable } from '../components/analytics/CustomerSegmentationTable';
import {
  InvoiceAnalyticsDashboard,
  InvoiceSubTab,
} from '../components/analytics/InvoiceAnalyticsDashboard';
import { RepeatPurchaseProductTable } from '../components/analytics/RepeatPurchaseProductTable';
import { ReturningCustomerDashboard } from '../components/analytics/ReturningCustomerDashboard';

type PrimarySection = 'customers' | 'invoices';
type CustomerSubTab =
  | 'overview'
  | 'history'
  | 'retention'
  | 'segments'
  | 'products'
  | 'opportunities';

export const CustomerInvoiceAnalyticsPage: React.FC = () => {
  const { showSuccess, showError } = useNotification();
  const can = useAuthStore((s) => s.hasPermission);
  const canAny = useAuthStore((s) => s.hasAnyPermission);

  const canCustomers = canAny(['analytics.customers.view', 'analytics.view']);
  const canInvoices = canAny(['analytics.invoices.view', 'analytics.view']);
  const canRetention = canAny(['analytics.customers.retention.view', 'analytics.customers.view', 'analytics.view']);
  const canSegments = canAny(['analytics.customers.segments.view', 'analytics.customers.view', 'analytics.view']);
  const canRepeatProducts = canAny(['analytics.products.repeat_purchase.view', 'analytics.view']);
  const canExport = canAny(['analytics.export', 'reports.export']);
  const canManageRules = canAny(['analytics.customers.segments.view', 'settings.update']);
  const canCreateTask = canAny(['analytics.customers.view', 'customers.manage']);
  const canSendWhatsApp = can('whatsapp.view') || can('whatsapp.manage_settings');

  const [section, setSection] = useState<PrimarySection>(() => (canCustomers ? 'customers' : 'invoices'));
  const [customerTab, setCustomerTab] = useState<CustomerSubTab>('overview');
  const [invoiceTab, setInvoiceTab] = useState<InvoiceSubTab>('overview');
  const [filters, setFilters] = useState<AnalyticsFilterState>(DEFAULT_ANALYTICS_FILTERS);
  const [exportOpen, setExportOpen] = useState(false);

  // Filter options & presets
  const [filterOptions, setFilterOptions] = useState<AnalyticsFilterOptionsResponse | null>(null);
  const [presets, setPresets] = useState<AnalyticsFilterPresetItem[]>([]);

  // Customer Analytics States
  const [loadingCustOverview, setLoadingCustOverview] = useState(false);
  const [custOverview, setCustOverview] = useState<CustomerOverviewResponse | null>(null);
  const [returningData, setReturningData] = useState<ReturningCustomerResponse | null>(null);

  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyRows, setHistoryRows] = useState<CustomerPurchaseHistoryRow[]>([]);
  const [historyMeta, setHistoryMeta] = useState<PaginationMeta | null>(null);
  const [historyAccess, setHistoryAccess] = useState<CustomerOverviewResponse['access'] | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [historySortBy, setHistorySortBy] = useState('latest_invoice_date');
  const [historySortDir, setHistorySortDir] = useState<'asc' | 'desc'>('desc');

  const [loadingRetention, setLoadingRetention] = useState(false);
  const [retentionData, setRetentionData] = useState<CustomerRetentionResponse | null>(null);
  const [cohortsData, setCohortsData] = useState<CustomerCohortsResponse | null>(null);

  const [loadingSegments, setLoadingSegments] = useState(false);
  const [segmentsData, setSegmentsData] = useState<CustomerSegmentsResponse | null>(null);
  const [segmentsPage, setSegmentsPage] = useState(1);

  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productsData, setProductsData] = useState<RepeatPurchaseProductResponse | null>(null);
  const [productsPage, setProductsPage] = useState(1);

  const [loadingOpps, setLoadingOpps] = useState(false);
  const [oppsData, setOppsData] = useState<FollowUpOpportunitiesResponse | null>(null);
  const [tasks, setTasks] = useState<CrmFollowUpTaskItem[]>([]);

  // Invoice Analytics States
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [invoiceOverview, setInvoiceOverview] = useState<InvoiceOverviewResponse | null>(null);
  const [invoiceTrends, setInvoiceTrends] = useState<InvoiceTrendsResponse | null>(null);
  const [invoicePaymentAnalysis, setInvoicePaymentAnalysis] = useState<InvoicePaymentAnalysisResponse | null>(null);
  const [invoicePage, setInvoicePage] = useState(1);
  const [invoiceSortBy, setInvoiceSortBy] = useState('invoice_date');
  const [invoiceSortDir, setInvoiceSortDir] = useState<'asc' | 'desc'>('desc');

  const loadMetaOptions = useCallback(async () => {
    try {
      const [optRes, presetRes]: any[] = await Promise.all([
        apiClient.getAnalyticsFilterOptions({
          company_id: filters.company_id !== 'all' ? filters.company_id : undefined,
        }),
        apiClient.getAnalyticsPresets(section === 'customers' ? 'customer_analytics' : 'invoice_analytics'),
      ]);
      if (optRes?.data) setFilterOptions(optRes.data);
      if (Array.isArray(presetRes?.data)) setPresets(presetRes.data);
    } catch {
      // Non-fatal metadata load
    }
  }, [filters.company_id, section]);

  useEffect(() => {
    void loadMetaOptions();
  }, [loadMetaOptions]);

  // Load active customer sub-tab
  const loadCustomerTab = useCallback(async () => {
    if (section !== 'customers') return;
    const baseParams = buildAnalyticsQueryParams(filters);

    try {
      if (customerTab === 'overview') {
        setLoadingCustOverview(true);
        const [ovRes, retRes]: any[] = await Promise.all([
          apiClient.getCustomerAnalyticsOverview(baseParams),
          apiClient.getReturningCustomerAnalytics(baseParams),
        ]);
        setCustOverview(ovRes?.data ?? null);
        setReturningData(retRes?.data ?? null);
      } else if (customerTab === 'history') {
        setLoadingHistory(true);
        const res: any = await apiClient.getCustomerPurchaseHistoryList({
          ...baseParams,
          page: historyPage,
          per_page: 20,
          sort_by: historySortBy,
          sort_dir: historySortDir,
        });
        setHistoryRows(res?.data?.data ?? []);
        setHistoryMeta(res?.data?.meta ?? null);
        setHistoryAccess(res?.data?.access ?? null);
      } else if (customerTab === 'retention') {
        setLoadingRetention(true);
        const [retRes, cohRes]: any[] = await Promise.all([
          apiClient.getCustomerRetentionAnalytics(baseParams),
          apiClient.getCustomerCohortAnalytics(baseParams),
        ]);
        setRetentionData(retRes?.data ?? null);
        setCohortsData(cohRes?.data ?? null);
      } else if (customerTab === 'segments') {
        setLoadingSegments(true);
        const res: any = await apiClient.getCustomerSegments({
          ...baseParams,
          segment: filters.customer_classification !== 'all' ? filters.customer_classification : undefined,
          page: segmentsPage,
          per_page: 20,
        });
        setSegmentsData(res?.data ?? null);
      } else if (customerTab === 'products') {
        setLoadingProducts(true);
        const res: any = await apiClient.getProductRepeatPurchaseAnalytics({
          ...baseParams,
          page: productsPage,
          per_page: 20,
        });
        setProductsData(res?.data ?? null);
      } else if (customerTab === 'opportunities') {
        setLoadingOpps(true);
        const [opRes, taskRes]: any[] = await Promise.all([
          apiClient.getCustomerFollowUpOpportunities(baseParams),
          apiClient.getAnalyticsFollowUpTasks({ per_page: 20 }),
        ]);
        setOppsData(opRes?.data ?? null);
        setTasks(taskRes?.data?.data ?? []);
      }
    } catch (err: unknown) {
      showError('Analytics Error', err instanceof Error ? err.message : 'Unable to load customer analytics.');
    } finally {
      setLoadingCustOverview(false);
      setLoadingHistory(false);
      setLoadingRetention(false);
      setLoadingSegments(false);
      setLoadingProducts(false);
      setLoadingOpps(false);
    }
  }, [
    section,
    customerTab,
    filters,
    historyPage,
    historySortBy,
    historySortDir,
    segmentsPage,
    productsPage,
    showError,
  ]);

  // Load Invoice Analytics section
  const loadInvoiceSection = useCallback(async () => {
    if (section !== 'invoices') return;
    setLoadingInvoices(true);
    const baseParams = buildAnalyticsQueryParams(filters);
    try {
      const [ovRes, trRes, payRes]: any[] = await Promise.all([
        apiClient.getInvoiceAnalyticsOverview(baseParams),
        apiClient.getInvoiceAnalyticsTrends(baseParams),
        apiClient.getInvoicePaymentAnalysis({
          ...baseParams,
          page: invoicePage,
          per_page: 20,
          sort_by: invoiceSortBy,
          sort_dir: invoiceSortDir,
        }),
      ]);
      setInvoiceOverview(ovRes?.data ?? null);
      setInvoiceTrends(trRes?.data ?? null);
      setInvoicePaymentAnalysis(payRes?.data ?? null);
    } catch (err: unknown) {
      showError('Invoice Analytics Error', err instanceof Error ? err.message : 'Unable to load invoice analytics.');
    } finally {
      setLoadingInvoices(false);
    }
  }, [section, filters, invoicePage, invoiceSortBy, invoiceSortDir, showError]);

  useEffect(() => {
    void loadCustomerTab();
  }, [loadCustomerTab]);

  useEffect(() => {
    void loadInvoiceSection();
  }, [loadInvoiceSection]);

  const handleFiltersChange = (next: AnalyticsFilterState) => {
    setFilters(next);
    setHistoryPage(1);
    setSegmentsPage(1);
    setProductsPage(1);
    setInvoicePage(1);
  };

  const handleSavePreset = async (name: string) => {
    await apiClient.saveAnalyticsPreset({
      scope: section === 'customers' ? 'customer_analytics' : 'invoice_analytics',
      name,
      filters: filters as unknown as Record<string, unknown>,
    });
    showSuccess('Preset Saved', `Saved "${name}" filter preset.`);
    await loadMetaOptions();
  };

  const handleDeletePreset = async (id: number) => {
    await apiClient.deleteAnalyticsPreset(id);
    showSuccess('Preset Deleted', 'Removed saved filter preset.');
    await loadMetaOptions();
  };

  const handleSaveSegmentRules = async (rules: Partial<SegmentRules>) => {
    await apiClient.saveCustomerSegmentRules(rules);
    showSuccess('Segmentation Updated', 'Customer segmentation & RFM rules saved.');
    await loadCustomerTab();
  };

  const opportunitiesCount = oppsData?.counts
    ? oppsData.counts.due_for_followup +
      oppsData.counts.at_risk +
      oppsData.counts.high_value_inactive +
      oppsData.counts.new_without_repeat
    : undefined;

  const customerTabs = useMemo(
    () =>
      [
        { id: 'overview' as CustomerSubTab, label: 'Overview & Revenue', shortLabel: 'Overview', icon: Activity, visible: true },
        { id: 'history' as CustomerSubTab, label: 'Purchase History', shortLabel: 'History', icon: History, visible: true, badge: historyMeta?.total },
        { id: 'retention' as CustomerSubTab, label: 'Retention & Cohorts', shortLabel: 'Retention', icon: Layers, visible: canRetention },
        { id: 'segments' as CustomerSubTab, label: 'Segmentation & RFM', shortLabel: 'Segments', icon: Users, visible: canSegments },
        { id: 'products' as CustomerSubTab, label: 'Repeat Products', shortLabel: 'Products', icon: Package, visible: canRepeatProducts },
        { id: 'opportunities' as CustomerSubTab, label: 'Retention Opportunities', shortLabel: 'Opportunities', icon: Target, visible: true, badge: opportunitiesCount },
      ].filter((t) => t.visible),
    [canRetention, canSegments, canRepeatProducts, historyMeta?.total, opportunitiesCount]
  );

  const invoiceTabs = useMemo(
    () => [
      { id: 'overview' as InvoiceSubTab, label: 'Overview & KPIs', shortLabel: 'Overview', icon: Activity },
      { id: 'trends' as InvoiceSubTab, label: 'Trends & Breakdowns', shortLabel: 'Trends', icon: TrendingUp },
      {
        id: 'payments' as InvoiceSubTab,
        label: 'Payments & Invoices',
        shortLabel: 'Payments',
        icon: CreditCard,
        badge: invoicePaymentAnalysis?.meta?.total,
      },
      { id: 'all' as InvoiceSubTab, label: 'Full Report', shortLabel: 'All', icon: LayoutGrid },
    ],
    [invoicePaymentAnalysis?.meta?.total]
  );

  const isRefreshing =
    section === 'customers'
      ? loadingCustOverview || loadingHistory || loadingRetention || loadingSegments || loadingProducts || loadingOpps
      : loadingInvoices;

  return (
    <div className="min-w-0 w-full max-w-full space-y-4 overflow-x-hidden p-3 sm:space-y-5 sm:p-5 lg:p-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <BarChart3 className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight text-slate-900 dark:text-white sm:text-xl">
                Customer &amp; Invoice Analytics
              </h1>
              <p className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                Live returning customer intelligence, retention cohorts, RFM segmentation, repeat products, and accounting-consistent invoice analytics.
              </p>
            </div>
          </div>
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto sm:shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => (section === 'customers' ? void loadCustomerTab() : void loadInvoiceSection())}
            disabled={isRefreshing}
            className="h-9 flex-1 justify-center gap-1.5 text-xs sm:flex-none"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>

          {canExport && (
            <Button
              type="button"
              size="sm"
              onClick={() => setExportOpen(true)}
              className="h-9 flex-1 justify-center gap-1.5 text-xs sm:flex-none"
            >
              <Download className="h-3.5 w-3.5" />
              Export
            </Button>
          )}
        </div>
      </div>

      {/* Primary Section Switcher (A / B) */}
      {(canCustomers || canInvoices) && (
        <div
          role="tablist"
          aria-label="Analytics sections"
          className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200/80 bg-slate-100/80 p-1.5 dark:border-slate-800 dark:bg-slate-900/70 sm:grid-cols-2"
        >
          {canCustomers && (
            <button
              type="button"
              role="tab"
              aria-selected={section === 'customers'}
              onClick={() => setSection('customers')}
              className={`group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition-all ${
                section === 'customers'
                  ? 'bg-white text-slate-900 shadow-sm ring-1 ring-indigo-500/25 dark:bg-slate-800 dark:text-white dark:ring-indigo-400/30'
                  : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white'
              }`}
            >
              <span
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                  section === 'customers'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-200/80 text-slate-600 group-hover:bg-indigo-100 group-hover:text-indigo-700 dark:bg-slate-700 dark:text-slate-300'
                }`}
              >
                <Users className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-xs font-bold sm:text-sm">Returning Customer Analytics</span>
                  <span className="hidden rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 sm:inline-block">
                    Section A
                  </span>
                </div>
                <p className="hidden truncate text-[11px] text-slate-500 dark:text-slate-400 sm:block">
                  Cohorts, RFM segments, repeat products &amp; customer 360°
                </p>
              </div>
            </button>
          )}

          {canInvoices && (
            <button
              type="button"
              role="tab"
              aria-selected={section === 'invoices'}
              onClick={() => setSection('invoices')}
              className={`group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition-all ${
                section === 'invoices'
                  ? 'bg-white text-slate-900 shadow-sm ring-1 ring-indigo-500/25 dark:bg-slate-800 dark:text-white dark:ring-indigo-400/30'
                  : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white'
              }`}
            >
              <span
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                  section === 'invoices'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-200/80 text-slate-600 group-hover:bg-indigo-100 group-hover:text-indigo-700 dark:bg-slate-700 dark:text-slate-300'
                }`}
              >
                <FileText className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-xs font-bold sm:text-sm">Invoice Analytics</span>
                  <span className="hidden rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 sm:inline-block">
                    Section B
                  </span>
                </div>
                <p className="hidden truncate text-[11px] text-slate-500 dark:text-slate-400 sm:block">
                  Sales KPIs, GST &amp; returns, trends, collections &amp; ledger
                </p>
              </div>
            </button>
          )}
        </div>
      )}

      {/* Global Backend-Enforced Filter Bar */}
      <AnalyticsFilterBar
        filters={filters}
        onChange={handleFiltersChange}
        options={filterOptions}
        presets={presets}
        onSavePreset={handleSavePreset}
        onDeletePreset={handleDeletePreset}
        onApplyPreset={(p) => handleFiltersChange({ ...DEFAULT_ANALYTICS_FILTERS, ...p.filters })}
        mode={section === 'customers' ? 'customer' : 'invoice'}
      />

      {/* Section A: Returning Customer Analytics */}
      {section === 'customers' && canCustomers && (
        <div className="space-y-4 sm:space-y-5">
          {/* Responsive Horizontal Scrollable Sub-Tab Rail */}
          <div className="rounded-xl border border-slate-200/80 bg-white p-1.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div
              role="tablist"
              aria-label="Customer analytics views"
              className="flex items-center gap-1.5 overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {customerTabs.map((tab) => {
                const Icon = tab.icon;
                const active = customerTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCustomerTab(tab.id)}
                    className={`snap-start inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                      active
                        ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="sm:hidden">{tab.shortLabel}</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                    {tab.badge !== undefined && tab.badge > 0 && (
                      <span
                        className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {customerTab === 'overview' && (
            <ReturningCustomerDashboard
              overview={custOverview}
              returningData={returningData}
              loading={loadingCustOverview}
              onDrillDownCohort={(cohort) => {
                handleFiltersChange({ ...filters, customer_cohort_type: cohort });
                setCustomerTab('history');
              }}
            />
          )}

          {customerTab === 'history' && (
            <CustomerPurchaseHistory
              rows={historyRows}
              meta={historyMeta}
              access={historyAccess}
              loading={loadingHistory}
              page={historyPage}
              sortBy={historySortBy}
              sortDir={historySortDir}
              onPageChange={setHistoryPage}
              onSortChange={(col) => {
                if (historySortBy === col) {
                  setHistorySortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                } else {
                  setHistorySortBy(col);
                  setHistorySortDir('desc');
                }
                setHistoryPage(1);
              }}
            />
          )}

          {customerTab === 'retention' && canRetention && (
            <div className="space-y-6">
              <CustomerRetentionChart data={retentionData} loading={loadingRetention} />
              <CustomerCohortTable data={cohortsData} loading={loadingRetention} />
            </div>
          )}

          {customerTab === 'segments' && canSegments && (
            <CustomerSegmentationTable
              data={segmentsData}
              loading={loadingSegments}
              page={segmentsPage}
              onPageChange={setSegmentsPage}
              selectedSegment={filters.customer_classification}
              onSegmentSelect={(seg) => handleFiltersChange({ ...filters, customer_classification: seg })}
              canManageRules={canManageRules}
              onSaveRules={handleSaveSegmentRules}
            />
          )}

          {customerTab === 'products' && canRepeatProducts && (
            <RepeatPurchaseProductTable
              data={productsData}
              loading={loadingProducts}
              page={productsPage}
              onPageChange={setProductsPage}
            />
          )}

          {customerTab === 'opportunities' && (
            <CustomerOpportunityList
              data={oppsData}
              tasks={tasks}
              loading={loadingOpps}
              canCreateTask={canCreateTask}
              canSendWhatsApp={canSendWhatsApp}
              onTaskCreated={() => void loadCustomerTab()}
              onSuccess={(msg) => showSuccess('Success', msg)}
              onError={(msg) => showError('Action Failed', msg)}
            />
          )}
        </div>
      )}

      {/* Section B: Invoice Analytics */}
      {section === 'invoices' && canInvoices && (
        <div className="space-y-4 sm:space-y-5">
          {/* Responsive Horizontal Scrollable Invoice Sub-Tab Rail */}
          <div className="rounded-xl border border-slate-200/80 bg-white p-1.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div
              role="tablist"
              aria-label="Invoice analytics views"
              className="flex items-center gap-1.5 overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {invoiceTabs.map((tab) => {
                const Icon = tab.icon;
                const active = invoiceTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setInvoiceTab(tab.id)}
                    className={`snap-start inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                      active
                        ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="sm:hidden">{tab.shortLabel}</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                    {tab.badge !== undefined && tab.badge > 0 && (
                      <span
                        className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <InvoiceAnalyticsDashboard
            overview={invoiceOverview}
            trends={invoiceTrends}
            paymentAnalysis={invoicePaymentAnalysis}
            loading={loadingInvoices}
            activeTab={invoiceTab}
            page={invoicePage}
            sortBy={invoiceSortBy}
            sortDir={invoiceSortDir}
            onPageChange={setInvoicePage}
            onSortChange={(col) => {
              if (invoiceSortBy === col) {
                setInvoiceSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
              } else {
                setInvoiceSortBy(col);
                setInvoiceSortDir('desc');
              }
              setInvoicePage(1);
            }}
          />
        </div>
      )}

      {/* Authenticated Export Dialog */}
      <AnalyticsExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        filters={filters}
        defaultReport={section === 'invoices' ? 'invoice_analytics' : 'customer_analytics'}
        onSuccess={(msg) => showSuccess('Export Complete', msg)}
        onError={(msg) => showError('Export Failed', msg)}
      />
    </div>
  );
};

export default CustomerInvoiceAnalyticsPage;
