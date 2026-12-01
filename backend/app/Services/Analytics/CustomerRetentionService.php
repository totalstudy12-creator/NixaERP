<?php

namespace App\Services\Analytics;

use App\Models\User;
use Carbon\Carbon;

class CustomerRetentionService
{
    public function __construct(protected AnalyticsBaseService $base)
    {
    }

    /**
     * Monthly customer retention, acquisition, repeat rate, returning revenue rate, and churn/lapse indicators.
     */
    public function getRetention(array $filters, ?User $user = null): array
    {
        [$companyId, $branchId] = $this->base->resolveTenantScope($filters, $user);
        $access = $this->base->resolveAccessFlags($user);
        $ranges = $this->base->resolveDateRanges($filters);
        $inactivityDays = max(7, (int) ($filters['inactivity_days'] ?? 60));

        $cacheContext = [
            'company_id' => $companyId,
            'branch_id'  => $branchId,
            'from'       => $ranges['from']->toDateString(),
            'to'         => $ranges['to']->toDateString(),
            'inactivity' => $inactivityDays,
            'fin'        => $access['can_view_financials'],
            'filters'    => array_intersect_key($filters, array_flip(['customer_type', 'salesperson_id', 'product_id', 'category', 'brand'])),
        ];

        return AnalyticsCacheService::rememberScoped('customer_retention', $cacheContext, function () use ($companyId, $branchId, $ranges, $inactivityDays, $filters, $access) {
            $allInvoices = $this->base->fetchInvoicesWithFinancials($companyId, $branchId, null, $ranges['to'], $filters);

            $firstPurchaseMonth = [];
            $monthlyCustomers = [];
            $monthlyRevenue = [];
            $customerLastDate = [];
            $customerTotalCount = [];

            foreach ($allInvoices as $inv) {
                if ($inv->is_walk_in || !$inv->customer_id) {
                    continue;
                }
                $cid = $inv->customer_id;
                $month = substr($inv->effective_date, 0, 7);

                if (!isset($firstPurchaseMonth[$cid]) || $month < $firstPurchaseMonth[$cid]) {
                    $firstPurchaseMonth[$cid] = $month;
                }
                if (!isset($customerLastDate[$cid]) || $inv->effective_date > $customerLastDate[$cid]) {
                    $customerLastDate[$cid] = $inv->effective_date;
                }
                $customerTotalCount[$cid] = ($customerTotalCount[$cid] ?? 0) + 1;

                $monthlyCustomers[$month][$cid] = true;
                if (!isset($monthlyRevenue[$month])) {
                    $monthlyRevenue[$month] = ['new' => 0.0, 'returning' => 0.0, 'total' => 0.0];
                }
                $monthlyRevenue[$month]['total'] += $inv->net_taxable_sales;
            }

            // Second pass: attribute each month's invoice net sales to new vs returning
            foreach ($allInvoices as $inv) {
                if ($inv->is_walk_in || !$inv->customer_id) {
                    continue;
                }
                $cid = $inv->customer_id;
                $month = substr($inv->effective_date, 0, 7);
                if ($firstPurchaseMonth[$cid] === $month) {
                    $monthlyRevenue[$month]['new'] += $inv->net_taxable_sales;
                } else {
                    $monthlyRevenue[$month]['returning'] += $inv->net_taxable_sales;
                }
            }

            $months = $this->base->generatePeriodBuckets($ranges['from'], $ranges['to'], 'monthly');
            $currentMonth = Carbon::now($this->base->timezone())->format('Y-m');

            $series = [];
            $prevActiveSet = [];

            // Seed prevActiveSet with customers who purchased strictly before the first month in range
            $firstRangeMonth = $months[0] ?? $currentMonth;
            foreach ($firstPurchaseMonth as $cid => $fm) {
                if ($fm < $firstRangeMonth) {
                    $prevActiveSet[$cid] = true;
                }
            }

            // Pre-seed prior-month active customers for month-over-month retention
            $priorMonth = Carbon::parse($firstRangeMonth . '-01')->subMonthNoOverflow()->format('Y-m');
            $priorMonthBuyers = $monthlyCustomers[$priorMonth] ?? [];

            foreach ($months as $m) {
                $buyers = $monthlyCustomers[$m] ?? [];
                $newCount = 0;
                $returningCount = 0;
                $repeatCount = 0;

                foreach ($buyers as $cid => $_) {
                    if (($firstPurchaseMonth[$cid] ?? null) === $m) {
                        $newCount++;
                    } else {
                        $returningCount++;
                    }
                    if (($customerTotalCount[$cid] ?? 0) >= 2) {
                        $repeatCount++;
                    }
                }

                $totalBuyers = count($buyers);
                $retainedFromPrior = count(array_intersect_key($buyers, $priorMonthBuyers));
                $priorCount = count($priorMonthBuyers);
                $retentionRate = $priorCount > 0 ? round(($retainedFromPrior / $priorCount) * 100, 2) : null;
                $repeatRate = $totalBuyers > 0 ? round(($repeatCount / $totalBuyers) * 100, 2) : null;

                $rev = $monthlyRevenue[$m] ?? ['new' => 0.0, 'returning' => 0.0, 'total' => 0.0];
                $returningRevRate = $rev['total'] > 0 ? round(($rev['returning'] / $rev['total']) * 100, 2) : null;

                $row = [
                    'month'                   => $m,
                    'is_current_incomplete'   => $m === $currentMonth,
                    'total_customers'         => $totalBuyers,
                    'new_customers'           => $newCount,
                    'returning_customers'     => $returningCount,
                    'repeat_customers'        => $repeatCount,
                    'repeat_purchase_rate'    => $repeatRate,
                    'retention_rate'          => $retentionRate,
                    'returning_revenue_rate'  => $returningRevRate,
                ];

                if ($access['can_view_financials']) {
                    $row['new_revenue'] = round($rev['new'], 2);
                    $row['returning_revenue'] = round($rev['returning'], 2);
                    $row['total_revenue'] = round($rev['total'], 2);
                }

                $series[] = $row;
                $priorMonthBuyers = $buyers;
            }

            // Churn / lapse indicators as of $ranges['to']
            $asOfDate = Carbon::parse($ranges['to']->toDateString());
            $totalKnownCustomers = count($customerLastDate);
            $activeWithinWindow = 0;
            $lapsedCount = 0;
            foreach ($customerLastDate as $cid => $lastStr) {
                $gap = (int) Carbon::parse($lastStr)->diffInDays($asOfDate);
                if ($gap <= $inactivityDays) {
                    $activeWithinWindow++;
                } else {
                    $lapsedCount++;
                }
            }

            return [
                'summary' => [
                    'total_identified_customers' => $totalKnownCustomers,
                    'active_customers'           => $activeWithinWindow,
                    'lapsed_customers'           => $lapsedCount,
                    'churn_lapse_rate'           => $totalKnownCustomers > 0 ? round(($lapsedCount / $totalKnownCustomers) * 100, 2) : null,
                    'overall_repeat_rate'        => $totalKnownCustomers > 0
                        ? round((count(array_filter($customerTotalCount, fn ($c) => $c >= 2)) / $totalKnownCustomers) * 100, 2)
                        : null,
                    'inactivity_threshold_days'  => $inactivityDays,
                ],
                'monthly_series' => $series,
                'access'         => $access,
            ];
        });
    }

    /**
     * First-purchase monthly cohort retention analysis.
     * Groups customers by the month of their first qualifying invoice and measures
     * repeat activity across M+1, M+2, ... excluding incomplete future periods.
     */
    public function getCohorts(array $filters, ?User $user = null): array
    {
        [$companyId, $branchId] = $this->base->resolveTenantScope($filters, $user);
        $access = $this->base->resolveAccessFlags($user);
        $ranges = $this->base->resolveDateRanges($filters);
        $maxMonths = min(12, max(3, (int) ($filters['cohort_months'] ?? 12)));

        $cacheContext = [
            'company_id' => $companyId,
            'branch_id'  => $branchId,
            'from'       => $ranges['from']->toDateString(),
            'to'         => $ranges['to']->toDateString(),
            'max_months' => $maxMonths,
            'fin'        => $access['can_view_financials'],
        ];

        return AnalyticsCacheService::rememberScoped('customer_cohorts', $cacheContext, function () use ($companyId, $branchId, $ranges, $maxMonths, $filters, $access) {
            $allInvoices = $this->base->fetchInvoicesWithFinancials($companyId, $branchId, null, $ranges['to'], $filters);

            $firstMonthByCust = [];
            $purchaseMonthsByCust = [];
            $revenueByCustMonth = [];

            foreach ($allInvoices as $inv) {
                if ($inv->is_walk_in || !$inv->customer_id) {
                    continue;
                }
                $cid = $inv->customer_id;
                $m = substr($inv->effective_date, 0, 7);

                if (!isset($firstMonthByCust[$cid]) || $m < $firstMonthByCust[$cid]) {
                    $firstMonthByCust[$cid] = $m;
                }
                $purchaseMonthsByCust[$cid][$m] = true;
                $revenueByCustMonth[$cid][$m] = ($revenueByCustMonth[$cid][$m] ?? 0.0) + $inv->net_taxable_sales;
            }

            $endMonth = $ranges['to']->copy()->startOfMonth();
            $startMonth = $ranges['from']->copy()->startOfMonth();

            // Limit cohort rows to at most $maxMonths in selected window (or trailing $maxMonths up to $endMonth)
            $cohortBuckets = [];
            foreach ($firstMonthByCust as $cid => $fm) {
                $fmCarbon = Carbon::createFromFormat('Y-m', $fm, $this->base->timezone())->startOfMonth();
                if ($fmCarbon->lt($startMonth) || $fmCarbon->gt($endMonth)) {
                    continue;
                }
                $cohortBuckets[$fm][] = $cid;
            }
            ksort($cohortBuckets);
            if (count($cohortBuckets) > $maxMonths) {
                $cohortBuckets = array_slice($cohortBuckets, -$maxMonths, $maxMonths, true);
            }

            $cohorts = [];
            $maxOffset = 0;

            foreach ($cohortBuckets as $cohortMonth => $customerIds) {
                $cohortStart = Carbon::createFromFormat('Y-m', $cohortMonth, $this->base->timezone())->startOfMonth();
                $monthsAvailable = (int) $cohortStart->diffInMonths($endMonth);
                $maxOffset = max($maxOffset, min(11, $monthsAvailable));
                $initialSize = count($customerIds);

                $periods = [];
                for ($offset = 0; $offset <= min(11, $monthsAvailable); $offset++) {
                    $targetMonthCarbon = $cohortStart->copy()->addMonthsNoOverflow($offset);
                    if ($targetMonthCarbon->gt($endMonth)) {
                        break;
                    }
                    $targetMonth = $targetMonthCarbon->format('Y-m');

                    $activeCount = 0;
                    $cohortRevenue = 0.0;
                    foreach ($customerIds as $cid) {
                        if (isset($purchaseMonthsByCust[$cid][$targetMonth])) {
                            $activeCount++;
                            $cohortRevenue += (float) ($revenueByCustMonth[$cid][$targetMonth] ?? 0.0);
                        }
                    }

                    $entry = [
                        'offset'          => $offset,
                        'month'           => $targetMonth,
                        'customers_count' => $activeCount,
                        'retention_pct'   => $initialSize > 0 ? round(($activeCount / $initialSize) * 100, 1) : 0.0,
                    ];
                    if ($access['can_view_financials']) {
                        $entry['revenue'] = round($cohortRevenue, 2);
                    }
                    $periods[] = $entry;
                }

                $cohorts[] = [
                    'cohort_month'  => $cohortMonth,
                    'initial_count' => $initialSize,
                    'periods'       => $periods,
                ];
            }

            return [
                'cohorts'    => $cohorts,
                'max_offset' => $maxOffset,
                'definition' => 'Customers grouped by month of first qualifying invoice; M+k shows % purchasing again in month k (incomplete future months excluded).',
                'access'     => $access,
            ];
        });
    }
}
