import React from 'react';
import { Activity, Repeat, UserCheck, UserX } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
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
import { CustomerRetentionResponse } from '../../types/analytics';
import { AnalyticsKpiCard } from './AnalyticsKpiCard';
import { formatNumber, formatPct } from './analyticsFormatters';

interface CustomerRetentionChartProps {
  data: CustomerRetentionResponse | null;
  loading: boolean;
}

export const CustomerRetentionChart: React.FC<CustomerRetentionChartProps> = ({ data, loading }) => {
  const summary = data?.summary;
  const series = data?.monthly_series ?? [];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <AnalyticsKpiCard
          title="Identified Customers"
          value={formatNumber(summary?.total_identified_customers)}
          subtitle="All-time up to period end"
          icon={UserCheck}
          tone="indigo"
          loading={loading}
        />
        <AnalyticsKpiCard
          title="Active Within Window"
          value={formatNumber(summary?.active_customers)}
          subtitle={`Last purchase <= ${summary?.inactivity_threshold_days ?? 60} days`}
          icon={Activity}
          tone="emerald"
          loading={loading}
        />
        <AnalyticsKpiCard
          title="Lapsed / Churn Risk"
          value={formatNumber(summary?.lapsed_customers)}
          subtitle={summary?.churn_lapse_rate !== null && summary?.churn_lapse_rate !== undefined ? `${summary.churn_lapse_rate}% lapse rate` : 'No baseline'}
          icon={UserX}
          tone="rose"
          loading={loading}
        />
        <AnalyticsKpiCard
          title="Overall Repeat Rate"
          value={formatPct(summary?.overall_repeat_rate)}
          subtitle="Customers with >= 2 invoices"
          icon={Repeat}
          tone="cyan"
          loading={loading}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">Monthly Acquisition vs Repeat Customers</CardTitle>
            <CardDescription className="text-xs">New acquisitions, returning buyers, and repeat purchasers per month</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : series.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">No monthly retention records found.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="new_customers" name="New Acquisition" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="returning_customers" name="Returning" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="repeat_customers" name="Repeat Buyers" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">Retention, Repeat & Returning Revenue Rates</CardTitle>
            <CardDescription className="text-xs">Month-over-month customer retention % and revenue share %</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : series.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">No retention rate data available.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: unknown) => (val === null || val === undefined ? '—' : `${Number(val).toFixed(1)}%`)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="retention_rate" name="MoM Retention %" stroke="#10b981" strokeWidth={2.5} connectNulls />
                  <Line type="monotone" dataKey="repeat_purchase_rate" name="Repeat Purchase %" stroke="#6366f1" strokeWidth={2} connectNulls />
                  {data?.access?.can_view_financials && (
                    <Line type="monotone" dataKey="returning_revenue_rate" name="Returning Revenue %" stroke="#f59e0b" strokeWidth={2} connectNulls />
                  )}
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
