import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpDown, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { AnalyticsAccessFlags, CustomerPurchaseHistoryRow, PaginationMeta } from '../../types/analytics';
import { formatInr, formatNumber } from './analyticsFormatters';

interface CustomerPurchaseHistoryProps {
  rows: CustomerPurchaseHistoryRow[];
  meta: PaginationMeta | null;
  access: AnalyticsAccessFlags | null;
  loading: boolean;
  page: number;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  onPageChange: (page: number) => void;
  onSortChange: (col: string) => void;
}

export const CustomerPurchaseHistory: React.FC<CustomerPurchaseHistoryProps> = ({
  rows,
  meta,
  access,
  loading,
  page,
  sortBy,
  sortDir,
  onPageChange,
  onSortChange,
}) => {
  const canFin = access?.can_view_financials ?? false;

  const SortHeader: React.FC<{ col: string; label: string; align?: 'left' | 'right' }> = ({ col, label, align = 'left' }) => (
    <th className={`px-3 py-2.5 whitespace-nowrap ${align === 'right' ? 'text-right' : 'text-left'}`}>
      <button
        type="button"
        onClick={() => onSortChange(col)}
        className={`inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white ${
          sortBy === col ? 'text-indigo-600 dark:text-indigo-400' : ''
        }`}
      >
        <span>{label}</span>
        <ArrowUpDown className="h-3 w-3" />
        {sortBy === col && <span className="text-[9px] uppercase">{sortDir}</span>}
      </button>
    </th>
  );

  return (
    <Card className="border-slate-200/80 dark:border-slate-800">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-bold">Customer Purchase History &amp; Lifecycle Ledger</CardTitle>
        <CardDescription className="text-xs">
          Click any customer name to open their full Customer 360 Purchase Intelligence view.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-72 w-full" />
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No customer purchase records match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <tr>
                  <SortHeader col="customer_name" label="Customer Name" />
                  <th className="px-3 py-2.5 whitespace-nowrap">Mobile</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Type</th>
                  <SortHeader col="first_invoice_date" label="First Invoice" />
                  <SortHeader col="latest_invoice_date" label="Latest Invoice" />
                  <SortHeader col="total_invoices" label="Invoices" align="right" />
                  {canFin && (
                    <>
                      <SortHeader col="total_purchase_amount" label="Purchase (Net)" align="right" />
                      <SortHeader col="total_payments" label="Payments" align="right" />
                      <SortHeader col="outstanding_balance" label="Outstanding" align="right" />
                      <SortHeader col="average_invoice_value" label="Avg Invoice" align="right" />
                    </>
                  )}
                  <SortHeader col="avg_days_between_purchases" label="Avg Gap" align="right" />
                  <SortHeader col="days_since_last_purchase" label="Since Last" align="right" />
                  <th className="px-3 py-2.5 whitespace-nowrap">Classification</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Salesperson</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r) => (
                  <tr key={r.customer_id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <Link
                        to={`/analytics/customer-invoice/customer/${r.customer_id}`}
                        className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        <span>{r.customer_name}</span>
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {r.mobile_number || '—'}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap capitalize text-slate-600 dark:text-slate-300">
                      {r.customer_type || 'customer'}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px]">{r.first_invoice_date}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px]">{r.latest_invoice_date}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right font-semibold">
                      {formatNumber(r.total_invoices)}
                    </td>
                    {canFin && (
                      <>
                        <td className="px-3 py-2.5 whitespace-nowrap text-right font-semibold text-slate-900 dark:text-white">
                          {formatInr(r.total_purchase_amount)}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-right text-emerald-700 dark:text-emerald-400">
                          {formatInr(r.total_payments)}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-right font-semibold text-amber-700 dark:text-amber-400">
                          {formatInr(r.outstanding_balance)}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-right">
                          {formatInr(r.average_invoice_value)}
                        </td>
                      </>
                    )}
                    <td className="px-3 py-2.5 whitespace-nowrap text-right text-slate-600 dark:text-slate-300">
                      {r.avg_days_between_purchases !== null && r.avg_days_between_purchases !== undefined
                        ? `${r.avg_days_between_purchases}d`
                        : '—'}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right font-semibold">
                      {r.days_since_last_purchase}d
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <Badge variant="outline" className="text-[10px]" title={r.classification_reason}>
                        {r.customer_classification}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                      {r.assigned_salesperson}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {meta && meta.last_page > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800">
            <span>
              Showing page {meta.current_page} of {meta.last_page} ({meta.total} customers)
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => onPageChange(page - 1)}
                className="h-7 px-2"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= meta.last_page}
                onClick={() => onPageChange(page + 1)}
                className="h-7 px-2"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
