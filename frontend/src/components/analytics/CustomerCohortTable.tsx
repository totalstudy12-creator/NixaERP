import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { CustomerCohortsResponse } from '../../types/analytics';
import { formatInr } from './analyticsFormatters';

interface CustomerCohortTableProps {
  data: CustomerCohortsResponse | null;
  loading: boolean;
}

const cellBg = (pct: number, offset: number): string => {
  if (offset === 0) return 'bg-slate-900 text-white dark:bg-indigo-600';
  if (pct >= 60) return 'bg-emerald-600 text-white';
  if (pct >= 40) return 'bg-emerald-500/80 text-white';
  if (pct >= 25) return 'bg-emerald-200 text-emerald-950 dark:bg-emerald-900/70 dark:text-emerald-100';
  if (pct >= 10) return 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200';
  if (pct > 0) return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
  return 'bg-slate-50 text-slate-400 dark:bg-slate-900/40 dark:text-slate-600';
};

export const CustomerCohortTable: React.FC<CustomerCohortTableProps> = ({ data, loading }) => {
  const cohorts = data?.cohorts ?? [];
  const maxOffset = data?.max_offset ?? 0;
  const offsets = Array.from({ length: maxOffset + 1 }, (_, i) => i);

  return (
    <Card className="border-slate-200/80 dark:border-slate-800">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-bold">First-Purchase Monthly Cohort Retention Matrix</CardTitle>
        <CardDescription className="text-xs">
          {data?.definition || 'Customers grouped by first qualifying invoice month; incomplete future months are excluded.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-56 w-full" />
        ) : cohorts.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No cohort data available for the selected date range.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-1 text-xs">
              <thead>
                <tr className="text-[11px] font-semibold uppercase text-slate-500">
                  <th className="px-2.5 py-2 text-left">Cohort</th>
                  <th className="px-2.5 py-2 text-right">Initial</th>
                  {offsets.map((offset) => (
                    <th key={offset} className="px-2 py-2 text-center">
                      {offset === 0 ? 'Month 0' : `M+${offset}`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cohorts.map((cohort) => {
                  const byOffset = new Map(cohort.periods.map((p) => [p.offset, p]));
                  return (
                    <tr key={cohort.cohort_month}>
                      <td className="whitespace-nowrap px-2.5 py-1.5 font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {cohort.cohort_month}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-right font-semibold text-slate-700 dark:text-slate-300">
                        {cohort.initial_count}
                      </td>
                      {offsets.map((offset) => {
                        const cell = byOffset.get(offset);
                        if (!cell) {
                          return (
                            <td key={offset} className="rounded-md bg-slate-50/40 px-2 py-1.5 text-center text-[10px] text-slate-300 dark:bg-slate-900/20 dark:text-slate-700">
                              —
                            </td>
                          );
                        }
                        return (
                          <td
                            key={offset}
                            title={`${cell.month}: ${cell.customers_count}/${cohort.initial_count} customers (${cell.retention_pct}%)${
                              cell.revenue !== undefined ? ` • Revenue: ${formatInr(cell.revenue)}` : ''
                            }`}
                            className={`rounded-md px-2 py-1.5 text-center font-semibold ${cellBg(cell.retention_pct, offset)}`}
                          >
                            <div>{cell.retention_pct.toFixed(0)}%</div>
                            <div className="text-[10px] opacity-80">({cell.customers_count})</div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
