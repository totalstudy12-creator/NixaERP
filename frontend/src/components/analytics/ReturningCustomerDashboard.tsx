import React from 'react';
import {
  Activity,
  BarChart3,
  CalendarClock,
  Clock,
  DollarSign,
  Percent,
  Repeat,
  TrendingUp,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { CustomerOverviewResponse, ReturningCustomerResponse } from '../../types/analytics';
import { AnalyticsKpiCard } from './AnalyticsKpiCard';
import { formatInr, formatNumber, formatPct } from './analyticsFormatters';

interface ReturningCustomerDashboardProps {
  overview: CustomerOverviewResponse | null;
  returningData: ReturningCustomerResponse | null;
  loading: boolean;
  onDrillDownCohort?: (cohortType: 'new' | 'returning') => void;
}

export const ReturningCustomerDashboard: React.FC<ReturningCustomerDashboardProps> = ({
  overview,
  returningData,
  loading,
  onDrillDownCohort,
}) => {
  const kpis = overview?.kpis;
  const canFin = overview?.access?.can_view_financials ?? returningData?.access?.can_view_financials ?? false;
  const series = returningData?.series ?? [];
  const summary = returningData?.summary;

  return (
    <div className="space-y-6">
      {/* Period & Basis Banner */}
      {overview?.period && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-[11px]">
              {overview.period.from} → {overview.period.to} ({overview.period.days}d)
            </Badge>
            <span className="text-slate-400">compared to</span>
            <Badge variant="secondary" className="font-mono text-[11px]">
              {overview.period.prev_from} → {overview.period.prev_to}
            </Badge>
            <span className="text-[11px] text-slate-500">
              • Inactivity: {overview.period.inactivity_days}d | Lost: {overview.period.lost_days}d
            </span>
          </div>
          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            {overview.period.amount_basis}
          </span>
        </div>
      )}

      {/* 14 Returning Customer Overview KPI Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        <AnalyticsKpiCard
          title="Unique Customers"
          value={formatNumber(kpis?.total_unique_customers.value)}
          changePct={kpis?.total_unique_customers.change_pct}
          previousLabel={formatNumber(kpis?.total_unique_customers.previous)}
          subtitle={kpis?.walk_in_invoice_count ? `Excludes ${kpis.walk_in_invoice_count} walk-in invoices` : 'Registered ERP customers'}
          icon={Users}
          tone="indigo"
          loading={loading}
        />
        <div
          onClick={() => onDrillDownCohort?.('new')}
          className={onDrillDownCohort ? 'cursor-pointer' : undefined}
          title="Click to inspect New Customers"
        >
          <AnalyticsKpiCard
            title="New Customers"
            value={formatNumber(kpis?.new_customers.value)}
            changePct={kpis?.new_customers.change_pct}
            previousLabel={formatNumber(kpis?.new_customers.previous)}
            icon={UserPlus}
            tone="cyan"
            loading={loading}
          />
        </div>
        <div
          onClick={() => onDrillDownCohort?.('returning')}
          className={onDrillDownCohort ? 'cursor-pointer' : undefined}
          title="Click to inspect Returning Customers"
        >
          <AnalyticsKpiCard
            title="Returning Customers"
            value={formatNumber(kpis?.returning_customers.value)}
            changePct={kpis?.returning_customers.change_pct}
            previousLabel={formatNumber(kpis?.returning_customers.previous)}
            icon={UserCheck}
            tone="emerald"
            loading={loading}
          />
        </div>
        <AnalyticsKpiCard
          title="Repeat Purchasers"
          value={formatNumber(kpis?.repeat_purchasers.value)}
          changePct={kpis?.repeat_purchasers.change_pct}
          previousLabel={formatNumber(kpis?.repeat_purchasers.previous)}
          subtitle=">= 2 finalized invoices"
          icon={Repeat}
          tone="indigo"
          loading={loading}
        />
        <AnalyticsKpiCard
          title="One-Time (No Repeat)"
          value={formatNumber(kpis?.no_repeat_customers.value)}
          changePct={kpis?.no_repeat_customers.change_pct}
          previousLabel={formatNumber(kpis?.no_repeat_customers.previous)}
          subtitle="Exactly 1 invoice in history"
          icon={UserMinus}
          tone="amber"
          invertTrend
          loading={loading}
        />
        <AnalyticsKpiCard
          title="Active Customers"
          value={formatNumber(kpis?.active_customers.value)}
          changePct={kpis?.active_customers.change_pct}
          previousLabel={formatNumber(kpis?.active_customers.previous)}
          icon={Activity}
          tone="emerald"
          loading={loading}
        />
        <AnalyticsKpiCard
          title="Inactive Customers"
          value={formatNumber(kpis?.inactive_customers.value)}
          changePct={kpis?.inactive_customers.change_pct}
          previousLabel={formatNumber(kpis?.inactive_customers.previous)}
          icon={Clock}
          tone="amber"
          invertTrend
          loading={loading}
        />
        <AnalyticsKpiCard
          title="Lost / Lapsed"
          value={formatNumber(kpis?.lost_customers.value)}
          changePct={kpis?.lost_customers.change_pct}
          previousLabel={formatNumber(kpis?.lost_customers.previous)}
          icon={UserX}
          tone="rose"
          invertTrend
          loading={loading}
        />
        <AnalyticsKpiCard
          title="Avg Purchase Frequency"
          value={`${formatNumber(kpis?.avg_purchase_frequency.value, 2)}x`}
          changePct={kpis?.avg_purchase_frequency.change_pct}
          previousLabel={`${formatNumber(kpis?.avg_purchase_frequency.previous, 2)}x`}
          subtitle="Invoices per unique customer"
          icon={BarChart3}
          tone="indigo"
          loading={loading}
        />
        <AnalyticsKpiCard
          title="Avg Days Between Orders"
          value={`${formatNumber(kpis?.avg_days_between_purchases.value, 1)}d`}
          changePct={kpis?.avg_days_between_purchases.change_pct}
          previousLabel={`${formatNumber(kpis?.avg_days_between_purchases.previous, 1)}d`}
          subtitle="Across repeat purchasers"
          icon={CalendarClock}
          tone="cyan"
          invertTrend
          loading={loading}
        />

        {canFin && (
          <>
            <AnalyticsKpiCard
              title="Returning Cust. Revenue"
              value={formatInr(kpis?.returning_customer_revenue?.value)}
              changePct={kpis?.returning_customer_revenue?.change_pct}
              previousLabel={formatInr(kpis?.returning_customer_revenue?.previous)}
              subtitle="Net sales (excl. GST & returns)"
              icon={DollarSign}
              tone="emerald"
              loading={loading}
            />
            <AnalyticsKpiCard
              title="New Cust. Revenue"
              value={formatInr(kpis?.new_customer_revenue?.value)}
              changePct={kpis?.new_customer_revenue?.change_pct}
              previousLabel={formatInr(kpis?.new_customer_revenue?.previous)}
              subtitle="Net sales (excl. GST & returns)"
              icon={TrendingUp}
              tone="cyan"
              loading={loading}
            />
            <AnalyticsKpiCard
              title="Avg Invoice Value"
              value={formatInr(kpis?.avg_invoice_value?.value)}
              changePct={kpis?.avg_invoice_value?.change_pct}
              previousLabel={formatInr(kpis?.avg_invoice_value?.previous)}
              subtitle="Net sales / finalized invoices"
              icon={DollarSign}
              tone="indigo"
              loading={loading}
            />
            <AnalyticsKpiCard
              title="Returning Revenue %"
              value={formatPct(kpis?.returning_revenue_pct?.value)}
              changePct={kpis?.returning_revenue_pct?.change_pct}
              previousLabel={formatPct(kpis?.returning_revenue_pct?.previous)}
              subtitle="Share of identified sales"
              icon={Percent}
              tone="emerald"
              loading={loading}
            />
          </>
        )}
      </div>

      {/* Returning Customer Revenue Summary Strip */}
      {canFin && summary && (
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm font-bold">Returning Customer Revenue Breakdown</CardTitle>
                <CardDescription className="text-xs">{summary.amount_basis}</CardDescription>
              </div>
              {summary.sales_returns_deducted !== undefined && summary.sales_returns_deducted > 0 && (
                <Badge variant="outline" className="text-xs text-rose-600 dark:text-rose-400">
                  Returns & Credit Notes Deducted: {formatInr(summary.sales_returns_deducted)}
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">Total Net Revenue</p>
              <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">{formatInr(summary.total_net_revenue)}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">Gross Invoice Value</p>
              <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">{formatInr(summary.total_gross_invoice_value)}</p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/30">
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400">Repeat Cust. Revenue</p>
              <p className="mt-1 text-base font-bold text-emerald-900 dark:text-emerald-200">{formatInr(summary.repeat_customer_revenue)}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">Avg Revenue / Customer</p>
              <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">{formatInr(summary.avg_revenue_per_customer)}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">Total Finalized Invoices</p>
              <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">{formatNumber(summary.total_invoice_count)}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">Avg Invoices / Customer</p>
              <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">{formatNumber(summary.avg_invoices_per_customer, 2)}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 6 Returning Customer Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Chart 1: New vs Returning Customer Revenue */}
        {canFin && (
          <Card className="border-slate-200/80 dark:border-slate-800">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold">1. New vs Returning Customer Revenue</CardTitle>
              <CardDescription className="text-xs">GST-exclusive net sales contribution by period</CardDescription>
            </CardHeader>
            <CardContent className="h-72">
              {loading ? (
                <Skeleton className="h-full w-full" />
              ) : series.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">No finalized invoice data in selected period.</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={series}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                    <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val: unknown) => formatInr(Number(val))} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="returning_revenue" name="Returning Revenue" stackId="rev" fill="#10b981" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="new_revenue" name="New Revenue" stackId="rev" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        )}

        {/* Chart 2: Returning Customer Percentage Over Time */}
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">2. Returning Customer % Over Time</CardTitle>
            <CardDescription className="text-xs">Share of active buyers & revenue from returning accounts</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : series.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">No trend data available.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip formatter={(val: unknown) => `${Number(val).toFixed(1)}%`} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="returning_customer_pct" name="Returning Buyers %" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
                  {canFin && (
                    <Line type="monotone" dataKey="returning_revenue_pct" name="Returning Revenue %" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} />
                  )}
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Chart 3: Repeat Purchase Trends */}
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">3. Repeat Purchase Trends</CardTitle>
            <CardDescription className="text-xs">Repeat buyers vs total active identified customers</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : series.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">No repeat purchase records found.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="total_customers" name="Total Unique Buyers" stroke="#64748b" fill="#cbd5e1" fillOpacity={0.35} />
                  <Area type="monotone" dataKey="repeat_customers" name="Repeat Purchasers" stroke="#6366f1" fill="#6366f1" fillOpacity={0.25} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Chart 4: Customer Acquisition Trends */}
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">4. Customer Acquisition vs Returning Buyers</CardTitle>
            <CardDescription className="text-xs">First-time buyers vs returning buyers per period</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : series.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">No acquisition data available.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="new_customers" name="New Customers" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="returning_customers" name="Returning Customers" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Chart 5: Average Invoice Value Trend */}
        {canFin && (
          <Card className="border-slate-200/80 dark:border-slate-800">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold">5. Average Invoice Value Trend</CardTitle>
              <CardDescription className="text-xs">Net sales per finalized invoice over time</CardDescription>
            </CardHeader>
            <CardContent className="h-72">
              {loading ? (
                <Skeleton className="h-full w-full" />
              ) : series.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">No invoice data available.</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={series}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                    <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val: unknown) => formatInr(Number(val))} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="avg_invoice_value" name="Avg Invoice Value" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        )}

        {/* Chart 6: Repeat Purchase Frequency */}
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">6. Repeat Purchase Frequency & Invoice Volume</CardTitle>
            <CardDescription className="text-xs">Invoices per active customer alongside total invoice count</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : series.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">No frequency data available.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} allowDecimals={false} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar yAxisId="left" dataKey="invoice_count" name="Finalized Invoices" fill="#6366f1" radius={[4, 4, 0, 0]} />
                  <Line yAxisId="right" type="monotone" dataKey="repeat_purchase_frequency" name="Invoices / Customer" stroke="#ec4899" strokeWidth={2.5} />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
