<?php

namespace App\Services\Analytics;

use App\Models\CrmFollowUpTask;
use App\Models\Customer;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

class ReturningCustomerAnalyticsService
{
    public function __construct(
        protected AnalyticsBaseService $base,
        protected CustomerSegmentationService $segmentation
    ) {
    }

    /**
     * Returning Customer Overview KPIs with equivalent previous-period comparisons.
     */
    public function getOverview(array $filters, ?User $user = null): array
    {
        [$companyId, $branchId] = $this->base->resolveTenantScope($filters, $user);
        $access = $this->base->resolveAccessFlags($user);
        $ranges = $this->base->resolveDateRanges($filters);
        $rules = $this->segmentation->getRules($companyId);

        $inactivityDays = max(7, (int) ($filters['inactivity_days'] ?? $rules['inactivity_days'] ?? 60));
        $lostDays = max($inactivityDays, (int) ($filters['lost_days'] ?? $rules['lost_days'] ?? 180));

        $cacheContext = [
            'company_id'  => $companyId,
            'branch_id'   => $branchId,
            'from'        => $ranges['from']->toDateString(),
            'to'          => $ranges['to']->toDateString(),
            'prev_from'   => $ranges['prev_from']->toDateString(),
            'prev_to'     => $ranges['prev_to']->toDateString(),
            'inactivity'  => $inactivityDays,
            'lost'        => $lostDays,
            'fin'         => $access['can_view_financials'],
            'filters'     => array_intersect_key($filters, array_flip(['customer_type', 'salesperson_id', 'product_id', 'category', 'brand', 'invoice_status'])),
        ];

        return AnalyticsCacheService::rememberScoped('customers_overview', $cacheContext, function () use ($companyId, $branchId, $ranges, $inactivityDays, $lostDays, $filters, $access) {
            $currentMetrics = $this->computePeriodCustomerSnapshot($companyId, $branchId, $ranges['from'], $ranges['to'], $inactivityDays, $lostDays, $filters);
            $prevMetrics = $this->computePeriodCustomerSnapshot($companyId, $branchId, $ranges['prev_from'], $ranges['prev_to'], $inactivityDays, $lostDays, $filters);

            $cards = [
                'total_unique_customers'          => $this->withComparison($currentMetrics['total_unique_customers'], $prevMetrics['total_unique_customers']),
                'new_customers'                   => $this->withComparison($currentMetrics['new_customers'], $prevMetrics['new_customers']),
                'returning_customers'             => $this->withComparison($currentMetrics['returning_customers'], $prevMetrics['returning_customers']),
                'repeat_purchasers'               => $this->withComparison($currentMetrics['repeat_purchasers'], $prevMetrics['repeat_purchasers']),
                'no_repeat_customers'             => $this->withComparison($currentMetrics['no_repeat_customers'], $prevMetrics['no_repeat_customers']),
                'active_customers'                => $this->withComparison($currentMetrics['active_customers'], $prevMetrics['active_customers']),
                'inactive_customers'              => $this->withComparison($currentMetrics['inactive_customers'], $prevMetrics['inactive_customers']),
                'lost_customers'                  => $this->withComparison($currentMetrics['lost_customers'], $prevMetrics['lost_customers']),
                'avg_purchase_frequency'          => $this->withComparison($currentMetrics['avg_purchase_frequency'], $prevMetrics['avg_purchase_frequency']),
                'avg_days_between_purchases'      => $this->withComparison($currentMetrics['avg_days_between_purchases'], $prevMetrics['avg_days_between_purchases']),
                'walk_in_invoice_count'           => $currentMetrics['walk_in_invoice_count'],
            ];

            if ($access['can_view_financials']) {
                $cards['returning_customer_revenue'] = $this->withComparison($currentMetrics['returning_customer_revenue'], $prevMetrics['returning_customer_revenue']);
                $cards['new_customer_revenue'] = $this->withComparison($currentMetrics['new_customer_revenue'], $prevMetrics['new_customer_revenue']);
                $cards['avg_invoice_value'] = $this->withComparison($currentMetrics['avg_invoice_value'], $prevMetrics['avg_invoice_value']);
                $cards['returning_revenue_pct'] = $this->withComparison($currentMetrics['returning_revenue_pct'], $prevMetrics['returning_revenue_pct']);
                $cards['total_identified_revenue'] = $this->withComparison($currentMetrics['total_identified_revenue'], $prevMetrics['total_identified_revenue']);
            }

            return [
                'period' => [
                    'from'               => $ranges['from']->toDateString(),
                    'to'                 => $ranges['to']->toDateString(),
                    'prev_from'          => $ranges['prev_from']->toDateString(),
                    'prev_to'            => $ranges['prev_to']->toDateString(),
                    'days'               => $ranges['days'],
                    'inactivity_days'    => $inactivityDays,
                    'lost_days'          => $lostDays,
                    'timezone'           => $this->base->timezone(),
                    'amount_basis'       => 'GST-exclusive net sales (after discounts and qualifying returns/credit notes)',
                ],
                'kpis'   => $cards,
                'access' => $access,
            ];
        });
    }

    /**
     * Compute deterministic customer snapshot for a given window [from, to].
     *
     * @return array<string, mixed>
     */
    protected function computePeriodCustomerSnapshot(
        ?int $companyId,
        ?int $branchId,
        Carbon $from,
        Carbon $to,
        int $inactivityDays,
        int $lostDays,
        array $filters
    ): array {
        $allInvoicesUpToEnd = $this->base->fetchInvoicesWithFinancials($companyId, $branchId, null, $to, $filters);
        $returnsInPeriod = $this->base->getSalesReturnsAndCreditNotesSummary($companyId, $branchId, $from, $to);

        $fromStr = $from->toDateString();
        $toStr = $to->toDateString();

        $custFirstDate = [];
        $custLastDate = [];
        $custAllDates = [];
        $custCountBefore = [];
        $custCountInPeriod = [];
        $custCountUpToEnd = [];
        $custNetRevInPeriod = [];

        $walkInInvoicesInPeriod = 0;

        foreach ($allInvoicesUpToEnd as $inv) {
            $inPeriod = $inv->effective_date >= $fromStr && $inv->effective_date <= $toStr;
            if ($inv->is_walk_in || !$inv->customer_id) {
                if ($inPeriod) {
                    $walkInInvoicesInPeriod++;
                }
                continue;
            }

            $cid = $inv->customer_id;
            $d = $inv->effective_date;
            if (!isset($custFirstDate[$cid]) || $d < $custFirstDate[$cid]) {
                $custFirstDate[$cid] = $d;
            }
            if (!isset($custLastDate[$cid]) || $d > $custLastDate[$cid]) {
                $custLastDate[$cid] = $d;
            }
            $custAllDates[$cid][] = $d;
            $custCountUpToEnd[$cid] = ($custCountUpToEnd[$cid] ?? 0) + 1;

            if ($d < $fromStr) {
                $custCountBefore[$cid] = ($custCountBefore[$cid] ?? 0) + 1;
            } else {
                $custCountInPeriod[$cid] = ($custCountInPeriod[$cid] ?? 0) + 1;
                $custNetRevInPeriod[$cid] = ($custNetRevInPeriod[$cid] ?? 0.0) + $inv->net_taxable_sales;
            }
        }

        // Subtract period sales returns/credit notes per customer (clamped at 0)
        foreach ($returnsInPeriod['by_customer'] as $cid => $retAmt) {
            if (isset($custNetRevInPeriod[$cid])) {
                $custNetRevInPeriod[$cid] = max(0.0, $custNetRevInPeriod[$cid] - $retAmt);
            }
        }

        $totalUniqueInPeriod = count($custCountInPeriod);
        $newCustomers = 0;
        $returningCustomers = 0;
        $repeatPurchasers = 0;
        $noRepeatCustomers = 0;
        $newRevenue = 0.0;
        $returningRevenue = 0.0;
        $totalInvoicesInPeriod = 0;

        foreach ($custCountInPeriod as $cid => $periodCount) {
            $totalInvoicesInPeriod += $periodCount;
            $firstDate = $custFirstDate[$cid];
            $beforeCount = $custCountBefore[$cid] ?? 0;
            $rev = (float) ($custNetRevInPeriod[$cid] ?? 0.0);

            if ($firstDate >= $fromStr && $firstDate <= $toStr && $beforeCount === 0) {
                $newCustomers++;
                $newRevenue += $rev;
            } elseif ($beforeCount >= 1) {
                $returningCustomers++;
                $returningRevenue += $rev;
            }
        }

        $activeCustomers = 0;
        $inactiveCustomers = 0;
        $lostCustomers = 0;
        $gaps = [];
        $asOfCarbon = Carbon::parse($toStr);

        foreach ($custCountUpToEnd as $cid => $upToCount) {
            if ($upToCount >= 2) {
                $repeatPurchasers++;
            } else {
                $noRepeatCustomers++;
            }

            $daysSinceLast = (int) Carbon::parse($custLastDate[$cid])->diffInDays($asOfCarbon);
            if ($daysSinceLast <= $inactivityDays) {
                $activeCustomers++;
            } elseif ($daysSinceLast <= $lostDays) {
                $inactiveCustomers++;
            } else {
                $lostCustomers++;
            }

            if ($upToCount >= 2) {
                $dates = $custAllDates[$cid];
                sort($dates);
                $span = (int) Carbon::parse($dates[0])->diffInDays(Carbon::parse($dates[count($dates) - 1]));
                $gaps[] = $span / ($upToCount - 1);
            }
        }

        $totalIdentifiedRevenue = $newRevenue + $returningRevenue;
        $avgInvoiceValue = $totalInvoicesInPeriod > 0 ? round($totalIdentifiedRevenue / $totalInvoicesInPeriod, 2) : 0.0;
        $avgFrequency = $totalUniqueInPeriod > 0 ? round($totalInvoicesInPeriod / $totalUniqueInPeriod, 2) : 0.0;
        $avgDaysBetween = count($gaps) > 0 ? round(array_sum($gaps) / count($gaps), 1) : 0.0;
        $returningRevPct = $totalIdentifiedRevenue > 0 ? round(($returningRevenue / $totalIdentifiedRevenue) * 100, 2) : 0.0;

        return [
            'total_unique_customers'     => $totalUniqueInPeriod,
            'new_customers'              => $newCustomers,
            'returning_customers'        => $returningCustomers,
            'repeat_purchasers'          => $repeatPurchasers,
            'no_repeat_customers'        => $noRepeatCustomers,
            'active_customers'           => $activeCustomers,
            'inactive_customers'         => $inactiveCustomers,
            'lost_customers'             => $lostCustomers,
            'returning_customer_revenue' => round($returningRevenue, 2),
            'new_customer_revenue'       => round($newRevenue, 2),
            'total_identified_revenue'   => round($totalIdentifiedRevenue, 2),
            'avg_invoice_value'          => $avgInvoiceValue,
            'avg_purchase_frequency'     => $avgFrequency,
            'avg_days_between_purchases' => $avgDaysBetween,
            'returning_revenue_pct'      => $returningRevPct,
            'walk_in_invoice_count'      => $walkInInvoicesInPeriod,
        ];
    }

    /**
     * @return array{value: float|int, previous: float|int, change_pct: float|null}
     */
    protected function withComparison(float|int $current, float|int $previous): array
    {
        return [
            'value'      => $current,
            'previous'   => $previous,
            'change_pct' => $this->base->pctChange($current, $previous),
        ];
    }

    /**
     * Returning Customer Revenue Analytics & Time-Series Visualizations.
     */
    public function getReturningAnalytics(array $filters, ?User $user = null): array
    {
        [$companyId, $branchId] = $this->base->resolveTenantScope($filters, $user);
        $access = $this->base->resolveAccessFlags($user);
        $ranges = $this->base->resolveDateRanges($filters);
        $groupBy = in_array($filters['group_by'] ?? 'monthly', ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'], true)
            ? (string) $filters['group_by']
            : 'monthly';

        $cacheContext = [
            'company_id' => $companyId,
            'branch_id'  => $branchId,
            'from'       => $ranges['from']->toDateString(),
            'to'         => $ranges['to']->toDateString(),
            'group_by'   => $groupBy,
            'fin'        => $access['can_view_financials'],
            'filters'    => array_intersect_key($filters, array_flip(['customer_type', 'salesperson_id', 'product_id', 'category', 'brand'])),
        ];

        return AnalyticsCacheService::rememberScoped('customers_returning', $cacheContext, function () use ($companyId, $branchId, $ranges, $groupBy, $filters, $access) {
            $allInvoices = $this->base->fetchInvoicesWithFinancials($companyId, $branchId, null, $ranges['to'], $filters);
            $returns = $this->base->getSalesReturnsAndCreditNotesSummary($companyId, $branchId, $ranges['from'], $ranges['to'], null, $groupBy);
            $prevReturns = $this->base->getSalesReturnsAndCreditNotesSummary($companyId, $branchId, $ranges['prev_from'], $ranges['prev_to'], null, $groupBy);

            $fromStr = $ranges['from']->toDateString();
            $toStr = $ranges['to']->toDateString();
            $prevFromStr = $ranges['prev_from']->toDateString();
            $prevToStr = $ranges['prev_to']->toDateString();

            $firstDateByCust = [];
            $runningCountByCust = [];
            foreach ($allInvoices as $inv) {
                if ($inv->is_walk_in || !$inv->customer_id) continue;
                $cid = $inv->customer_id;
                if (!isset($firstDateByCust[$cid]) || $inv->effective_date < $firstDateByCust[$cid]) {
                    $firstDateByCust[$cid] = $inv->effective_date;
                }
            }

            $buckets = $this->base->generatePeriodBuckets($ranges['from'], $ranges['to'], $groupBy);
            $seriesMap = [];
            foreach ($buckets as $b) {
                $seriesMap[$b] = [
                    'period'                => $b,
                    'new_customers_set'     => [],
                    'ret_customers_set'     => [],
                    'repeat_customers_set'  => [],
                    'total_customers_set'   => [],
                    'new_revenue'           => 0.0,
                    'returning_revenue'     => 0.0,
                    'repeat_revenue'        => 0.0,
                    'gross_revenue'         => 0.0,
                    'invoice_count'         => 0,
                ];
            }

            $periodNewCusts = [];
            $periodRetCusts = [];
            $periodRepeatCusts = [];
            $periodAllCusts = [];
            $periodNewRev = 0.0;
            $periodRetRev = 0.0;
            $periodRepeatRev = 0.0;
            $periodGrossTotal = 0.0;
            $periodInvCount = 0;

            $prevRetRev = 0.0;

            foreach ($allInvoices as $inv) {
                if ($inv->is_walk_in || !$inv->customer_id) continue;
                $cid = $inv->customer_id;
                $d = $inv->effective_date;
                $runningCountByCust[$cid] = ($runningCountByCust[$cid] ?? 0) + 1;
                $isFirstEver = ($firstDateByCust[$cid] === $d && $runningCountByCust[$cid] === 1);
                $isRepeatUpToNow = $runningCountByCust[$cid] >= 2;

                if ($d >= $prevFromStr && $d <= $prevToStr && !$isFirstEver) {
                    $prevRetRev += $inv->net_taxable_sales;
                }

                if ($d < $fromStr || $d > $toStr) {
                    continue;
                }

                $periodInvCount++;
                $periodAllCusts[$cid] = true;
                $periodGrossTotal += $inv->gross_total;

                $bucket = $this->base->formatPeriodKey($d, $groupBy);
                if (!isset($seriesMap[$bucket])) {
                    $seriesMap[$bucket] = [
                        'period'                => $bucket,
                        'new_customers_set'     => [],
                        'ret_customers_set'     => [],
                        'repeat_customers_set'  => [],
                        'total_customers_set'   => [],
                        'new_revenue'           => 0.0,
                        'returning_revenue'     => 0.0,
                        'repeat_revenue'        => 0.0,
                        'gross_revenue'         => 0.0,
                        'invoice_count'         => 0,
                    ];
                }

                $seriesMap[$bucket]['total_customers_set'][$cid] = true;
                $seriesMap[$bucket]['invoice_count']++;
                $seriesMap[$bucket]['gross_revenue'] += $inv->gross_total;

                $isNewInPeriod = ($firstDateByCust[$cid] >= $fromStr && $firstDateByCust[$cid] <= $toStr);
                if ($isNewInPeriod) {
                    $periodNewCusts[$cid] = true;
                    $periodNewRev += $inv->net_taxable_sales;
                    $seriesMap[$bucket]['new_customers_set'][$cid] = true;
                    $seriesMap[$bucket]['new_revenue'] += $inv->net_taxable_sales;
                } else {
                    $periodRetCusts[$cid] = true;
                    $periodRetRev += $inv->net_taxable_sales;
                    $seriesMap[$bucket]['ret_customers_set'][$cid] = true;
                    $seriesMap[$bucket]['returning_revenue'] += $inv->net_taxable_sales;
                }

                if ($isRepeatUpToNow) {
                    $periodRepeatCusts[$cid] = true;
                    $periodRepeatRev += $inv->net_taxable_sales;
                    $seriesMap[$bucket]['repeat_customers_set'][$cid] = true;
                    $seriesMap[$bucket]['repeat_revenue'] += $inv->net_taxable_sales;
                }
            }

            // Deduct qualifying sales returns/credit notes proportionally or by period
            $periodTotalNetBeforeRet = $periodNewRev + $periodRetRev;
            $periodTotalNetAfterRet = max(0.0, $periodTotalNetBeforeRet - $returns['total_taxable']);
            if ($periodTotalNetBeforeRet > 0 && $returns['total_taxable'] > 0) {
                $retShare = $periodRetRev / $periodTotalNetBeforeRet;
                $newShare = $periodNewRev / $periodTotalNetBeforeRet;
                $periodRetRev = max(0.0, $periodRetRev - ($returns['total_taxable'] * $retShare));
                $periodNewRev = max(0.0, $periodNewRev - ($returns['total_taxable'] * $newShare));
            }
            $prevRetRev = max(0.0, $prevRetRev - $prevReturns['total_taxable']);

            $uniqueCustCount = count($periodAllCusts);
            $series = [];
            foreach ($seriesMap as $b => $item) {
                $bRetCust = count($item['ret_customers_set']);
                $bNewCust = count($item['new_customers_set']);
                $bRepCust = count($item['repeat_customers_set']);
                $bTotCust = count($item['total_customers_set']);
                $bTotRev = $item['new_revenue'] + $item['returning_revenue'];
                $bInv = $item['invoice_count'];

                $point = [
                    'period'                    => $item['period'],
                    'new_customers'             => $bNewCust,
                    'returning_customers'       => $bRetCust,
                    'repeat_customers'          => $bRepCust,
                    'total_customers'           => $bTotCust,
                    'invoice_count'             => $bInv,
                    'returning_customer_pct'    => $bTotCust > 0 ? round(($bRetCust / $bTotCust) * 100, 2) : 0.0,
                    'repeat_purchase_frequency' => $bTotCust > 0 ? round($bInv / $bTotCust, 2) : 0.0,
                ];

                if ($access['can_view_financials']) {
                    $point['new_revenue'] = round($item['new_revenue'], 2);
                    $point['returning_revenue'] = round($item['returning_revenue'], 2);
                    $point['repeat_revenue'] = round($item['repeat_revenue'], 2);
                    $point['total_revenue'] = round($bTotRev, 2);
                    $point['returning_revenue_pct'] = $bTotRev > 0 ? round(($item['returning_revenue'] / $bTotRev) * 100, 2) : 0.0;
                    $point['avg_invoice_value'] = $bInv > 0 ? round($bTotRev / $bInv, 2) : 0.0;
                }

                $series[] = $point;
            }

            $summary = [
                'total_invoice_count'       => $periodInvCount,
                'unique_customers'          => $uniqueCustCount,
                'new_customers'             => count($periodNewCusts),
                'returning_customers'       => count($periodRetCusts),
                'repeat_customers'          => count($periodRepeatCusts),
                'avg_invoices_per_customer' => $uniqueCustCount > 0 ? round($periodInvCount / $uniqueCustCount, 2) : 0.0,
                'amount_basis'              => 'Net sales are GST-exclusive (after discounts and qualifying returns/credit notes). Gross invoice totals include GST.',
            ];

            if ($access['can_view_financials']) {
                $summary['new_customer_revenue'] = round($periodNewRev, 2);
                $summary['returning_customer_revenue'] = round($periodRetRev, 2);
                $summary['repeat_customer_revenue'] = round($periodRepeatRev, 2);
                $summary['total_net_revenue'] = round($periodTotalNetAfterRet, 2);
                $summary['total_gross_invoice_value'] = round($periodGrossTotal, 2);
                $summary['sales_returns_deducted'] = round($returns['total_taxable'], 2);
                $summary['returning_revenue_pct'] = $periodTotalNetAfterRet > 0 ? round(($periodRetRev / $periodTotalNetAfterRet) * 100, 2) : 0.0;
                $summary['new_revenue_pct'] = $periodTotalNetAfterRet > 0 ? round(($periodNewRev / $periodTotalNetAfterRet) * 100, 2) : 0.0;
                $summary['avg_revenue_per_customer'] = $uniqueCustCount > 0 ? round($periodTotalNetAfterRet / $uniqueCustCount, 2) : 0.0;
                $summary['avg_invoice_value'] = $periodInvCount > 0 ? round($periodTotalNetAfterRet / $periodInvCount, 2) : 0.0;
                $summary['avg_order_value'] = $summary['avg_invoice_value'];
                $summary['returning_revenue_growth_pct'] = $this->base->pctChange($periodRetRev, $prevRetRev);
            }

            return [
                'group_by' => $groupBy,
                'summary'  => $summary,
                'series'   => $series,
                'access'   => $access,
            ];
        });
    }

    /**
     * Detailed Customer Purchase History Table (server-side search, filter, sort, pagination).
     */
    public function getCustomerPurchaseHistoryList(array $filters, ?User $user = null): array
    {
        [$companyId, $branchId] = $this->base->resolveTenantScope($filters, $user);
        $access = $this->base->resolveAccessFlags($user);
        $ranges = $this->base->resolveDateRanges($filters);
        $rules = $this->segmentation->getRules($companyId);

        if (!empty($filters['inactivity_days'])) {
            $rules['inactivity_days'] = max(7, (int) $filters['inactivity_days']);
        }
        if (!empty($filters['lost_days'])) {
            $rules['lost_days'] = max($rules['inactivity_days'], (int) $filters['lost_days']);
        }

        $asOf = $ranges['to'];
        $asOfStr = $asOf->toDateString();
        $fromStr = $ranges['from']->toDateString();

        $allInvoices = $this->base->fetchInvoicesWithFinancials($companyId, $branchId, null, $asOf, $filters);
        $returns = $this->base->getSalesReturnsAndCreditNotesSummary(
            $companyId,
            $branchId,
            Carbon::create(2000, 1, 1, 0, 0, 0, $this->base->timezone()),
            $asOf
        );
        $collections = $this->base->getInwardCollections(
            $companyId,
            $branchId,
            Carbon::create(2000, 1, 1, 0, 0, 0, $this->base->timezone()),
            $asOf
        );

        // Load salesperson names once
        $userNames = DB::table('users')->pluck('name', 'id')->all();

        $grouped = [];
        foreach ($allInvoices as $inv) {
            if ($inv->is_walk_in || !$inv->customer_id) {
                continue;
            }
            $cid = $inv->customer_id;
            if (!isset($grouped[$cid])) {
                $grouped[$cid] = [
                    'customer_id'     => $cid,
                    'customer_name'   => $inv->customer_name,
                    'mobile_number'   => $inv->customer_phone,
                    'customer_type'   => $inv->customer_type,
                    'salesperson_id'  => $inv->salesperson_id,
                    'dates'           => [],
                    'in_period_count' => 0,
                    'before_count'    => 0,
                    'total_invoices'  => 0,
                    'net_sales'       => 0.0,
                    'gross_total'     => 0.0,
                    'invoice_paid'    => 0.0,
                ];
            }

            $grouped[$cid]['dates'][] = $inv->effective_date;
            $grouped[$cid]['total_invoices']++;
            $grouped[$cid]['net_sales'] += $inv->net_taxable_sales;
            $grouped[$cid]['gross_total'] += $inv->gross_total;
            $grouped[$cid]['invoice_paid'] += $inv->paid_amount;

            if ($inv->effective_date >= $fromStr && $inv->effective_date <= $asOfStr) {
                $grouped[$cid]['in_period_count']++;
            } else {
                $grouped[$cid]['before_count']++;
            }
        }

        // If user filtered by date range or new/returning cohort, filter customers with activity in period unless segment=Inactive/Lost
        $cohortFilter = strtolower(trim((string) ($filters['customer_cohort_type'] ?? 'all')));
        $segFilter = strtolower(trim((string) ($filters['customer_classification'] ?? $filters['segment'] ?? 'all')));

        // Compute real outstanding balance for all matching customer IDs using CustomerBalanceService
        $outstandingMap = $access['can_view_financials']
            ? $this->base->computeCustomerOutstandingMap(array_keys($grouped))
            : [];

        $rows = [];
        foreach ($grouped as $cid => $g) {
            $dates = $g['dates'];
            sort($dates);
            $firstDate = $dates[0];
            $lastDate = $dates[count($dates) - 1];

            if ($cohortFilter === 'new') {
                if (!($firstDate >= $fromStr && $firstDate <= $asOfStr && $g['before_count'] === 0 && $g['in_period_count'] > 0)) {
                    continue;
                }
            } elseif ($cohortFilter === 'returning') {
                if (!($g['before_count'] >= 1 && $g['in_period_count'] >= 1)) {
                    continue;
                }
            } elseif ($cohortFilter === 'active_in_period') {
                if ($g['in_period_count'] === 0) {
                    continue;
                }
            }

            $daysSinceFirst = (int) Carbon::parse($firstDate)->diffInDays(Carbon::parse($asOfStr));
            $daysSinceLast = (int) Carbon::parse($lastDate)->diffInDays(Carbon::parse($asOfStr));
            $avgGap = $g['total_invoices'] >= 2
                ? round(((int) Carbon::parse($firstDate)->diffInDays(Carbon::parse($lastDate))) / ($g['total_invoices'] - 1), 1)
                : null;

            $retAmt = (float) ($returns['by_customer'][$cid] ?? 0.0);
            $netPurchase = round(max(0.0, $g['net_sales'] - $retAmt), 2);

            $classification = $this->segmentation->classifyCustomer([
                'total_invoices'             => $g['total_invoices'],
                'days_since_last_purchase'   => $daysSinceLast,
                'days_since_first_purchase'  => $daysSinceFirst,
                'net_revenue'                => $netPurchase,
                'avg_days_between_purchases' => $avgGap,
            ], $rules);

            if ($segFilter !== '' && $segFilter !== 'all' && mb_strtolower($classification['segment']) !== $segFilter) {
                continue;
            }

            if (!empty($filters['search'])) {
                $needle = mb_strtolower(trim((string) $filters['search']));
                $spName = $g['salesperson_id'] ? ($userNames[$g['salesperson_id']] ?? '') : '';
                if (
                    !str_contains(mb_strtolower($g['customer_name']), $needle)
                    && !str_contains(mb_strtolower((string) ($g['mobile_number'] ?? '')), $needle)
                    && !str_contains(mb_strtolower($spName), $needle)
                ) {
                    continue;
                }
            }

            $totalPayments = max((float) ($collections['by_customer'][$cid] ?? 0.0), (float) $g['invoice_paid']);

            $row = [
                'customer_id'                => $cid,
                'customer_name'              => $g['customer_name'],
                'mobile_number'              => $g['mobile_number'],
                'customer_type'              => $g['customer_type'],
                'first_invoice_date'         => $firstDate,
                'latest_invoice_date'        => $lastDate,
                'total_invoices'             => $g['total_invoices'],
                'in_period_invoices'         => $g['in_period_count'],
                'is_returning_in_period'     => $g['before_count'] >= 1 && $g['in_period_count'] >= 1,
                'is_new_in_period'           => $firstDate >= $fromStr && $firstDate <= $asOfStr && $g['before_count'] === 0,
                'avg_days_between_purchases' => $avgGap,
                'days_since_last_purchase'   => $daysSinceLast,
                'customer_classification'    => $classification['segment'],
                'classification_reason'      => $classification['reason'],
                'assigned_salesperson_id'    => $g['salesperson_id'],
                'assigned_salesperson'       => $g['salesperson_id'] ? ($userNames[$g['salesperson_id']] ?? ('User #' . $g['salesperson_id'])) : 'Unassigned',
            ];

            if ($access['can_view_financials']) {
                $row['total_purchase_amount'] = $netPurchase;
                $row['gross_purchase_amount'] = round($g['gross_total'], 2);
                $row['total_payments'] = round($totalPayments, 2);
                $row['outstanding_balance'] = max(0.0, round((float) ($outstandingMap[$cid] ?? 0.0), 2));
                $row['average_invoice_value'] = $g['total_invoices'] > 0 ? round($netPurchase / $g['total_invoices'], 2) : 0.0;
            }

            $rows[] = $row;
        }

        $sortBy = (string) ($filters['sort_by'] ?? 'latest_invoice_date');
        $sortDir = strtolower((string) ($filters['sort_dir'] ?? 'desc')) === 'asc' ? 1 : -1;
        usort($rows, function ($a, $b) use ($sortBy, $sortDir) {
            $va = $a[$sortBy] ?? '';
            $vb = $b[$sortBy] ?? '';
            if ($va === $vb) return $a['customer_id'] <=> $b['customer_id'];
            return ($va <=> $vb) * $sortDir;
        });

        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = min(200, max(1, (int) ($filters['per_page'] ?? 25)));
        $total = count($rows);

        return [
            'data' => array_slice($rows, ($page - 1) * $perPage, $perPage),
            'meta' => [
                'current_page' => $page,
                'per_page'     => $perPage,
                'total'        => $total,
                'last_page'    => max(1, (int) ceil($total / $perPage)),
            ],
            'access' => $access,
        ];
    }

    /**
     * Customer 360 Purchase Intelligence for a single customer.
     */
    public function getCustomerPurchaseIntelligence(int $customerId, array $filters, ?User $user = null): array
    {
        [$companyId, $branchId] = $this->base->resolveTenantScope($filters, $user);
        $access = $this->base->resolveAccessFlags($user);

        $customer = Customer::with(['company:id,name', 'branch:id,name'])
            ->whereKey($customerId)
            ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId))
            ->firstOrFail();

        $invoices = $this->base->fetchInvoicesWithFinancials(
            $companyId ?? (int) $customer->company_id,
            $branchId,
            null,
            null,
            ['customer_id' => $customer->id]
        );

        $invoiceIds = $invoices->pluck('id')->all();
        $itemsByInvoice = [];
        $productStats = [];
        $categoryStats = [];
        $hasCategory = $this->base->hasColumn('products', 'category');

        if (!empty($invoiceIds)) {
            $itemSelects = [
                'invoice_items.invoice_id',
                'invoice_items.product_id',
                'invoice_items.quantity',
                'invoice_items.unit_price',
                'invoice_items.subtotal',
                'invoice_items.total',
                'products.name as product_name',
                'products.sku',
                'products.brand',
                'products.unit',
            ];
            if ($this->base->hasColumn('invoice_items', 'product_name')) {
                $itemSelects[] = 'invoice_items.product_name as line_product_name';
            }
            if ($hasCategory) {
                $itemSelects[] = 'products.category as product_category';
            }

            $itemRows = DB::table('invoice_items')
                ->leftJoin('products', 'products.id', '=', 'invoice_items.product_id')
                ->whereIn('invoice_items.invoice_id', $invoiceIds)
                ->select($itemSelects)
                ->get();

            foreach ($itemRows as $ir) {
                $pName = (string) ($ir->product_name ?: ($ir->line_product_name ?? 'Item #' . ($ir->product_id ?? '0')));
                $cat = (string) (($ir->product_category ?? null) ?: ($ir->brand ?: 'Uncategorized'));
                $qty = (float) ($ir->quantity ?? 0);
                $lineTotal = (float) ($ir->total ?? $ir->subtotal ?? ($qty * (float) ($ir->unit_price ?? 0)));

                $itemPayload = [
                    'product_id'   => $ir->product_id ? (int) $ir->product_id : null,
                    'product_name' => $pName,
                    'sku'          => $ir->sku,
                    'brand'        => $ir->brand,
                    'category'     => $cat,
                    'quantity'     => round($qty, 3),
                    'unit'         => $ir->unit ?: 'NOS',
                ];
                if ($access['can_view_financials']) {
                    $itemPayload['unit_price'] = round((float) ($ir->unit_price ?? 0), 2);
                    $itemPayload['total'] = round($lineTotal, 2);
                }
                $itemsByInvoice[(int) $ir->invoice_id][] = $itemPayload;

                $pid = (int) ($ir->product_id ?? 0);
                if ($pid > 0) {
                    if (!isset($productStats[$pid])) {
                        $productStats[$pid] = [
                            'product_id'     => $pid,
                            'product_name'   => $pName,
                            'sku'            => $ir->sku,
                            'brand'          => $ir->brand,
                            'category'       => $cat,
                            'purchase_count' => 0,
                            'invoice_set'    => [],
                            'total_qty'      => 0.0,
                            'total_spent'    => 0.0,
                        ];
                    }
                    $productStats[$pid]['invoice_set'][$ir->invoice_id] = true;
                    $productStats[$pid]['purchase_count'] = count($productStats[$pid]['invoice_set']);
                    $productStats[$pid]['total_qty'] += $qty;
                    $productStats[$pid]['total_spent'] += $lineTotal;
                }

                if (!isset($categoryStats[$cat])) {
                    $categoryStats[$cat] = [
                        'category'       => $cat,
                        'purchase_count' => 0,
                        'invoice_set'    => [],
                        'total_qty'      => 0.0,
                        'total_spent'    => 0.0,
                    ];
                }
                $categoryStats[$cat]['invoice_set'][$ir->invoice_id] = true;
                $categoryStats[$cat]['purchase_count'] = count($categoryStats[$cat]['invoice_set']);
                $categoryStats[$cat]['total_qty'] += $qty;
                $categoryStats[$cat]['total_spent'] += $lineTotal;
            }
        }

        $returns = $this->base->getSalesReturnsAndCreditNotesSummary(
            $companyId ?? (int) $customer->company_id,
            $branchId,
            Carbon::create(2000, 1, 1, 0, 0, 0, $this->base->timezone()),
            Carbon::now($this->base->timezone()),
            $customer->id
        );
        $collections = $this->base->getInwardCollections(
            $companyId ?? (int) $customer->company_id,
            $branchId,
            Carbon::create(2000, 1, 1, 0, 0, 0, $this->base->timezone()),
            Carbon::now($this->base->timezone()),
            'monthly',
            $customer->id
        );
        $outstandingMap = $access['can_view_financials']
            ? $this->base->computeCustomerOutstandingMap([$customer->id])
            : [];

        $dates = [];
        $monthlyTrends = [];
        $seasonalMonths = [];
        $netSalesSum = 0.0;
        $grossSalesSum = 0.0;
        $highestInvoice = null;
        $lowestInvoice = null;
        $timeline = [];

        foreach ($invoices as $inv) {
            $dates[] = $inv->effective_date;
            $netSalesSum += $inv->net_taxable_sales;
            $grossSalesSum += $inv->gross_total;

            $ym = substr($inv->effective_date, 0, 7);
            if (!isset($monthlyTrends[$ym])) {
                $monthlyTrends[$ym] = ['month' => $ym, 'invoice_count' => 0, 'net_sales' => 0.0, 'gross_sales' => 0.0];
            }
            $monthlyTrends[$ym]['invoice_count']++;
            $monthlyTrends[$ym]['net_sales'] += $inv->net_taxable_sales;
            $monthlyTrends[$ym]['gross_sales'] += $inv->gross_total;

            $calMonth = (int) substr($inv->effective_date, 5, 2);
            $monthLabel = Carbon::create(2026, $calMonth, 1)->format('M');
            if (!isset($seasonalMonths[$calMonth])) {
                $seasonalMonths[$calMonth] = ['month_num' => $calMonth, 'month_name' => $monthLabel, 'invoice_count' => 0, 'net_sales' => 0.0];
            }
            $seasonalMonths[$calMonth]['invoice_count']++;
            $seasonalMonths[$calMonth]['net_sales'] += $inv->net_taxable_sales;

            if ($highestInvoice === null || $inv->gross_total > $highestInvoice->gross_total) {
                $highestInvoice = $inv;
            }
            if ($lowestInvoice === null || $inv->gross_total < $lowestInvoice->gross_total) {
                $lowestInvoice = $inv;
            }

            $entry = [
                'invoice_id'     => $inv->id,
                'invoice_no'     => $inv->invoice_no,
                'invoice_date'   => $inv->effective_date,
                'due_date'       => $inv->due_date,
                'status'         => $inv->status,
                'payment_bucket' => $inv->payment_bucket,
                'items'          => $itemsByInvoice[$inv->id] ?? [],
                'item_count'     => count($itemsByInvoice[$inv->id] ?? []),
                'detail_url'     => "/invoices/{$inv->id}",
            ];
            if ($access['can_view_financials']) {
                $entry['net_sales'] = $inv->net_taxable_sales;
                $entry['tax_amount'] = $inv->tax_amount;
                $entry['invoice_total'] = $inv->gross_total;
                $entry['paid_amount'] = $inv->paid_amount;
                $entry['due_amount'] = $inv->due_amount;
            }
            $timeline[] = $entry;
        }

        // Reverse chronological for timeline UI
        $timeline = array_reverse($timeline);

        sort($dates);
        $count = count($dates);
        $firstPurchase = $count > 0 ? $dates[0] : null;
        $lastPurchase = $count > 0 ? $dates[$count - 1] : null;
        $avgInterval = $count >= 2
            ? round(((int) Carbon::parse($firstPurchase)->diffInDays(Carbon::parse($lastPurchase))) / ($count - 1), 1)
            : null;
        $daysSinceLast = $lastPurchase
            ? (int) Carbon::parse($lastPurchase)->diffInDays(Carbon::now($this->base->timezone()))
            : null;

        // Purchase frequency (invoices per month across active span)
        $spanMonths = ($firstPurchase && $lastPurchase)
            ? max(1.0, ((int) Carbon::parse($firstPurchase)->diffInDays(Carbon::parse($lastPurchase)) + 1) / 30.0)
            : 1.0;
        $purchaseFreqPerMonth = $count > 0 ? round($count / $spanMonths, 2) : 0.0;

        $lifetimeNetSales = round(max(0.0, $netSalesSum - $returns['total_taxable']), 2);
        $rules = $this->segmentation->getRules($companyId ?? (int) $customer->company_id);
        $segmentInfo = $this->segmentation->classifyCustomer([
            'total_invoices'             => $count,
            'days_since_last_purchase'   => $daysSinceLast ?? 9999,
            'days_since_first_purchase'  => $firstPurchase ? (int) Carbon::parse($firstPurchase)->diffInDays(Carbon::now($this->base->timezone())) : 9999,
            'net_revenue'                => $lifetimeNetSales,
            'avg_days_between_purchases' => $avgInterval,
        ], $rules);

        $topProducts = array_values(array_map(function ($p) use ($access) {
            $out = [
                'product_id'     => $p['product_id'],
                'product_name'   => $p['product_name'],
                'sku'            => $p['sku'],
                'brand'          => $p['brand'],
                'category'       => $p['category'],
                'purchase_count' => $p['purchase_count'],
                'total_qty'      => round($p['total_qty'], 3),
            ];
            if ($access['can_view_financials']) {
                $out['total_spent'] = round($p['total_spent'], 2);
            }
            return $out;
        }, $productStats));
        usort($topProducts, fn ($a, $b) => $b['purchase_count'] <=> $a['purchase_count'] ?: $b['total_qty'] <=> $a['total_qty']);

        $topCategories = array_values(array_map(function ($c) use ($access) {
            $out = [
                'category'       => $c['category'],
                'purchase_count' => $c['purchase_count'],
                'total_qty'      => round($c['total_qty'], 3),
            ];
            if ($access['can_view_financials']) {
                $out['total_spent'] = round($c['total_spent'], 2);
            }
            return $out;
        }, $categoryStats));
        usort($topCategories, fn ($a, $b) => $b['purchase_count'] <=> $a['purchase_count'] ?: $b['total_qty'] <=> $a['total_qty']);

        ksort($monthlyTrends);
        $monthlySeries = array_values(array_map(function ($m) use ($access) {
            $out = ['month' => $m['month'], 'invoice_count' => $m['invoice_count']];
            if ($access['can_view_financials']) {
                $out['net_sales'] = round($m['net_sales'], 2);
                $out['gross_sales'] = round($m['gross_sales'], 2);
            }
            return $out;
        }, $monthlyTrends));

        ksort($seasonalMonths);
        $seasonalSeries = array_values(array_map(function ($s) use ($access) {
            $out = [
                'month_num'     => $s['month_num'],
                'month_name'    => $s['month_name'],
                'invoice_count' => $s['invoice_count'],
            ];
            if ($access['can_view_financials']) {
                $out['net_sales'] = round($s['net_sales'], 2);
            }
            return $out;
        }, $seasonalMonths));

        $overview = [
            'total_lifetime_invoices'    => $count,
            'first_purchase'             => $firstPurchase,
            'last_purchase'              => $lastPurchase,
            'days_since_last_purchase'   => $daysSinceLast,
            'avg_purchase_interval_days' => $avgInterval,
            'purchase_frequency_monthly' => $purchaseFreqPerMonth,
            'segment'                    => $segmentInfo['segment'],
            'segment_reason'             => $segmentInfo['reason'],
            'clv_formula'                => 'Historical lifetime net sales (GST-exclusive taxable sales after discounts minus qualifying sales returns & credit notes)',
        ];

        if ($access['can_view_financials']) {
            $overview['total_lifetime_sales'] = $lifetimeNetSales;
            $overview['total_lifetime_gross'] = round($grossSalesSum, 2);
            $overview['sales_returns_total'] = round($returns['total_taxable'], 2);
            $overview['total_payments'] = round($collections['total'], 2);
            $overview['actual_outstanding_balance'] = max(0.0, round((float) ($outstandingMap[$customer->id] ?? 0.0), 2));
            $overview['average_invoice_value'] = $count > 0 ? round($lifetimeNetSales / $count, 2) : 0.0;
            $overview['customer_lifetime_value'] = $lifetimeNetSales;
            $overview['highest_value_invoice'] = $highestInvoice ? [
                'invoice_id'   => $highestInvoice->id,
                'invoice_no'   => $highestInvoice->invoice_no,
                'invoice_date' => $highestInvoice->effective_date,
                'amount'       => $highestInvoice->gross_total,
            ] : null;
            $overview['lowest_value_invoice'] = $lowestInvoice ? [
                'invoice_id'   => $lowestInvoice->id,
                'invoice_no'   => $lowestInvoice->invoice_no,
                'invoice_date' => $lowestInvoice->effective_date,
                'amount'       => $lowestInvoice->gross_total,
            ] : null;
        }

        return [
            'customer' => [
                'id'                      => $customer->id,
                'name'                    => $customer->name,
                'type'                    => $customer->type,
                'phone'                   => $customer->phone ?: $customer->contact_no,
                'whatsapp_number'         => $customer->effective_whats_app_number,
                'whatsapp_consent_status' => $customer->whatsapp_consent_status ?? 'unconfirmed',
                'email'                   => $customer->email,
                'gst_number'              => $customer->gst_number,
                'company'                 => $customer->company?->name,
                'branch'                  => $customer->branch?->name,
                'billing_city'            => $customer->billing_city,
                'billing_state'           => $customer->billing_state,
            ],
            'overview'          => $overview,
            'purchase_timeline' => $timeline,
            'behaviour'         => [
                'top_products'    => array_slice($topProducts, 0, 15),
                'top_categories'  => array_slice($topCategories, 0, 10),
                'monthly_trends'  => $monthlySeries,
                'seasonal_months' => $seasonalSeries,
            ],
            'access'            => $access,
        ];
    }

    /**
     * Customer Retention Opportunity List (4 actionable buckets).
     */
    public function getFollowUpOpportunities(array $filters, ?User $user = null): array
    {
        [$companyId, $branchId] = $this->base->resolveTenantScope($filters, $user);
        $access = $this->base->resolveAccessFlags($user);
        $rules = $this->segmentation->getRules($companyId);

        $inactivityDays = max(7, (int) ($filters['inactivity_days'] ?? $rules['inactivity_days'] ?? 60));
        $highValMin = (float) ($rules['high_value_min_revenue'] ?? 50000.0);
        $atRiskMult = (float) ($rules['at_risk_multiplier'] ?? 1.5);
        $today = Carbon::now($this->base->timezone());
        $todayStr = $today->toDateString();

        $allInvoices = $this->base->fetchInvoicesWithFinancials($companyId, $branchId, null, $today, $filters);
        $returns = $this->base->getSalesReturnsAndCreditNotesSummary(
            $companyId,
            $branchId,
            Carbon::create(2000, 1, 1, 0, 0, 0, $this->base->timezone()),
            $today
        );
        $userNames = DB::table('users')->pluck('name', 'id')->all();

        $grouped = [];
        foreach ($allInvoices as $inv) {
            if ($inv->is_walk_in || !$inv->customer_id) continue;
            $cid = $inv->customer_id;
            if (!isset($grouped[$cid])) {
                $grouped[$cid] = [
                    'customer_id'             => $cid,
                    'customer_name'           => $inv->customer_name,
                    'phone'                   => $inv->customer_phone,
                    'whatsapp_number'         => $inv->whatsapp_number,
                    'whatsapp_consent_status' => $inv->whatsapp_consent_status,
                    'salesperson_id'          => $inv->salesperson_id,
                    'dates'                   => [],
                    'total_invoices'          => 0,
                    'net_sales'               => 0.0,
                ];
            }
            $grouped[$cid]['dates'][] = $inv->effective_date;
            $grouped[$cid]['total_invoices']++;
            $grouped[$cid]['net_sales'] += $inv->net_taxable_sales;
        }

        $outstandingMap = $access['can_view_financials']
            ? $this->base->computeCustomerOutstandingMap(array_keys($grouped))
            : [];

        $dueForFollowup = [];
        $atRisk = [];
        $highValueInactive = [];
        $newNoRepeat = [];

        foreach ($grouped as $cid => $g) {
            $dates = $g['dates'];
            sort($dates);
            $lastDate = $dates[count($dates) - 1];
            $firstDate = $dates[0];
            $daysSinceLast = (int) Carbon::parse($lastDate)->diffInDays(Carbon::parse($todayStr));
            $avgInterval = $g['total_invoices'] >= 2
                ? round(((int) Carbon::parse($firstDate)->diffInDays(Carbon::parse($lastDate))) / ($g['total_invoices'] - 1), 1)
                : null;
            $netRev = round(max(0.0, $g['net_sales'] - (float) ($returns['by_customer'][$cid] ?? 0.0)), 2);

            $item = [
                'customer_id'             => $cid,
                'customer_name'           => $g['customer_name'],
                'phone'                   => $g['phone'],
                'whatsapp_number'         => $g['whatsapp_number'],
                'whatsapp_consent_status' => $g['whatsapp_consent_status'],
                'last_purchase'           => $lastDate,
                'days_since_last_purchase'=> $daysSinceLast,
                'total_invoices'          => $g['total_invoices'],
                'avg_purchase_interval'   => $avgInterval,
                'assigned_salesperson_id' => $g['salesperson_id'],
                'assigned_salesperson'    => $g['salesperson_id'] ? ($userNames[$g['salesperson_id']] ?? ('User #' . $g['salesperson_id'])) : 'Unassigned',
            ];

            if ($access['can_view_financials']) {
                $item['historical_revenue'] = $netRev;
                $item['outstanding_balance'] = max(0.0, round((float) ($outstandingMap[$cid] ?? 0.0), 2));
            }

            // 1. Due for Follow-up: repeat customer within [0.85 * avg_interval, 1.5 * avg_interval]
            if ($avgInterval !== null && $avgInterval >= 3 && $daysSinceLast >= ($avgInterval * 0.85) && $daysSinceLast <= ($avgInterval * $atRiskMult)) {
                $dueForFollowup[] = array_merge($item, [
                    'opportunity_type' => 'due_for_followup',
                    'reason'           => "Expected order window (~every " . round($avgInterval) . " days; {$daysSinceLast} days elapsed).",
                ]);
            }

            // 2. At-Risk: regular repeat buyer overdue beyond avg_interval * atRiskMult
            if ($avgInterval !== null && $avgInterval > 0 && $daysSinceLast > ($avgInterval * $atRiskMult) && $daysSinceLast <= ($rules['lost_days'] ?? 180)) {
                $atRisk[] = array_merge($item, [
                    'opportunity_type' => 'at_risk',
                    'reason'           => "Overdue against usual " . round($avgInterval) . "-day cycle ({$daysSinceLast} days since last order).",
                ]);
            }

            // 3. High-Value Inactive: historical revenue >= threshold & days_since_last > inactivityDays
            if ($netRev >= $highValMin && $daysSinceLast > $inactivityDays) {
                $highValueInactive[] = array_merge($item, [
                    'opportunity_type' => 'high_value_inactive',
                    'reason'           => "High-value account inactive for {$daysSinceLast} days.",
                ]);
            }

            // 4. New Without Repeat: single purchase > 14 days ago
            if ($g['total_invoices'] === 1 && $daysSinceLast >= 14) {
                $newNoRepeat[] = array_merge($item, [
                    'opportunity_type' => 'new_without_repeat',
                    'reason'           => "One-time buyer from {$lastDate} ({$daysSinceLast} days ago) with no second order yet.",
                ]);
            }
        }

        usort($dueForFollowup, fn ($a, $b) => $b['days_since_last_purchase'] <=> $a['days_since_last_purchase']);
        usort($atRisk, fn ($a, $b) => $b['days_since_last_purchase'] <=> $a['days_since_last_purchase']);
        usort($highValueInactive, fn ($a, $b) => ($b['historical_revenue'] ?? $b['total_invoices']) <=> ($a['historical_revenue'] ?? $a['total_invoices']));
        usort($newNoRepeat, fn ($a, $b) => $b['days_since_last_purchase'] <=> $a['days_since_last_purchase']);

        return [
            'counts' => [
                'due_for_followup'    => count($dueForFollowup),
                'at_risk'             => count($atRisk),
                'high_value_inactive' => count($highValueInactive),
                'new_without_repeat'  => count($newNoRepeat),
            ],
            'due_for_followup'    => array_slice($dueForFollowup, 0, 100),
            'at_risk'             => array_slice($atRisk, 0, 100),
            'high_value_inactive' => array_slice($highValueInactive, 0, 100),
            'new_without_repeat'  => array_slice($newNoRepeat, 0, 100),
            'access'              => $access,
        ];
    }

    /**
     * Create an actual CRM follow-up task from the retention opportunity list.
     */
    public function createFollowUpTask(array $payload, User $actor): CrmFollowUpTask
    {
        $customer = Customer::findOrFail((int) $payload['customer_id']);
        [$scopedCompanyId, $scopedBranchId] = $this->base->resolveTenantScope([
            'company_id' => $customer->company_id,
            'branch_id'  => $customer->branch_id,
        ], $actor);

        return CrmFollowUpTask::create([
            'company_id'     => $scopedCompanyId ?? $customer->company_id,
            'branch_id'      => $scopedBranchId ?? $customer->branch_id,
            'customer_id'    => $customer->id,
            'assigned_to'    => !empty($payload['assigned_to']) ? (int) $payload['assigned_to'] : ($customer->salesperson_id ?? $actor->id),
            'created_by'     => $actor->id,
            'title'          => trim((string) $payload['title']),
            'task_type'      => (string) ($payload['task_type'] ?? 'retention_follow_up'),
            'priority'       => (string) ($payload['priority'] ?? 'medium'),
            'status'         => 'open',
            'source_segment' => $payload['source_segment'] ?? null,
            'due_date'       => $payload['due_date'] ?? Carbon::now($this->base->timezone())->addDays(2)->toDateString(),
            'notes'          => $payload['notes'] ?? null,
        ])->load(['customer:id,name,phone', 'assignee:id,name', 'creator:id,name']);
    }
}
