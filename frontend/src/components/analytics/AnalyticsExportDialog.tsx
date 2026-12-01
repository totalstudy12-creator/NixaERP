import React, { useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import apiClient from '../../api';
import { AnalyticsFilterState } from '../../types/analytics';
import { buildAnalyticsQueryParams } from './analyticsFormatters';

interface AnalyticsExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: AnalyticsFilterState;
  defaultReport?: string;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

const REPORT_TYPES = [
  { value: 'customer_analytics', label: 'Customer Analytics (Full Purchase History)' },
  { value: 'invoice_analytics', label: 'Invoice Analytics (Filtered Invoices & Status)' },
  { value: 'returning_customers', label: 'Returning Customers Report' },
  { value: 'new_customers', label: 'New Customers Report' },
  { value: 'inactive_customers', label: 'Inactive Customers Report' },
  { value: 'repeat_purchase', label: 'Repeat Purchase Report' },
  { value: 'product_repeat_purchase', label: 'Product Repeat Purchase Report' },
  { value: 'customer_cohorts', label: 'Customer Retention Cohorts Matrix' },
  { value: 'customer_segments', label: 'Customer Segmentation & RFM Report' },
];

export const AnalyticsExportDialog: React.FC<AnalyticsExportDialogProps> = ({
  open,
  onOpenChange,
  filters,
  defaultReport = 'customer_analytics',
  onSuccess,
  onError,
}) => {
  const [reportType, setReportType] = useState(defaultReport);
  const [format, setFormat] = useState<'csv' | 'excel'>('csv');
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const payload = buildAnalyticsQueryParams(filters, {
        report_type: reportType,
        format,
      });
      const { blob, filename } = await apiClient.exportAnalyticsReport(payload);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      onSuccess(`Exported ${filename}`);
      onOpenChange(false);
    } catch (e: unknown) {
      onError(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Download className="h-4 w-4 text-indigo-600" />
            Export Analytics Report
          </DialogTitle>
          <DialogDescription className="text-xs">
            Generates an authenticated download scoped to your current filters, company/branch permissions, and role access.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Report Dataset</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="mt-1.5 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              {REPORT_TYPES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Export Format</label>
            <div className="mt-1.5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setFormat('csv')}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                  format === 'csv'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <FileText className="h-4 w-4" />
                CSV (.csv)
              </button>
              <button
                type="button"
                onClick={() => setFormat('excel')}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                  format === 'excel'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <FileSpreadsheet className="h-4 w-4" />
                Excel (.xls)
              </button>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" size="sm" disabled={downloading} onClick={() => void handleDownload()} className="gap-1.5">
            <Download className="h-3.5 w-3.5" />
            {downloading ? 'Preparing Export...' : 'Download Report'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
