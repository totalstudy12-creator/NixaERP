import React, { useState } from 'react';
import {
  Bookmark,
  Calendar,
  Filter,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AnalyticsCompareMode,
  AnalyticsFilterOptionsResponse,
  AnalyticsFilterPresetItem,
  AnalyticsFilterState,
  AnalyticsGroupBy,
} from '../../types/analytics';
import { DEFAULT_ANALYTICS_FILTERS } from './analyticsFormatters';

interface AnalyticsFilterBarProps {
  filters: AnalyticsFilterState;
  onChange: (next: AnalyticsFilterState) => void;
  options: AnalyticsFilterOptionsResponse | null;
  presets: AnalyticsFilterPresetItem[];
  onSavePreset: (name: string) => Promise<void>;
  onDeletePreset: (id: number) => Promise<void>;
  onApplyPreset: (preset: AnalyticsFilterPresetItem) => void;
  mode: 'customer' | 'invoice';
}

const PERIOD_OPTIONS = [
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
  { value: '180d', label: 'Last 180 Days' },
  { value: '365d', label: 'Last 365 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_quarter', label: 'This Quarter' },
  { value: 'this_fy', label: 'This Financial Year' },
  { value: 'last_fy', label: 'Last Financial Year' },
  { value: 'custom', label: 'Custom Range' },
];

export const AnalyticsFilterBar: React.FC<AnalyticsFilterBarProps> = ({
  filters,
  onChange,
  options,
  presets,
  onSavePreset,
  onDeletePreset,
  onApplyPreset,
  mode,
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);

  const update = (patch: Partial<AnalyticsFilterState>) => {
    onChange({ ...filters, ...patch });
  };

  const branches = (options?.branches ?? []).filter(
    (b) => filters.company_id === 'all' || String(b.company_id) === String(filters.company_id)
  );

  const handleSavePresetClick = async () => {
    if (!presetName.trim()) return;
    setSavingPreset(true);
    try {
      await onSavePreset(presetName.trim());
      setPresetName('');
    } finally {
      setSavingPreset(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-4 space-y-3">
      {/* Primary Filter Row */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
        <div className="col-span-2 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800 sm:col-span-1">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <select
            value={filters.period}
            onChange={(e) => update({ period: e.target.value })}
            aria-label="Date period"
            className="w-full bg-transparent text-xs font-medium text-slate-800 focus:outline-none dark:text-slate-100 sm:w-auto"
          >
            {PERIOD_OPTIONS.map((p) => (
              <option key={p.value} value={p.value} className="dark:bg-slate-900">
                {p.label}
              </option>
            ))}
          </select>
        </div>

        {filters.period === 'custom' && (
          <div className="col-span-2 flex flex-wrap items-center gap-1.5 sm:col-span-1">
            <Input
              type="date"
              value={filters.from}
              onChange={(e) => update({ from: e.target.value })}
              className="h-8 flex-1 min-w-[130px] text-xs sm:w-36 sm:flex-none"
            />
            <span className="text-xs text-slate-400">to</span>
            <Input
              type="date"
              value={filters.to}
              onChange={(e) => update({ to: e.target.value })}
              className="h-8 flex-1 min-w-[130px] text-xs sm:w-36 sm:flex-none"
            />
          </div>
        )}

        {/* Comparison Mode */}
        <select
          value={filters.compare_mode}
          onChange={(e) => update({ compare_mode: e.target.value as AnalyticsCompareMode })}
          aria-label="Comparison period"
          className="h-8 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 sm:w-auto"
        >
          <option value="previous_period">vs Previous Period</option>
          <option value="previous_month">vs Previous Month</option>
          <option value="previous_quarter">vs Previous Quarter</option>
          <option value="previous_year">vs Previous Year</option>
        </select>

        {/* Time Grouping */}
        <select
          value={filters.group_by}
          onChange={(e) => update({ group_by: e.target.value as AnalyticsGroupBy })}
          aria-label="Chart grouping"
          className="h-8 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 sm:w-auto"
        >
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
          <option value="quarterly">Quarterly</option>
          <option value="yearly">Yearly</option>
        </select>

        {/* Company & Branch */}
        {(options?.companies?.length ?? 0) > 1 && (
          <select
            value={filters.company_id}
            onChange={(e) => update({ company_id: e.target.value, branch_id: 'all' })}
            aria-label="Company"
            className="h-8 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 sm:w-auto"
          >
            <option value="all">All Companies</option>
            {options?.companies.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>
        )}

        <select
          value={filters.branch_id}
          onChange={(e) => update({ branch_id: e.target.value })}
          aria-label="Branch"
          className="col-span-2 h-8 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 sm:col-span-1 sm:w-auto"
        >
          <option value="all">All Branches</option>
          {branches.map((b) => (
            <option key={b.id} value={String(b.id)}>
              {b.name}
            </option>
          ))}
        </select>

        {/* Search */}
        <div className="relative col-span-2 sm:flex-1 sm:min-w-[180px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <Input
            type="text"
            value={filters.search}
            onChange={(e) => update({ search: e.target.value })}
            placeholder={mode === 'invoice' ? 'Search invoice #, customer, phone...' : 'Search customer, mobile, product...'}
            className="h-8 pl-8 text-xs"
          />
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setShowAdvanced((v) => !v)}
          className="h-8 w-full justify-center gap-1.5 text-xs sm:w-auto"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {showAdvanced ? 'Hide Filters' : 'More Filters'}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onChange(DEFAULT_ANALYTICS_FILTERS)}
          className="h-8 w-full justify-center gap-1 text-xs text-slate-500 sm:w-auto"
          title="Reset filters"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </Button>
      </div>

      {/* Advanced Filters Row */}
      {showAdvanced && (
        <div className="border-t border-slate-100 pt-3 dark:border-slate-800 space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6">
            <div>
              <label className="text-[10px] font-semibold uppercase text-slate-500">Customer Type</label>
              <select
                value={filters.customer_type}
                onChange={(e) => update({ customer_type: e.target.value })}
                className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="all">All Types</option>
                {(options?.customer_types ?? []).map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-semibold uppercase text-slate-500">Cohort / Buyer</label>
              <select
                value={filters.customer_cohort_type}
                onChange={(e) => update({ customer_cohort_type: e.target.value })}
                className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="all">All Buyers</option>
                <option value="new">New Customers Only</option>
                <option value="returning">Returning Customers Only</option>
                <option value="active_in_period">Active in Period</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] font-semibold uppercase text-slate-500">Classification</label>
              <select
                value={filters.customer_classification}
                onChange={(e) => update({ customer_classification: e.target.value })}
                className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="all">All Segments</option>
                {['New', 'Regular', 'Frequent', 'High Value', 'At Risk', 'Inactive', 'Lost'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            {(options?.salespersons?.length ?? 0) > 0 && (
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-500">Salesperson</label>
                <select
                  value={filters.salesperson_id}
                  onChange={(e) => update({ salesperson_id: e.target.value })}
                  className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="all">All Salespersons</option>
                  {options?.salespersons.map((sp) => (
                    <option key={sp.id} value={String(sp.id)}>{sp.name}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="text-[10px] font-semibold uppercase text-slate-500">Category</label>
              <select
                value={filters.category}
                onChange={(e) => update({ category: e.target.value })}
                className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="all">All Categories</option>
                {(options?.categories ?? []).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-semibold uppercase text-slate-500">Brand</label>
              <select
                value={filters.brand}
                onChange={(e) => update({ brand: e.target.value })}
                className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="all">All Brands</option>
                {(options?.brands ?? []).map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-semibold uppercase text-slate-500">Product</label>
              <select
                value={filters.product_id}
                onChange={(e) => update({ product_id: e.target.value })}
                className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="all">All Products</option>
                {(options?.products ?? []).map((p) => (
                  <option key={p.id} value={String(p.id)}>{p.name}{p.sku ? ` (${p.sku})` : ''}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-semibold uppercase text-slate-500">Invoice Status</label>
              <select
                value={filters.invoice_status}
                onChange={(e) => update({ invoice_status: e.target.value })}
                className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="all">All Finalized</option>
                <option value="issued">Issued</option>
                <option value="paid">Paid</option>
                <option value="partial">Partial</option>
                <option value="unpaid">Unpaid</option>
                <option value="overdue">Overdue</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] font-semibold uppercase text-slate-500">Payment Bucket</label>
              <select
                value={filters.payment_status}
                onChange={(e) => update({ payment_status: e.target.value })}
                className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="all">All Payment States</option>
                <option value="paid">Paid</option>
                <option value="partial">Partially Paid</option>
                <option value="unpaid">Unpaid</option>
                <option value="overdue">Overdue</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] font-semibold uppercase text-slate-500">Inactivity Threshold</label>
              <select
                value={filters.inactivity_days}
                onChange={(e) => update({ inactivity_days: Number(e.target.value) })}
                className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                {[30, 60, 90, 180, 365].map((d) => (
                  <option key={d} value={d}>{d} Days</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-semibold uppercase text-slate-500">Lost / Lapsed Threshold</label>
              <select
                value={filters.lost_days}
                onChange={(e) => update({ lost_days: Number(e.target.value) })}
                className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                {[60, 90, 180, 365].map((d) => (
                  <option key={d} value={d}>{d} Days</option>
                ))}
              </select>
            </div>
          </div>

          {/* Saved Filter Presets */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/50">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <Bookmark className="h-3.5 w-3.5 text-indigo-600" />
                Saved Presets:
              </span>
              {presets.length === 0 ? (
                <span className="text-[11px] text-slate-400">None saved yet</span>
              ) : (
                presets.map((p) => (
                  <span
                    key={p.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <button
                      type="button"
                      onClick={() => onApplyPreset(p)}
                      className="hover:text-indigo-600"
                    >
                      {p.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeletePreset(p.id)}
                      className="text-slate-400 hover:text-rose-600"
                      title="Delete preset"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <Input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Save current filter preset..."
                className="h-7 w-44 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={savingPreset || !presetName.trim()}
                onClick={() => void handleSavePresetClick()}
                className="h-7 gap-1 text-xs"
              >
                <Save className="h-3 w-3" />
                Save
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
