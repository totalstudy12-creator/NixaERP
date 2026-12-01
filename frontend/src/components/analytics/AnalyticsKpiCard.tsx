import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus, LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

interface AnalyticsKpiCardProps {
  title: string;
  value: string;
  changePct?: number | null;
  previousLabel?: string;
  subtitle?: string;
  icon?: LucideIcon;
  tone?: 'slate' | 'emerald' | 'indigo' | 'amber' | 'rose' | 'cyan';
  loading?: boolean;
  invertTrend?: boolean;
}

const TONE_MAP: Record<NonNullable<AnalyticsKpiCardProps['tone']>, string> = {
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  indigo: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  cyan: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300',
};

export const AnalyticsKpiCard: React.FC<AnalyticsKpiCardProps> = ({
  title,
  value,
  changePct,
  previousLabel,
  subtitle,
  icon: Icon,
  tone = 'slate',
  loading = false,
  invertTrend = false,
}) => {
  if (loading) {
    return (
      <Card className="border-slate-200/80 dark:border-slate-800">
        <CardContent className="p-4 space-y-2.5">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-7 w-24" />
          <Skeleton className="h-3 w-32" />
        </CardContent>
      </Card>
    );
  }

  const hasDelta = changePct !== undefined && changePct !== null && !Number.isNaN(changePct);
  const isPositive = hasDelta && changePct > 0;
  const isNegative = hasDelta && changePct < 0;
  const goodDirection = invertTrend ? isNegative : isPositive;
  const badDirection = invertTrend ? isPositive : isNegative;

  return (
    <Card className="border-slate-200/80 shadow-xs hover:shadow-sm transition-shadow dark:border-slate-800">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {title}
          </span>
          {Icon && (
            <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${TONE_MAP[tone]}`}>
              <Icon className="h-3.5 w-3.5" />
            </span>
          )}
        </div>

        <div className="mt-2 flex items-baseline justify-between gap-2">
          <p className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">{value}</p>
          {changePct !== undefined && (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                !hasDelta
                  ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  : goodDirection
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : badDirection
                  ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
              title={hasDelta ? `Previous period: ${previousLabel ?? ''}` : 'No valid prior baseline'}
            >
              {!hasDelta ? (
                <>
                  <Minus className="h-3 w-3" />
                  <span>No baseline</span>
                </>
              ) : (
                <>
                  {isPositive ? <ArrowUpRight className="h-3 w-3" /> : isNegative ? <ArrowDownRight className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
                  <span>{changePct > 0 ? `+${changePct.toFixed(1)}%` : `${changePct.toFixed(1)}%`}</span>
                </>
              )}
            </span>
          )}
        </div>

        {(subtitle || previousLabel) && (
          <p className="mt-1.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
            {subtitle || `Prev: ${previousLabel}`}
          </p>
        )}
      </CardContent>
    </Card>
  );
};
