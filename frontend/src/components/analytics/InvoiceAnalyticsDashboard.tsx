import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpDown,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  DollarSign,
  ExternalLink,
  FileText,
  Percent,
  RotateCcw,
  Tag,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  InvoiceOverviewResponse,
  InvoicePaymentAnalysisResponse,
  InvoiceTrendsResponse,
} from '../../types/analytics';
import { AnalyticsKpiCard } from './AnalyticsKpiCard';
import { InvoiceTrendChart } from './InvoiceTrendChart';
import { formatInr, formatNumber, formatPct } from './analyticsFormatters';

export type InvoiceSubTab = 'overview' | 'trends' | 'payments' | 'all';

interface InvoiceAnalyticsDashboardProps {
  overview: InvoiceOverviewResponse | null;
  trends: InvoiceTrendsResponse | null;
  paymentAnalysis: InvoicePaymentAnalysisResponse | null;
  loading: boolean;
  activeTab?: InvoiceSubTab;
  page: number;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  onPageChange: (page: number) => void;
  onSortChange: (col: string) => void;
}

const BUCKET_BADGE: Record<string, string> = {
  paid: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300',
  partial: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300',
  unpaid: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300',
  overdue: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300',
};

export const InvoiceAnalyticsDashboard: React.FC<InvoiceAnalyticsDashboardProps> = ({
  overview,
  trends,
  paymentAnalysis,
  loading,
  activeTab = 'all',
  page,
  sortBy,
  sortDir,
  onPageChange,
  onSortChange,
}) => {
  const kpis = overview?.kpis;
  const canFin = overview?.access?.can_view_financials ?? false;
  const canSalesperson = trends?.access?.can_view_salesperson ?? false;
  const canBranch = trends?.access?.can_view_branch ?? false;
  const invoices = paymentAnalysis?.invoices ?? [];
  const meta = paymentAnalysis?.meta;
  const showOverview = activeTab === 'all' || activeTab === 'overview';
  const showTrends = activeTab === 'all' || activeTab === 'trends';
  const showPayments = activeTab === 'all' || activeTab === 'payments';

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Period & Accounting Basis Strip */}
      {overview?.period && (
        <div className="flex flex-col gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <Badge variant="outline" className="font-mono text-[11px]">
              {overview.period.from} → {overview.period.to} ({overview.period.days}d)
            </Badge>
            <span className="text-slate-400">vs</span>
            <Badge variant="secondary" className="font-mono text-[11px]">
              {overview.period.prev_from} → {overview.period.prev_to}
            </Badge>
          </div>
          <span className="text-[11px] font-medium text-indigo-700 dark:text-indigo-400">
            {overview.period.amount_basis}
          </span>
        </div>
      )}

      {/* 17 Invoice KPI Cards */}
      {showOverview && (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        <AnalyticsKpiCard
          title="Finalized Invoices"
          value={formatNumber(kpis?.total_finalized_invoices.value)}
          changePct={kpis?.total_finalized_invoices.change_pct}
          previousLabel={formatNumber(kpis?.total_finalized_invoices.previous)}
          subtitle="Excl. drafts, quotations & cancelled"
          icon={FileText}
          tone="indigo"
          loading={loading}
        />
        {canFin && (
          <>
            <AnalyticsKpiCard
              title="Gross Invoice Value"
              value={formatInr(kpis?.total_invoice_value?.value)}
              changePct={kpis?.total_invoice_value?.change_pct}
              previousLabel={formatInr(kpis?.total_invoice_value?.previous)}
              subtitle="Inclusive of GST & charges"
              icon={DollarSign}
              tone="slate"
              loading={loading}
            />
            <AnalyticsKpiCard
              title="Net Sales (Excl. GST)"
              value={formatInr(kpis?.net_sales?.value)}
              changePct={kpis?.net_sales?.change_pct}
              previousLabel={formatInr(kpis?.net_sales?.previous)}
              subtitle="After discounts & returns"
              icon={TrendingUp}
              tone="emerald"
              loading={loading}
            />
            <AnalyticsKpiCard
              title="Cash Collections"
              value={formatInr(kpis?.cash_collections?.value)}
              changePct={kpis?.cash_collections?.change_pct}
              previousLabel={formatInr(kpis?.cash_collections?.previous)}
              subtitle="Recorded inward payments"
              icon={CreditCard}
              tone="cyan"
              loading={loading}
            />
            <AnalyticsKpiCard
              title="Outstanding Receivables"
              value={formatInr(kpis?.outstanding_receivables?.value)}
              changePct={kpis?.outstanding_receivables?.change_pct}
              previousLabel={formatInr(kpis?.outstanding_receivables?.previous)}
              subtitle="Unpaid invoice balances"
              icon={Clock}
              tone="amber"
              invertTrend
              loading={loading}
            />
            <AnalyticsKpiCard
              title="Total Tax (GST)"
              value={formatInr(kpis?.total_tax?.value)}
              changePct={kpis?.total_tax?.change_pct}
              previousLabel={formatInr(kpis?.total_tax?.previous)}
              icon={Percent}
              tone="slate"
              loading={loading}
            />
            <AnalyticsKpiCard
              title="Discounts Allowed"
              value={formatInr(kpis?.discounts?.value)}
              changePct={kpis?.discounts?.change_pct}
              previousLabel={formatInr(kpis?.discounts?.previous)}
              icon={Tag}
              tone="amber"
              loading={loading}
            />
            <AnalyticsKpiCard
              title="Returns & Credit Notes"
              value={formatInr(kpis?.sales_returns_credit_notes?.value)}
              changePct={kpis?.sales_returns_credit_notes?.change_pct}
              previousLabel={formatInr(kpis?.sales_returns_credit_notes?.previous)}
              icon={RotateCcw}
              tone="rose"
              invertTrend
              loading={loading}
            />
            <AnalyticsKpiCard
              title="Average Invoice Value"
              value={formatInr(kpis?.average_invoice_value?.value)}
              changePct={kpis?.average_invoice_value?.change_pct}
              previousLabel={formatInr(kpis?.average_invoice_value?.previous)}
              icon={DollarSign}
              tone="indigo"
              loading={loading}
            />
            <AnalyticsKpiCard
              title="Avg Daily Sales"
              value={formatInr(kpis?.avg_daily_sales?.value)}
              changePct={kpis?.avg_daily_sales?.change_pct}
              previousLabel={formatInr(kpis?.avg_daily_sales?.previous)}
              icon={TrendingUp}
              tone="emerald"
              loading={loading}
            />
            <AnalyticsKpiCard
              title="Highest Invoice"
              value={kpis?.highest_value_invoice ? formatInr(kpis.highest_value_invoice.amount) : '—'}
              subtitle={kpis?.highest_value_invoice ? `${kpis.highest_value_invoice.invoice_no} (${kpis.highest_value_invoice.date})` : 'No invoices'}
              icon={TrendingUp}
              tone="emerald"
              loading={loading}
            />
            <AnalyticsKpiCard
              title="Lowest Invoice"
              value={kpis?.lowest_value_invoice ? formatInr(kpis.lowest_value_invoice.amount) : '—'}
              subtitle={kpis?.lowest_value_invoice ? `${kpis.lowest_value_invoice.invoice_no} (${kpis.lowest_value_invoice.date})` : 'No invoices'}
              icon={FileText}
              tone="slate"
              loading={loading}
            />
          </>
        )}

        <AnalyticsKpiCard
          title="Avg Daily Invoices"
          value={formatNumber(kpis?.avg_daily_invoice_count.value, 2)}
          changePct={kpis?.avg_daily_invoice_count.change_pct}
          previousLabel={formatNumber(kpis?.avg_daily_invoice_count.previous, 2)}
          icon={FileText}
          tone="indigo"
          loading={loading}
        />
        <AnalyticsKpiCard
          title="New Cust. Invoices"
          value={formatNumber(kpis?.new_customer_invoice_count.value)}
          changePct={kpis?.new_customer_invoice_count.change_pct}
          previousLabel={formatNumber(kpis?.new_customer_invoice_count.previous)}
          icon={Users}
          tone="cyan"
          loading={loading}
        />
        <AnalyticsKpiCard
          title="Returning Cust. Invoices"
          value={formatNumber(kpis?.returning_customer_invoice_count.value)}
          changePct={kpis?.returning_customer_invoice_count.change_pct}
          previousLabel={formatNumber(kpis?.returning_customer_invoice_count.previous)}
          icon={UserCheck}
          tone="emerald"
          loading={loading}
        />
        <AnalyticsKpiCard
          title="Paid Invoices"
          value={formatNumber(kpis?.paid_invoices.value)}
          changePct={kpis?.paid_invoices.change_pct}
          previousLabel={formatNumber(kpis?.paid_invoices.previous)}
          icon={CheckCircle2}
          tone="emerald"
          loading={loading}
        />
        <AnalyticsKpiCard
          title="Partially Paid"
          value={formatNumber(kpis?.partially_paid_invoices.value)}
          changePct={kpis?.partially_paid_invoices.change_pct}
          previousLabel={formatNumber(kpis?.partially_paid_invoices.previous)}
          icon={Clock}
          tone="amber"
          loading={loading}
        />
        <AnalyticsKpiCard
          title="Unpaid Invoices"
          value={formatNumber(kpis?.unpaid_invoices.value)}
          changePct={kpis?.unpaid_invoices.change_pct}
          previousLabel={formatNumber(kpis?.unpaid_invoices.previous)}
          icon={AlertCircle}
          tone="slate"
          invertTrend
          loading={loading}
        />
        <AnalyticsKpiCard
          title="Overdue Invoices"
          value={formatNumber(kpis?.overdue_invoices.value)}
          changePct={kpis?.overdue_invoices.change_pct}
          previousLabel={formatNumber(kpis?.overdue_invoices.previous)}
          icon={AlertCircle}
          tone="rose"
          invertTrend
          loading={loading}
        />
      </div>
      )}

      {/* Charts & Breakdowns */}
      {showTrends && (
        <>
          <InvoiceTrendChart trends={trends} loading={loading} />

      {/* Salesperson & Branch Performance Tables */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {canSalesperson && (
          <Card className="border-slate-200/80 dark:border-slate-800">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-indigo-600" />
                Salesperson Invoice Performance
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {(trends?.salesperson_performance?.length ?? 0) === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">No salesperson performance rows found.</div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                    <tr>
                      <th className="px-3 py-2">Salesperson</th>
                      <th className="px-3 py-2 text-right">Invoices</th>
                      <th className="px-3 py-2 text-right">Returning</th>
                      {canFin && (
                        <>
                          <th className="px-3 py-2 text-right">Net Sales</th>
                          <th className="px-3 py-2 text-right">Collected</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {trends?.salesperson_performance.map((sp) => (
                      <tr key={sp.salesperson_name}>
                        <td className="px-3 py-2 font-semibold">{sp.salesperson_name}</td>
                        <td className="px-3 py-2 text-right">{sp.invoice_count}</td>
                        <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">{sp.returning_invoices}</td>
                        {canFin && (
                          <>
                            <td className="px-3 py-2 text-right font-semibold">{formatInr(sp.net_sales)}</td>
                            <td className="px-3 py-2 text-right">{formatInr(sp.collected)}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        )}

        {canBranch && (
          <Card className="border-slate-200/80 dark:border-slate-800">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Building2 className="h-4 w-4 text-emerald-600" />
                Branch-wise Invoice Performance
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {(trends?.branch_performance?.length ?? 0) === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">No branch performance rows found.</div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                    <tr>
                      <th className="px-3 py-2">Branch</th>
                      <th className="px-3 py-2 text-right">Invoices</th>
                      <th className="px-3 py-2 text-right">Returning</th>
                      {canFin && (
                        <>
                          <th className="px-3 py-2 text-right">Net Sales</th>
                          <th className="px-3 py-2 text-right">Outstanding</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {trends?.branch_performance.map((br) => (
                      <tr key={br.branch_name}>
                        <td className="px-3 py-2 font-semibold">{br.branch_name}</td>
                        <td className="px-3 py-2 text-right">{br.invoice_count}</td>
                        <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">{br.returning_invoices}</td>
                        {canFin && (
                          <>
                            <td className="px-3 py-2 text-right font-semibold">{formatInr(br.net_sales)}</td>
                            <td className="px-3 py-2 text-right text-amber-700 dark:text-amber-400">{formatInr(br.outstanding)}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        )}
      </div>
        </>
      )}

      {/* Payment Breakdown & Filtered Invoice Drill-Down Table */}
      {showPayments && (
      <Card className="border-slate-200/80 dark:border-slate-800">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-bold">Filtered Finalized Invoices &amp; Payment Status Drill-Down</CardTitle>
              <CardDescription className="text-xs">
                Server-filtered, sorted, and paginated invoice ledger aligned with accounting payment allocations.
              </CardDescription>
            </div>
            {canFin && paymentAnalysis?.summary?.collection_rate_pct !== undefined && paymentAnalysis.summary.collection_rate_pct !== null && (
              <Badge variant="outline" className="text-xs">
                Collection Efficiency: {formatPct(paymentAnalysis.summary.collection_rate_pct)}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-64 w-full" />
          ) : invoices.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">No finalized invoices match your filter criteria.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                  <tr>
                    <th className="px-3 py-2.5">
                      <button type="button" onClick={() => onSortChange('invoice_no')} className="inline-flex items-center gap-1">
                        Invoice # <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-3 py-2.5">
                      <button type="button" onClick={() => onSortChange('invoice_date')} className="inline-flex items-center gap-1">
                        Date <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-3 py-2.5">Customer</th>
                    <th className="px-3 py-2.5">Cohort</th>
                    <th className="px-3 py-2.5">Branch</th>
                    <th className="px-3 py-2.5">Payment Status</th>
                    {canFin && (
                      <>
                        <th className="px-3 py-2.5 text-right">Net Sales</th>
                        <th className="px-3 py-2.5 text-right">Tax</th>
                        <th className="px-3 py-2.5 text-right">
                          <button type="button" onClick={() => onSortChange('total_amount')} className="inline-flex items-center gap-1">
                            Total <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-3 py-2.5 text-right">Paid</th>
                        <th className="px-3 py-2.5 text-right">Due</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {invoices.map((inv) => (
                    <tr key={inv.invoice_id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <Link
                          to={`/invoices/${inv.invoice_id}`}
                          className="inline-flex items-center gap-1 font-mono font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          <span>{inv.invoice_no}</span>
                          <ExternalLink className="h-3 w-3 opacity-60" />
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px]">{inv.invoice_date}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {inv.customer_id ? (
                          <Link
                            to={`/analytics/customer-invoice/customer/${inv.customer_id}`}
                            className="font-medium text-slate-800 hover:text-indigo-600 hover:underline dark:text-slate-200"
                          >
                            {inv.customer_name}
                          </Link>
                        ) : (
                          <span>{inv.customer_name}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <Badge variant="outline" className="text-[10px]">
                          {inv.customer_cohort}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-500">{inv.branch_name}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${BUCKET_BADGE[inv.payment_bucket] || ''}`}>
                          {inv.payment_bucket}
                        </span>
                      </td>
                      {canFin && (
                        <>
                          <td className="px-3 py-2.5 text-right">{formatInr(inv.net_sales)}</td>
                          <td className="px-3 py-2.5 text-right text-slate-500">{formatInr(inv.tax_amount)}</td>
                          <td className="px-3 py-2.5 text-right font-semibold">{formatInr(inv.total_amount)}</td>
                          <td className="px-3 py-2.5 text-right text-emerald-700 dark:text-emerald-400">{formatInr(inv.paid_amount)}</td>
                          <td className="px-3 py-2.5 text-right font-semibold text-amber-700 dark:text-amber-400">{formatInr(inv.due_amount)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {meta && meta.last_page > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800">
              <span>
                Page {meta.current_page} of {meta.last_page} ({meta.total} invoices) — sorted by {sortBy} ({sortDir})
              </span>
              <div className="flex items-center gap-1.5">
                <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)} className="h-7 px-2">
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <Button type="button" variant="outline" size="sm" disabled={page >= meta.last_page} onClick={() => onPageChange(page + 1)} className="h-7 px-2">
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      )}
    </div>
  );
};
