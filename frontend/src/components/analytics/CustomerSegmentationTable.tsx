import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Info, Save, Settings2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { CustomerSegmentsResponse, SegmentRules } from '../../types/analytics';
import { formatInr, formatNumber } from './analyticsFormatters';

interface CustomerSegmentationTableProps {
  data: CustomerSegmentsResponse | null;
  loading: boolean;
  page: number;
  onPageChange: (page: number) => void;
  selectedSegment: string;
  onSegmentSelect: (seg: string) => void;
  canManageRules: boolean;
  onSaveRules: (rules: Partial<SegmentRules>) => Promise<void>;
}

const SEGMENT_STYLE: Record<string, string> = {
  New: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300',
  Regular: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300',
  Frequent: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300',
  'High Value': 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300',
  'At Risk': 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300',
  Inactive: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300',
  Lost: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300',
};

export const CustomerSegmentationTable: React.FC<CustomerSegmentationTableProps> = ({
  data,
  loading,
  page,
  onPageChange,
  selectedSegment,
  onSegmentSelect,
  canManageRules,
  onSaveRules,
}) => {
  const [showRulesEditor, setShowRulesEditor] = useState(false);
  const [rulesDraft, setRulesDraft] = useState<Partial<SegmentRules>>({});
  const [savingRules, setSavingRules] = useState(false);

  useEffect(() => {
    if (data?.rules) {
      setRulesDraft(data.rules);
    }
  }, [data?.rules]);

  const handleSave = async () => {
    setSavingRules(true);
    try {
      await onSaveRules(rulesDraft);
      setShowRulesEditor(false);
    } finally {
      setSavingRules(false);
    }
  };

  const canFin = data?.access?.can_view_financials ?? false;
  const rows = data?.data ?? [];
  const meta = data?.meta;

  return (
    <div className="space-y-5">
      {/* Segment Distribution Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {(data?.distribution ?? []).map((d) => {
          const active = selectedSegment.toLowerCase() === d.segment.toLowerCase();
          return (
            <button
              key={d.segment}
              type="button"
              onClick={() => onSegmentSelect(active ? 'all' : d.segment)}
              className={`rounded-2xl border p-3.5 text-left transition ${
                active
                  ? 'border-indigo-600 ring-2 ring-indigo-500/20 bg-indigo-50/40 dark:bg-indigo-950/30'
                  : 'border-slate-200/80 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${SEGMENT_STYLE[d.segment] || ''}`}>
                {d.segment}
              </span>
              <p className="mt-2 text-xl font-bold text-slate-900 dark:text-white">{formatNumber(d.count)}</p>
              {canFin && d.net_revenue !== undefined && (
                <p className="mt-0.5 truncate text-[11px] text-slate-500">{formatInr(d.net_revenue)}</p>
              )}
            </button>
          );
        })}
      </div>

      {/* Main Segmentation + RFM Table Card */}
      <Card className="border-slate-200/80 dark:border-slate-800">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <div>
            <CardTitle className="text-sm font-bold">Deterministic Customer Segmentation &amp; RFM Scoring</CardTitle>
            <CardDescription className="text-xs">
              Rule-based Recency (R), Frequency (F), and Monetary (M) classification with transparent per-customer explanations.
            </CardDescription>
          </div>

          {canManageRules && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowRulesEditor((v) => !v)}
              className="gap-1.5 text-xs"
            >
              <Settings2 className="h-3.5 w-3.5" />
              {showRulesEditor ? 'Close Rules' : 'Configure Thresholds'}
            </Button>
          )}
        </CardHeader>

        {showRulesEditor && canManageRules && (
          <div className="mx-6 mb-4 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-4 dark:border-indigo-900 dark:bg-indigo-950/20 space-y-3">
            <p className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
              Administrator Segmentation &amp; Inactivity Thresholds
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-500">Inactive (Days)</label>
                <Input
                  type="number"
                  min={7}
                  value={rulesDraft.inactivity_days ?? 60}
                  onChange={(e) => setRulesDraft((r) => ({ ...r, inactivity_days: Number(e.target.value) }))}
                  className="mt-1 h-8 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-500">Lost (Days)</label>
                <Input
                  type="number"
                  min={14}
                  value={rulesDraft.lost_days ?? 180}
                  onChange={(e) => setRulesDraft((r) => ({ ...r, lost_days: Number(e.target.value) }))}
                  className="mt-1 h-8 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-500">New Window (Days)</label>
                <Input
                  type="number"
                  min={1}
                  value={rulesDraft.new_customer_days ?? 30}
                  onChange={(e) => setRulesDraft((r) => ({ ...r, new_customer_days: Number(e.target.value) }))}
                  className="mt-1 h-8 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-500">At-Risk Multiplier</label>
                <Input
                  type="number"
                  step="0.1"
                  min={1.1}
                  value={rulesDraft.at_risk_multiplier ?? 1.5}
                  onChange={(e) => setRulesDraft((r) => ({ ...r, at_risk_multiplier: Number(e.target.value) }))}
                  className="mt-1 h-8 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-500">Frequent Min Invoices</label>
                <Input
                  type="number"
                  min={2}
                  value={rulesDraft.frequent_min_invoices ?? 4}
                  onChange={(e) => setRulesDraft((r) => ({ ...r, frequent_min_invoices: Number(e.target.value) }))}
                  className="mt-1 h-8 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-500">High Value (INR)</label>
                <Input
                  type="number"
                  min={0}
                  value={rulesDraft.high_value_min_revenue ?? 50000}
                  onChange={(e) => setRulesDraft((r) => ({ ...r, high_value_min_revenue: Number(e.target.value) }))}
                  className="mt-1 h-8 text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="button" size="sm" disabled={savingRules} onClick={() => void handleSave()} className="gap-1.5 text-xs">
                <Save className="h-3.5 w-3.5" />
                {savingRules ? 'Saving...' : 'Save Rules'}
              </Button>
            </div>
          </div>
        )}

        <CardContent>
          {loading ? (
            <Skeleton className="h-64 w-full" />
          ) : rows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">No customers match the current segmentation filter.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                  <tr>
                    <th className="px-3 py-2.5">Customer</th>
                    <th className="px-3 py-2.5">Segment</th>
                    <th className="px-3 py-2.5">RFM</th>
                    <th className="px-3 py-2.5 text-right">Invoices</th>
                    <th className="px-3 py-2.5 text-right">Recency</th>
                    {canFin && <th className="px-3 py-2.5 text-right">Net Revenue</th>}
                    <th className="px-3 py-2.5">Rule Explanation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows.map((r) => (
                    <tr key={r.customer_id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="px-3 py-2.5">
                        <Link
                          to={`/analytics/customer-invoice/customer/${r.customer_id}`}
                          className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          {r.customer_name}
                        </Link>
                        {r.phone && <div className="text-[11px] text-slate-400">{r.phone}</div>}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${SEGMENT_STYLE[r.segment] || ''}`}>
                          {r.segment}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        {r.rfm.label}
                        {r.rfm.total !== null && <span className="ml-1 text-slate-400">({r.rfm.total}/15)</span>}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold">{r.total_invoices}</td>
                      <td className="px-3 py-2.5 text-right">{r.days_since_last_purchase}d ago</td>
                      {canFin && (
                        <td className="px-3 py-2.5 text-right font-semibold">{formatInr(r.net_revenue)}</td>
                      )}
                      <td className="px-3 py-2.5 max-w-sm text-[11px] text-slate-600 dark:text-slate-400">
                        <span className="inline-flex items-start gap-1">
                          <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
                          <span>{r.segment_reason}</span>
                        </span>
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
                Page {meta.current_page} of {meta.last_page} ({meta.total} customers)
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
    </div>
  );
};
