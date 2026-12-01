import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Package, Repeat } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { RepeatPurchaseProductResponse } from '../../types/analytics';
import { formatInr, formatNumber, formatPct } from './analyticsFormatters';

interface RepeatPurchaseProductTableProps {
  data: RepeatPurchaseProductResponse | null;
  loading: boolean;
  page: number;
  onPageChange: (page: number) => void;
}

export const RepeatPurchaseProductTable: React.FC<RepeatPurchaseProductTableProps> = ({
  data,
  loading,
  page,
  onPageChange,
}) => {
  const canFin = data?.access?.can_view_financials ?? false;
  const products = data?.products ?? [];
  const categories = data?.categories ?? [];
  const relations = data?.customer_product_relations ?? [];
  const meta = data?.meta;

  return (
    <div className="space-y-5">
      {/* Category Repeat Purchase Summary */}
      <Card className="border-slate-200/80 dark:border-slate-800">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <Repeat className="h-4 w-4 text-emerald-600" />
            Category Repeat Purchase Intelligence
          </CardTitle>
          <CardDescription className="text-xs">
            Category repeat rate across electrical, hardware, tent, event supplies, and configured verticals.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-36 w-full" />
          ) : categories.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">No category repeat data found.</div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {categories.slice(0, 8).map((c) => (
                <div
                  key={c.category}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-slate-900 dark:text-white">{c.category}</span>
                    <Badge variant="secondary" className="text-[10px]">
                      {formatPct(c.repeat_purchase_rate_pct)} repeat
                    </Badge>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-1 text-[11px] text-slate-500">
                    <div>
                      <span className="block text-[10px]">Customers</span>
                      <strong className="text-slate-800 dark:text-slate-200">{c.unique_customers}</strong>
                    </div>
                    <div>
                      <span className="block text-[10px]">Repeat</span>
                      <strong className="text-emerald-700 dark:text-emerald-400">{c.repeat_customers}</strong>
                    </div>
                    <div>
                      <span className="block text-[10px]">Returning</span>
                      <strong className="text-indigo-700 dark:text-indigo-400">{c.returning_customers_buying}</strong>
                    </div>
                  </div>
                  {canFin && c.net_revenue !== undefined && (
                    <p className="mt-2 border-t border-slate-200/60 pt-1.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300">
                      Net Sales: {formatInr(c.net_revenue)}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Products Repeat Purchase Table */}
      <Card className="border-slate-200/80 dark:border-slate-800">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <Package className="h-4 w-4 text-indigo-600" />
            Most Frequently Repurchased Products
          </CardTitle>
          <CardDescription className="text-xs">
            Products ranked by repeat customer count, returning buyer adoption, and purchase interval.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-64 w-full" />
          ) : products.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">No product invoice items match the selected filters.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                  <tr>
                    <th className="px-3 py-2.5">Product</th>
                    <th className="px-3 py-2.5">Category / Brand</th>
                    <th className="px-3 py-2.5 text-right">Invoices</th>
                    <th className="px-3 py-2.5 text-right">Unique Buyers</th>
                    <th className="px-3 py-2.5 text-right">Repeat Buyers</th>
                    <th className="px-3 py-2.5 text-right">Returning Buyers</th>
                    <th className="px-3 py-2.5 text-right">Repeat Rate</th>
                    <th className="px-3 py-2.5 text-right">Avg Qty</th>
                    <th className="px-3 py-2.5 text-right">Avg Interval</th>
                    {canFin && (
                      <>
                        <th className="px-3 py-2.5 text-right">Net Revenue</th>
                        <th className="px-3 py-2.5 text-right">Returning Rev</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {products.map((p) => (
                    <tr key={p.product_id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900 dark:text-white">{p.product_name}</div>
                        {p.sku && <div className="font-mono text-[10px] text-slate-400">{p.sku}</div>}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                        <div>{p.category || 'Uncategorized'}</div>
                        {p.brand && <div className="text-[10px] text-slate-400">{p.brand}</div>}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold">{formatNumber(p.invoice_count)}</td>
                      <td className="px-3 py-2.5 text-right">{formatNumber(p.unique_customers)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatNumber(p.repeat_customers)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-indigo-700 dark:text-indigo-400">
                        {formatNumber(p.returning_customers_buying)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold">{formatPct(p.repeat_purchase_rate_pct)}</td>
                      <td className="px-3 py-2.5 text-right">
                        {formatNumber(p.avg_qty_per_purchase, 2)} {p.unit}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {p.avg_days_between_purchases !== null && p.avg_days_between_purchases !== undefined
                          ? `${p.avg_days_between_purchases}d`
                          : '—'}
                      </td>
                      {canFin && (
                        <>
                          <td className="px-3 py-2.5 text-right font-semibold">{formatInr(p.net_revenue)}</td>
                          <td className="px-3 py-2.5 text-right text-emerald-700 dark:text-emerald-400">
                            {formatInr(p.returning_customer_revenue)}
                          </td>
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
                Page {meta.current_page} of {meta.last_page} ({meta.total} products)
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

      {/* Customer-Product Repeat Relationships */}
      {relations.length > 0 && (
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">Customer–Product Repeat Purchase Relationships</CardTitle>
            <CardDescription className="text-xs">Recorded repeat pairings from finalized invoice line items</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <tr>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Product</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2 text-right">Repeat Orders</th>
                  <th className="px-3 py-2 text-right">Total Qty</th>
                  <th className="px-3 py-2">Last Purchased</th>
                  {canFin && <th className="px-3 py-2 text-right">Net Spend</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {relations.slice(0, 20).map((rel) => (
                  <tr key={`${rel.customer_id}-${rel.product_id}`}>
                    <td className="px-3 py-2">
                      <Link
                        to={`/analytics/customer-invoice/customer/${rel.customer_id}`}
                        className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        {rel.customer_name}
                      </Link>
                    </td>
                    <td className="px-3 py-2 font-medium">{rel.product_name}</td>
                    <td className="px-3 py-2 text-slate-500">{rel.category}</td>
                    <td className="px-3 py-2 text-right font-semibold">{rel.purchase_count}</td>
                    <td className="px-3 py-2 text-right">{formatNumber(rel.total_qty, 2)}</td>
                    <td className="px-3 py-2 font-mono text-[11px]">{rel.last_purchased}</td>
                    {canFin && <td className="px-3 py-2 text-right font-semibold">{formatInr(rel.net_revenue)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
};
