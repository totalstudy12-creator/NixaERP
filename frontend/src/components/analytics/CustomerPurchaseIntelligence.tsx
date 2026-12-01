import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CreditCard,
  DollarSign,
  ExternalLink,
  FileText,
  Layers,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Repeat,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import apiClient from '../../api';
import { CustomerPurchaseIntelligenceResponse } from '../../types/analytics';
import { AnalyticsKpiCard } from './AnalyticsKpiCard';
import { formatInr, formatNumber } from './analyticsFormatters';

export const CustomerPurchaseIntelligence: React.FC = () => {
  const { customerId } = useParams<{ customerId: string }>();
  const [data, setData] = useState<CustomerPurchaseIntelligenceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    if (!customerId) return;
    setLoading(true);
    setError(null);
    try {
      const res: any = await apiClient.getCustomerPurchaseIntelligence(Number(customerId));
      setData(res?.data ?? null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load customer purchase intelligence.');
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="space-y-4 p-4 sm:p-6">
        <Skeleton className="h-20 w-full rounded-2xl" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <Skeleton key={idx} className="h-28 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6">
        <Card className="border-rose-200 bg-rose-50/40 dark:border-rose-900 dark:bg-rose-950/20">
          <CardContent className="flex flex-col items-start gap-3 p-6">
            <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">
              {error || 'Customer purchase intelligence could not be loaded.'}
            </p>
            <div className="flex gap-2">
              <Link to="/analytics/customer-invoice">
                <Button variant="outline" size="sm" className="gap-1.5 text-xs">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Analytics
                </Button>
              </Link>
              <Button size="sm" onClick={() => void loadData()} className="gap-1.5 text-xs">
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { customer, overview, purchase_timeline, behaviour, access } = data;
  const canFin = access.can_view_financials;

  return (
    <div className="space-y-6 p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/analytics/customer-invoice"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Customer &amp; Invoice Analytics
            </Link>
            <Badge variant="outline" className="text-xs font-semibold">
              {overview.segment}
            </Badge>
            {customer.type && (
              <Badge variant="secondary" className="text-xs capitalize">
                {customer.type}
              </Badge>
            )}
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">{customer.name}</h1>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            {customer.phone && (
              <span className="inline-flex items-center gap-1 font-mono">
                <Phone className="h-3.5 w-3.5" />
                {customer.phone}
              </span>
            )}
            {(customer.billing_city || customer.billing_state) && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {[customer.billing_city, customer.billing_state].filter(Boolean).join(', ')}
              </span>
            )}
            {customer.gst_number && <span className="font-mono">GSTIN: {customer.gst_number}</span>}
          </div>
          <p className="text-[11px] text-slate-500">{overview.segment_reason}</p>
        </div>

        <div className="flex items-center gap-2">
          <Link to={`/customers/${customer.id}/ledger`}>
            <Button variant="outline" size="sm" className="gap-1.5 text-xs">
              <FileText className="h-3.5 w-3.5" />
              Customer Ledger
            </Button>
          </Link>
          <Button variant="outline" size="sm" onClick={() => void loadData()} className="gap-1.5 text-xs">
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Customer Overview KPIs */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        <AnalyticsKpiCard
          title="Lifetime Invoices"
          value={formatNumber(overview.total_lifetime_invoices)}
          subtitle={`Freq: ${overview.purchase_frequency_monthly}/mo`}
          icon={FileText}
          tone="indigo"
        />
        <AnalyticsKpiCard
          title="First Purchase"
          value={overview.first_purchase || '—'}
          subtitle={`Last: ${overview.last_purchase || '—'}`}
          icon={Calendar}
          tone="cyan"
        />
        <AnalyticsKpiCard
          title="Avg Purchase Interval"
          value={overview.avg_purchase_interval_days !== null && overview.avg_purchase_interval_days !== undefined ? `${overview.avg_purchase_interval_days} days` : '—'}
          subtitle={overview.days_since_last_purchase !== null && overview.days_since_last_purchase !== undefined ? `${overview.days_since_last_purchase}d since last order` : undefined}
          icon={Repeat}
          tone="indigo"
        />
        {canFin && (
          <>
            <AnalyticsKpiCard
              title="Lifetime Net Sales (CLV)"
              value={formatInr(overview.customer_lifetime_value)}
              subtitle={`Gross: ${formatInr(overview.total_lifetime_gross)}`}
              icon={DollarSign}
              tone="emerald"
            />
            <AnalyticsKpiCard
              title="Total Payments"
              value={formatInr(overview.total_payments)}
              subtitle={`Returns deducted: ${formatInr(overview.sales_returns_total)}`}
              icon={CreditCard}
              tone="cyan"
            />
            <AnalyticsKpiCard
              title="Actual Outstanding"
              value={formatInr(overview.actual_outstanding_balance)}
              subtitle="Canonical ledger balance"
              icon={DollarSign}
              tone="amber"
            />
            <AnalyticsKpiCard
              title="Avg Invoice Value"
              value={formatInr(overview.average_invoice_value)}
              subtitle={
                overview.highest_value_invoice
                  ? `Max: ${formatInr(overview.highest_value_invoice.amount)} | Min: ${formatInr(overview.lowest_value_invoice?.amount)}`
                  : undefined
              }
              icon={TrendingUp}
              tone="indigo"
            />
          </>
        )}
      </div>

      {/* Purchase Behaviour Charts & Top Products / Categories */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Monthly Purchase Trends */}
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">Monthly Purchase Trends</CardTitle>
            <CardDescription className="text-xs">Actual finalized purchase history over time</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {behaviour.monthly_trends.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">No monthly purchase history.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={behaviour.monthly_trends}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: unknown, name: unknown) => (String(name).includes('Sales') ? formatInr(Number(val)) : String(val ?? ''))} />
                  <Line
                    type="monotone"
                    dataKey={canFin ? 'net_sales' : 'invoice_count'}
                    name={canFin ? 'Net Sales' : 'Invoices'}
                    stroke="#6366f1"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Seasonal Buying Patterns */}
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">Seasonal Buying Patterns (By Calendar Month)</CardTitle>
            <CardDescription className="text-xs">Aggregated invoice activity across calendar months</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {behaviour.seasonal_months.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">No seasonal pattern data yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={behaviour.seasonal_months}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                  <XAxis dataKey="month_name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: unknown, name: unknown) => (String(name).includes('Sales') ? formatInr(Number(val)) : String(val ?? ''))} />
                  <Bar
                    dataKey={canFin ? 'net_sales' : 'invoice_count'}
                    name={canFin ? 'Net Sales' : 'Invoices'}
                    fill="#10b981"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Most Frequently Purchased Products */}
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Package className="h-4 w-4 text-indigo-600" />
              Most Frequently Purchased Products
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {behaviour.top_products.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">No invoice item history recorded.</div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2">Category</th>
                    <th className="px-3 py-2 text-right">Orders</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    {canFin && <th className="px-3 py-2 text-right">Spent</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {behaviour.top_products.map((p) => (
                    <tr key={p.product_id}>
                      <td className="px-3 py-2 font-medium">{p.product_name}</td>
                      <td className="px-3 py-2 text-slate-500">{p.category || '—'}</td>
                      <td className="px-3 py-2 text-right font-semibold">{p.purchase_count}</td>
                      <td className="px-3 py-2 text-right">{formatNumber(p.total_qty, 2)}</td>
                      {canFin && <td className="px-3 py-2 text-right font-semibold">{formatInr(p.total_spent)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        {/* Most Purchased Categories */}
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Layers className="h-4 w-4 text-emerald-600" />
              Most Purchased Categories
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {behaviour.top_categories.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">No category data recorded.</div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                  <tr>
                    <th className="px-3 py-2">Category / Brand</th>
                    <th className="px-3 py-2 text-right">Invoices</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    {canFin && <th className="px-3 py-2 text-right">Total Spent</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {behaviour.top_categories.map((c) => (
                    <tr key={c.category}>
                      <td className="px-3 py-2 font-medium">{c.category}</td>
                      <td className="px-3 py-2 text-right font-semibold">{c.purchase_count}</td>
                      <td className="px-3 py-2 text-right">{formatNumber(c.total_qty, 2)}</td>
                      {canFin && <td className="px-3 py-2 text-right font-semibold">{formatInr(c.total_spent)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Purchase Timeline */}
      <Card className="border-slate-200/80 dark:border-slate-800">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold">Qualifying Purchase Timeline</CardTitle>
          <CardDescription className="text-xs">
            All finalized sales invoices with product line items and links to invoice detail.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {purchase_timeline.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">No qualifying sales invoices recorded for this customer.</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <tr>
                  <th className="px-3 py-2.5">Invoice #</th>
                  <th className="px-3 py-2.5">Invoice Date</th>
                  <th className="px-3 py-2.5">Products</th>
                  {canFin && (
                    <>
                      <th className="px-3 py-2.5 text-right">Invoice Total</th>
                      <th className="px-3 py-2.5 text-right">Paid</th>
                      <th className="px-3 py-2.5 text-right">Due</th>
                    </>
                  )}
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {purchase_timeline.map((inv) => {
                  const isExpanded = expandedInvoiceId === inv.invoice_id;
                  return (
                    <React.Fragment key={inv.invoice_id}>
                      <tr className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                        <td className="px-3 py-2.5 font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                          <Link to={inv.detail_url} className="hover:underline">
                            {inv.invoice_no}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px]">{inv.invoice_date}</td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => setExpandedInvoiceId(isExpanded ? null : inv.invoice_id)}
                            className="text-left text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            {inv.item_count} item(s) — {isExpanded ? 'Hide items' : 'View items'}
                          </button>
                        </td>
                        {canFin && (
                          <>
                            <td className="px-3 py-2.5 text-right font-semibold">{formatInr(inv.invoice_total)}</td>
                            <td className="px-3 py-2.5 text-right text-emerald-700 dark:text-emerald-400">{formatInr(inv.paid_amount)}</td>
                            <td className="px-3 py-2.5 text-right text-amber-700 dark:text-amber-400">{formatInr(inv.due_amount)}</td>
                          </>
                        )}
                        <td className="px-3 py-2.5">
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {inv.payment_bucket} ({inv.status})
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Link to={inv.detail_url} className="inline-flex items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-400">
                            Open <ExternalLink className="h-3 w-3" />
                          </Link>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-50/70 dark:bg-slate-800/30">
                          <td colSpan={canFin ? 8 : 5} className="px-4 py-3">
                            <div className="space-y-1">
                              {inv.items.map((item, idx) => (
                                <div key={idx} className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                                  <span>
                                    <strong>{item.product_name}</strong>
                                    {item.sku ? ` (${item.sku})` : ''} — {item.quantity} {item.unit}
                                  </span>
                                  {canFin && (
                                    <span className="font-mono">
                                      {formatInr(item.unit_price, 2)} × {item.quantity} = <strong>{formatInr(item.total, 2)}</strong>
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
