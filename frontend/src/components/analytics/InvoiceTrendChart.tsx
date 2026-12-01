import React from 'react';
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
import { Skeleton } from '@/components/ui/skeleton';
import { InvoiceTrendsResponse } from '../../types/analytics';
import { formatInr } from './analyticsFormatters';

interface InvoiceTrendChartProps {
  trends: InvoiceTrendsResponse | null;
  loading: boolean;
}

export const InvoiceTrendChart: React.FC<InvoiceTrendChartProps> = ({ trends, loading }) => {
  const canFin = trends?.access?.can_view_financials ?? false;
  const series = trends?.series ?? [];
  const distribution = trends?.value_distribution ?? [];
  const categories = trends?.category_contribution ?? [];

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* 1. Invoice Count & New vs Returning */}
      <Card className="border-slate-200/80 dark:border-slate-800">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold">Invoice Count &amp; New vs Returning Invoices</CardTitle>
          <CardDescription className="text-xs">Finalized invoice volume split by buyer cohort</CardDescription>
        </CardHeader>
        <CardContent className="h-72">
          {loading ? (
            <Skeleton className="h-full w-full" />
          ) : series.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-slate-400">No invoice trend data found.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={series}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="returning_invoices" name="Returning Cust. Invoices" stackId="inv" fill="#10b981" />
                <Bar dataKey="new_invoices" name="New Cust. Invoices" stackId="inv" fill="#0ea5e9" />
                <Bar dataKey="walk_in_invoices" name="Walk-in Invoices" stackId="inv" fill="#94a3b8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* 2. Sales Value vs Cash Collections Over Time */}
      {canFin && (
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">Net Sales, Gross Invoice Value &amp; Collections</CardTitle>
            <CardDescription className="text-xs">Distinguishes billed invoice totals, GST-exclusive net sales, and cash collections</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : series.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">No financial trend data available.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: unknown) => formatInr(Number(val))} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="gross_value" name="Gross Invoice Value" fill="#cbd5e1" stroke="#64748b" fillOpacity={0.3} />
                  <Line type="monotone" dataKey="net_sales" name="Net Sales (Excl. GST)" stroke="#6366f1" strokeWidth={2.5} />
                  <Line type="monotone" dataKey="collections" name="Cash Collections" stroke="#10b981" strokeWidth={2.5} />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      )}

      {/* 3. Average Invoice Value Trend */}
      {canFin && (
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">Average Invoice Value Trend</CardTitle>
            <CardDescription className="text-xs">Average net sales per finalized invoice</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : series.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">No data available.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: unknown) => formatInr(Number(val))} />
                  <Line type="monotone" dataKey="avg_invoice_value" name="Avg Invoice Value" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      )}

      {/* 4. Invoice Value Distribution */}
      <Card className="border-slate-200/80 dark:border-slate-800">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold">Invoice Value Distribution (Ticket Size)</CardTitle>
          <CardDescription className="text-xs">Count of finalized invoices across INR ticket brackets</CardDescription>
        </CardHeader>
        <CardContent className="h-64">
          {loading ? (
            <Skeleton className="h-full w-full" />
          ) : distribution.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-slate-400">No distribution data available.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distribution}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                <XAxis dataKey="range" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" name="Invoices" fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* 5. Category Contribution */}
      {categories.length > 0 && (
        <Card className="border-slate-200/80 dark:border-slate-800 lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">Product / Category Invoice Contribution</CardTitle>
            <CardDescription className="text-xs">Invoice participation and net sales contribution by product category/brand</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categories} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="category" width={120} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val: unknown, name: unknown) => (String(name).includes('Sales') ? formatInr(Number(val)) : String(val ?? ''))} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="invoice_count" name="Invoices" fill="#0ea5e9" radius={[0, 4, 4, 0]} />
                {canFin && <Bar dataKey="net_sales" name="Net Sales (INR)" fill="#10b981" radius={[0, 4, 4, 0]} />}
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}
    </div>
  );
};
