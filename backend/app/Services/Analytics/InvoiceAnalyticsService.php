<?php

namespace App\Services\Analytics;

use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

class InvoiceAnalyticsService
{
    public function __construct(protected AnalyticsBaseService $base)
    {
    }

    /**
     * Filter an already-fetched invoice collection by payment_status and customer_cohort_type.
     *
     * @param \Illuminate\Support\Collection<int, object> $invoices
     * @param array<int, array<string, mixed>> $historyIndex
     * @return \Illuminate\Support\Collection<int, object>
     */
    protected function applyPostFilters($invoices, array $filters, array $historyIndex, string $fromStr, string $toStr)
    {
        $payStatus = strtolower(trim((string) ($filters['payment_status'] ?? 'all')));
        $cohortType = strtolower(trim((string) ($filters['customer_cohort_type'] ?? 'all')));
        $search = mb_strtolower(trim((string) ($filters['search'] ?? '')));

        return $invoices->filter(function ($inv) use ($payStatus, $cohortType, $search, $historyIndex, $fromStr, $toStr) {
            if ($payStatus !== '' && $payStatus !== 'all' && $inv->payment_bucket !== $payStatus) {
                return false;
            }

            if ($cohortType === 'new' || $cohortType === 'returning') {
                if ($inv->is_walk_in || !$inv->customer_id || !isset($historyIndex[$inv->customer_id])) {
                    return false;
                }
                $h = $historyIndex[$inv->customer_id];
                $isNew = $h['first_date'] >= $fromStr && $h['first_date'] <= $toStr && $h['count_before_from'] === 0;
                if ($cohortType === 'new' && !$isNew) return false;
                if ($cohortType === 'returning' && $isNew) return false;
            }

            if ($search !== '') {
                $match = str_contains(mb_strtolower($inv->invoice_no), $search)
                    || str_contains(mb_strtolower($inv->customer_name), $search)
                    || str_contains(mb_strtolower((string) ($inv->customer_phone ?? '')), $search);
                if (!$match) return false;
            }

            return true;
        })->values();
    }

    /**
     * Invoice Analytics Overview KPIs + previous period comparison.
     */
    public function getOverview(array $filters, ?User $user = null): array
    {
        [$companyId, $branchId] = $this->base->resolveTenantScope($filters, $user);
        $access = $this->base->resolveAccessFlags($user);
        $ranges = $this->base->resolveDateRanges($filters);

        $cacheContext = [
            'company_id' => $companyId,
            'branch_id'  => $branchId,
            'from'       => $ranges['from']->toDateString(),
            'to'         => $ranges['to']->toDateString(),
            'prev_from'  => $ranges['prev_from']->toDateString(),
            'prev_to'    => $ranges['prev_to']->toDateString(),
            'fin'        => $access['can_view_financials'],
            'filters'    => array_intersect_key($filters, array_flip([
                'customer_id', 'customer_type', 'salesperson_id', 'product_id', 'category',
                'brand', 'invoice_status', 'payment_status', 'customer_cohort_type', 'search',
            ])),
        ];

        return AnalyticsCacheService::rememberScoped('invoices_overview', $cacheContext, function () use ($companyId, $branchId, $ranges, $filters, $access) {
            $curr = $this->computeInvoiceWindowSummary($companyId, $branchId, $ranges['from'], $ranges['to'], $ranges['days'], $filters);
            $prevDays = max(1, (int) $ranges['prev_from']->copy()->startOfDay()->diffInDays($ranges['prev_to']->copy()->startOfDay()) + 1);
            $prev = $this->computeInvoiceWindowSummary($companyId, $branchId, $ranges['prev_from'], $ranges['prev_to'], $prevDays, $filters);

            $kpis = [
                'total_finalized_invoices'       => $this->cmp($curr['total_finalized_invoices'], $prev['total_finalized_invoices']),
                'avg_daily_invoice_count'        => $this->cmp($curr['avg_daily_invoice_count'], $prev['avg_daily_invoice_count']),
                'new_customer_invoice_count'     => $this->cmp($curr['new_customer_invoice_count'], $prev['new_customer_invoice_count']),
                'returning_customer_invoice_count'=> $this->cmp($curr['returning_customer_invoice_count'], $prev['returning_customer_invoice_count']),
                'walk_in_invoice_count'          => $this->cmp($curr['walk_in_invoice_count'], $prev['walk_in_invoice_count']),
                'paid_invoices'                  => $this->cmp($curr['paid_invoices'], $prev['paid_invoices']),
                'partially_paid_invoices'        => $this->cmp($curr['partially_paid_invoices'], $prev['partially_paid_invoices']),
                'unpaid_invoices'                => $this->cmp($curr['unpaid_invoices'], $prev['unpaid_invoices']),
                'overdue_invoices'               => $this->cmp($curr['overdue_invoices'], $prev['overdue_invoices']),
            ];

            if ($access['can_view_financials']) {
                $kpis['total_invoice_value'] = $this->cmp($curr['total_invoice_value'], $prev['total_invoice_value']);
                $kpis['net_sales'] = $this->cmp($curr['net_sales'], $prev['net_sales']);
                $kpis['total_tax'] = $this->cmp($curr['total_tax'], $prev['total_tax']);
                $kpis['discounts'] = $this->cmp($curr['discounts'], $prev['discounts']);
                $kpis['sales_returns_credit_notes'] = $this->cmp($curr['sales_returns_credit_notes'], $prev['sales_returns_credit_notes']);
                $kpis['cash_collections'] = $this->cmp($curr['cash_collections'], $prev['cash_collections']);
                $kpis['outstanding_receivables'] = $this->cmp($curr['outstanding_receivables'], $prev['outstanding_receivables']);
                $kpis['average_invoice_value'] = $this->cmp($curr['average_invoice_value'], $prev['average_invoice_value']);
                $kpis['highest_value_invoice'] = $curr['highest_value_invoice'];
                $kpis['lowest_value_invoice'] = $curr['lowest_value_invoice'];
                $kpis['avg_daily_sales'] = $this->cmp($curr['avg_daily_sales'], $prev['avg_daily_sales']);
            }

            return [
                'period' => [
                    'from'         => $ranges['from']->toDateString(),
                    'to'           => $ranges['to']->toDateString(),
                    'prev_from'    => $ranges['prev_from']->toDateString(),
                    'prev_to'      => $ranges['prev_to']->toDateString(),
                    'days'         => $ranges['days'],
                    'amount_basis' => 'Distinguishes gross_invoice_value (incl. GST), net_sales (GST-exclusive after discounts & returns), cash_collections (payments), and outstanding_receivables.',
                ],
                'kpis'   => $kpis,
                'access' => $access,
            ];
        });
    }

    protected function computeInvoiceWindowSummary(
        ?int $companyId,
        ?int $branchId,
        Carbon $from,
        Carbon $to,
        int $days,
        array $filters
    ): array {
        $fromStr = $from->toDateString();
        $toStr = $to->toDateString();
        $historyIndex = $this->base->getCustomerHistoryIndex($companyId, $branchId, $from, $to);
        $rawInvoices = $this->base->fetchInvoicesWithFinancials($companyId, $branchId, $from, $to, $filters);
        $invoices = $this->applyPostFilters($rawInvoices, $filters, $historyIndex, $fromStr, $toStr);

        $returns = $this->base->getSalesReturnsAndCreditNotesSummary(
            $companyId,
            $branchId,
            $from,
            $to,
            !empty($filters['customer_id']) ? (int) $filters['customer_id'] : null
        );
        $collections = $this->base->getInwardCollections(
            $companyId,
            $branchId,
            $from,
            $to,
            'monthly',
            !empty($filters['customer_id']) ? (int) $filters['customer_id'] : null
        );

        $count = $invoices->count();
        $grossTotal = 0.0;
        $netBeforeRet = 0.0;
        $tax = 0.0;
        $discount = 0.0;
        $outstandingReceivables = 0.0;

        $newInvCount = 0;
        $retInvCount = 0;
        $walkInInvCount = 0;
        $paidCount = 0;
        $partialCount = 0;
        $unpaidCount = 0;
        $overdueCount = 0;
        $highest = null;
        $lowest = null;

        foreach ($invoices as $inv) {
            $grossTotal += $inv->gross_total;
            $netBeforeRet += $inv->net_taxable_sales;
            $tax += $inv->tax_amount;
            $discount += $inv->discount_amount;
            $outstandingReceivables += $inv->due_amount;

            if ($inv->is_walk_in || !$inv->customer_id || !isset($historyIndex[$inv->customer_id])) {
                $walkInInvCount++;
            } else {
                $h = $historyIndex[$inv->customer_id];
                if ($h['first_date'] >= $fromStr && $h['first_date'] <= $toStr && $h['count_before_from'] === 0) {
                    $newInvCount++;
                } else {
                    $retInvCount++;
                }
            }

            match ($inv->payment_bucket) {
                'paid'    => $paidCount++,
                'partial' => $partialCount++,
                'overdue' => $overdueCount++,
                default   => $unpaidCount++,
            };

            if ($highest === null || $inv->gross_total > $highest['amount']) {
                $highest = ['invoice_id' => $inv->id, 'invoice_no' => $inv->invoice_no, 'amount' => $inv->gross_total, 'date' => $inv->effective_date];
            }
            if ($lowest === null || $inv->gross_total < $lowest['amount']) {
                $lowest = ['invoice_id' => $inv->id, 'invoice_no' => $inv->invoice_no, 'amount' => $inv->gross_total, 'date' => $inv->effective_date];
            }
        }

        $netSales = max(0.0, $netBeforeRet - $returns['total_taxable']);

        return [
            'total_finalized_invoices'         => $count,
            'total_invoice_value'              => round($grossTotal, 2),
            'net_sales'                        => round($netSales, 2),
            'total_tax'                        => round($tax, 2),
            'discounts'                        => round($discount, 2),
            'sales_returns_credit_notes'       => round($returns['total_taxable'], 2),
            'cash_collections'                 => round($collections['total'], 2),
            'outstanding_receivables'          => round($outstandingReceivables, 2),
            'average_invoice_value'            => $count > 0 ? round($netSales / $count, 2) : 0.0,
            'highest_value_invoice'            => $highest,
            'lowest_value_invoice'             => $lowest,
            'avg_daily_invoice_count'          => round($count / $days, 2),
            'avg_daily_sales'                  => round($netSales / $days, 2),
            'new_customer_invoice_count'       => $newInvCount,
            'returning_customer_invoice_count' => $retInvCount,
            'walk_in_invoice_count'            => $walkInInvCount,
            'paid_invoices'                    => $paidCount,
            'partially_paid_invoices'          => $partialCount,
            'unpaid_invoices'                  => $unpaidCount,
            'overdue_invoices'                 => $overdueCount,
        ];
    }

    protected function cmp(float|int $cur, float|int $prev): array
    {
        return [
            'value'      => $cur,
            'previous'   => $prev,
            'change_pct' => $this->base->pctChange($cur, $prev),
        ];
    }

    /**
     * Invoice Trends, Distributions, Salesperson Performance, Branch Performance & Category Contribution.
     */
    public function getTrends(array $filters, ?User $user = null): array
    {
        [$companyId, $branchId] = $this->base->resolveTenantScope($filters, $user);
        $access = $this->base->resolveAccessFlags($user);
        $ranges = $this->base->resolveDateRanges($filters);
        $groupBy = in_array($filters['group_by'] ?? 'monthly', ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'], true)
            ? (string) $filters['group_by']
            : 'monthly';

        $fromStr = $ranges['from']->toDateString();
        $toStr = $ranges['to']->toDateString();

        $historyIndex = $this->base->getCustomerHistoryIndex($companyId, $branchId, $ranges['from'], $ranges['to']);
        $rawInvoices = $this->base->fetchInvoicesWithFinancials($companyId, $branchId, $ranges['from'], $ranges['to'], $filters);
        $invoices = $this->applyPostFilters($rawInvoices, $filters, $historyIndex, $fromStr, $toStr);
        $collections = $this->base->getInwardCollections($companyId, $branchId, $ranges['from'], $ranges['to'], $groupBy);

        $buckets = $this->base->generatePeriodBuckets($ranges['from'], $ranges['to'], $groupBy);
        $seriesMap = [];
        foreach ($buckets as $b) {
            $seriesMap[$b] = [
                'period'            => $b,
                'invoice_count'     => 0,
                'new_invoices'      => 0,
                'returning_invoices'=> 0,
                'walk_in_invoices'  => 0,
                'gross_value'       => 0.0,
                'net_sales'         => 0.0,
                'collections'       => (float) ($collections['by_period'][$b] ?? 0.0),
            ];
        }

        // Value distribution buckets (based on gross_total)
        $distBuckets = [
            '0 - 1,000'        => ['range' => '0 - 1,000', 'count' => 0, 'total_value' => 0.0],
            '1,001 - 5,000'    => ['range' => '1,001 - 5,000', 'count' => 0, 'total_value' => 0.0],
            '5,001 - 25,000'   => ['range' => '5,001 - 25,000', 'count' => 0, 'total_value' => 0.0],
            '25,001 - 1,00,000'=> ['range' => '25,001 - 1,00,000', 'count' => 0, 'total_value' => 0.0],
            '1,00,000+'        => ['range' => '1,00,000+', 'count' => 0, 'total_value' => 0.0],
        ];

        $salespersonPerf = [];
        $branchPerf = [];
        $userNames = DB::table('users')->pluck('name', 'id')->all();
        $branchNames = DB::table('branches')->pluck('name', 'id')->all();

        foreach ($invoices as $inv) {
            $b = $this->base->formatPeriodKey($inv->effective_date, $groupBy);
            if (!isset($seriesMap[$b])) {
                $seriesMap[$b] = [
                    'period'            => $b,
                    'invoice_count'     => 0,
                    'new_invoices'      => 0,
                    'returning_invoices'=> 0,
                    'walk_in_invoices'  => 0,
                    'gross_value'       => 0.0,
                    'net_sales'         => 0.0,
                    'collections'       => (float) ($collections['by_period'][$b] ?? 0.0),
                ];
            }

            $seriesMap[$b]['invoice_count']++;
            $seriesMap[$b]['gross_value'] += $inv->gross_total;
            $seriesMap[$b]['net_sales'] += $inv->net_taxable_sales;

            $isNew = false;
            $isRet = false;
            if ($inv->is_walk_in || !$inv->customer_id || !isset($historyIndex[$inv->customer_id])) {
                $seriesMap[$b]['walk_in_invoices']++;
            } else {
                $h = $historyIndex[$inv->customer_id];
                if ($h['first_date'] >= $fromStr && $h['first_date'] <= $toStr && $h['count_before_from'] === 0) {
                    $seriesMap[$b]['new_invoices']++;
                    $isNew = true;
                } else {
                    $seriesMap[$b]['returning_invoices']++;
                    $isRet = true;
                }
            }

            // Distribution
            $v = $inv->gross_total;
            $dKey = match (true) {
                $v <= 1000   => '0 - 1,000',
                $v <= 5000   => '1,001 - 5,000',
                $v <= 25000  => '5,001 - 25,000',
                $v <= 100000 => '25,001 - 1,00,000',
                default      => '1,00,000+',
            };
            $distBuckets[$dKey]['count']++;
            $distBuckets[$dKey]['total_value'] += $v;

            // Salesperson
            if ($access['can_view_salesperson']) {
                $spId = $inv->salesperson_id ?? 0;
                $spName = $spId > 0 ? ($userNames[$spId] ?? "User #{$spId}") : 'Unassigned';
                if (!isset($salespersonPerf[$spId])) {
                    $salespersonPerf[$spId] = [
                        'salesperson_id'     => $spId > 0 ? $spId : null,
                        'salesperson_name'   => $spName,
                        'invoice_count'      => 0,
                        'returning_invoices' => 0,
                        'new_invoices'       => 0,
                        'net_sales'          => 0.0,
                        'gross_total'        => 0.0,
                        'collected'          => 0.0,
                    ];
                }
                $salespersonPerf[$spId]['invoice_count']++;
                if ($isRet) $salespersonPerf[$spId]['returning_invoices']++;
                if ($isNew) $salespersonPerf[$spId]['new_invoices']++;
                $salespersonPerf[$spId]['net_sales'] += $inv->net_taxable_sales;
                $salespersonPerf[$spId]['gross_total'] += $inv->gross_total;
                $salespersonPerf[$spId]['collected'] += $inv->paid_amount;
            }

            // Branch
            if ($access['can_view_branch']) {
                $brId = $inv->branch_id ?? 0;
                $brName = $brId > 0 ? ($branchNames[$brId] ?? "Branch #{$brId}") : 'Head Office / Unassigned';
                if (!isset($branchPerf[$brId])) {
                    $branchPerf[$brId] = [
                        'branch_id'          => $brId > 0 ? $brId : null,
                        'branch_name'        => $brName,
                        'invoice_count'      => 0,
                        'returning_invoices' => 0,
                        'net_sales'          => 0.0,
                        'gross_total'        => 0.0,
                        'outstanding'        => 0.0,
                    ];
                }
                $branchPerf[$brId]['invoice_count']++;
                if ($isRet) $branchPerf[$brId]['returning_invoices']++;
                $branchPerf[$brId]['net_sales'] += $inv->net_taxable_sales;
                $branchPerf[$brId]['gross_total'] += $inv->gross_total;
                $branchPerf[$brId]['outstanding'] += $inv->due_amount;
            }
        }

        // Product / category contribution from invoice_items for these filtered invoice IDs
        // Fetch item rows in chunks and aggregate in PHP to avoid MySQL ONLY_FULL_GROUP_BY (1055)
        // on COALESCE(...) expressions and oversized WHERE IN lists.
        $categoryContribution = [];
        $invoiceIds = $invoices->pluck('id')->all();
        if (!empty($invoiceIds)) {
            $hasCat = $this->base->hasColumn('products', 'category');
            $selectCols = [
                'invoice_items.invoice_id',
                'invoice_items.quantity',
                'invoice_items.subtotal',
                'invoice_items.discount_amount',
                'invoice_items.unit_price',
                'products.brand as product_brand',
            ];
            if ($hasCat) {
                $selectCols[] = 'products.category as product_category';
            }

            $categoryBuckets = [];
            foreach (array_chunk($invoiceIds, 500) as $idChunk) {
                $itemRows = DB::table('invoice_items')
                    ->leftJoin('products', 'products.id', '=', 'invoice_items.product_id')
                    ->whereIn('invoice_items.invoice_id', $idChunk)
                    ->select($selectCols)
                    ->get();

                foreach ($itemRows as $row) {
                    $rawCat = $hasCat ? trim((string) ($row->product_category ?? '')) : '';
                    $rawBrand = trim((string) ($row->product_brand ?? ''));
                    $catName = $rawCat !== '' ? $rawCat : ($rawBrand !== '' ? $rawBrand : 'Uncategorized');

                    if (!isset($categoryBuckets[$catName])) {
                        $categoryBuckets[$catName] = [
                            'invoice_ids' => [],
                            'total_qty'   => 0.0,
                            'net_sales'   => 0.0,
                        ];
                    }

                    $categoryBuckets[$catName]['invoice_ids'][(int) $row->invoice_id] = true;
                    $qty = (float) ($row->quantity ?? 0);
                    $sub = (float) ($row->subtotal ?? 0);
                    $disc = (float) ($row->discount_amount ?? 0);
                    $unitPrice = (float) ($row->unit_price ?? 0);
                    $lineNet = $sub > 0 ? ($sub - $disc) : ($qty * $unitPrice);

                    $categoryBuckets[$catName]['total_qty'] += $qty;
                    $categoryBuckets[$catName]['net_sales'] += $lineNet;
                }
            }

            uasort($categoryBuckets, fn ($a, $b) => $b['net_sales'] <=> $a['net_sales']);
            foreach (array_slice($categoryBuckets, 0, 15, true) as $catName => $bucket) {
                $item = [
                    'category'      => (string) $catName,
                    'invoice_count' => count($bucket['invoice_ids']),
                    'total_qty'     => round($bucket['total_qty'], 3),
                ];
                if ($access['can_view_financials']) {
                    $item['net_sales'] = round(max(0.0, $bucket['net_sales']), 2);
                }
                $categoryContribution[] = $item;
            }
        }

        $series = [];
        foreach ($seriesMap as $row) {
            $point = [
                'period'             => $row['period'],
                'invoice_count'      => $row['invoice_count'],
                'new_invoices'       => $row['new_invoices'],
                'returning_invoices' => $row['returning_invoices'],
                'walk_in_invoices'   => $row['walk_in_invoices'],
            ];
            if ($access['can_view_financials']) {
                $point['gross_value'] = round($row['gross_value'], 2);
                $point['net_sales'] = round($row['net_sales'], 2);
                $point['avg_invoice_value'] = $row['invoice_count'] > 0 ? round($row['net_sales'] / $row['invoice_count'], 2) : 0.0;
                $point['collections'] = round($row['collections'], 2);
            }
            $series[] = $point;
        }

        $distribution = array_values(array_map(function ($d) use ($access) {
            $out = ['range' => $d['range'], 'count' => $d['count']];
            if ($access['can_view_financials']) {
                $out['total_value'] = round($d['total_value'], 2);
            }
            return $out;
        }, $distBuckets));

        $spOut = array_values(array_map(function ($sp) use ($access) {
            $out = [
                'salesperson_id'     => $sp['salesperson_id'],
                'salesperson_name'   => $sp['salesperson_name'],
                'invoice_count'      => $sp['invoice_count'],
                'returning_invoices' => $sp['returning_invoices'],
                'new_invoices'       => $sp['new_invoices'],
            ];
            if ($access['can_view_financials']) {
                $out['net_sales'] = round($sp['net_sales'], 2);
                $out['gross_total'] = round($sp['gross_total'], 2);
                $out['collected'] = round($sp['collected'], 2);
                $out['avg_invoice_value'] = $sp['invoice_count'] > 0 ? round($sp['net_sales'] / $sp['invoice_count'], 2) : 0.0;
            }
            return $out;
        }, $salespersonPerf));
        usort($spOut, fn ($a, $b) => ($b['net_sales'] ?? $b['invoice_count']) <=> ($a['net_sales'] ?? $a['invoice_count']));

        $brOut = array_values(array_map(function ($br) use ($access) {
            $out = [
                'branch_id'          => $br['branch_id'],
                'branch_name'        => $br['branch_name'],
                'invoice_count'      => $br['invoice_count'],
                'returning_invoices' => $br['returning_invoices'],
            ];
            if ($access['can_view_financials']) {
                $out['net_sales'] = round($br['net_sales'], 2);
                $out['gross_total'] = round($br['gross_total'], 2);
                $out['outstanding'] = round($br['outstanding'], 2);
            }
            return $out;
        }, $branchPerf));
        usort($brOut, fn ($a, $b) => ($b['net_sales'] ?? $b['invoice_count']) <=> ($a['net_sales'] ?? $a['invoice_count']));

        return [
            'group_by'               => $groupBy,
            'series'                 => $series,
            'value_distribution'     => $distribution,
            'salesperson_performance'=> $spOut,
            'branch_performance'     => $brOut,
            'category_contribution'  => $categoryContribution,
            'access'                 => $access,
        ];
    }

    /**
     * Payment collection analysis & paginated filtered invoice drill-down table.
     */
    public function getPaymentAnalysis(array $filters, ?User $user = null): array
    {
        [$companyId, $branchId] = $this->base->resolveTenantScope($filters, $user);
        $access = $this->base->resolveAccessFlags($user);
        $ranges = $this->base->resolveDateRanges($filters);

        $fromStr = $ranges['from']->toDateString();
        $toStr = $ranges['to']->toDateString();
        $historyIndex = $this->base->getCustomerHistoryIndex($companyId, $branchId, $ranges['from'], $ranges['to']);
        $rawInvoices = $this->base->fetchInvoicesWithFinancials($companyId, $branchId, $ranges['from'], $ranges['to'], $filters);
        $invoices = $this->applyPostFilters($rawInvoices, $filters, $historyIndex, $fromStr, $toStr);
        $collections = $this->base->getInwardCollections($companyId, $branchId, $ranges['from'], $ranges['to']);

        $statusBreakdown = [
            'paid'    => ['status' => 'paid', 'count' => 0, 'total_amount' => 0.0, 'paid_amount' => 0.0, 'due_amount' => 0.0],
            'partial' => ['status' => 'partial', 'count' => 0, 'total_amount' => 0.0, 'paid_amount' => 0.0, 'due_amount' => 0.0],
            'unpaid'  => ['status' => 'unpaid', 'count' => 0, 'total_amount' => 0.0, 'paid_amount' => 0.0, 'due_amount' => 0.0],
            'overdue' => ['status' => 'overdue', 'count' => 0, 'total_amount' => 0.0, 'paid_amount' => 0.0, 'due_amount' => 0.0],
        ];

        $totalBilled = 0.0;
        $totalAllocatedPaid = 0.0;
        $totalDue = 0.0;
        $rows = [];

        $userNames = DB::table('users')->pluck('name', 'id')->all();
        $branchNames = DB::table('branches')->pluck('name', 'id')->all();

        foreach ($invoices as $inv) {
            $b = $inv->payment_bucket;
            $statusBreakdown[$b]['count']++;
            $statusBreakdown[$b]['total_amount'] += $inv->gross_total;
            $statusBreakdown[$b]['paid_amount'] += $inv->paid_amount;
            $statusBreakdown[$b]['due_amount'] += $inv->due_amount;

            $totalBilled += $inv->gross_total;
            $totalAllocatedPaid += $inv->paid_amount;
            $totalDue += $inv->due_amount;

            $cohort = 'Walk-in';
            if (!$inv->is_walk_in && $inv->customer_id && isset($historyIndex[$inv->customer_id])) {
                $h = $historyIndex[$inv->customer_id];
                $cohort = ($h['first_date'] >= $fromStr && $h['first_date'] <= $toStr && $h['count_before_from'] === 0)
                    ? 'New'
                    : 'Returning';
            }

            $item = [
                'invoice_id'       => $inv->id,
                'invoice_no'       => $inv->invoice_no,
                'invoice_date'     => $inv->effective_date,
                'due_date'         => $inv->due_date,
                'customer_id'      => $inv->customer_id,
                'customer_name'    => $inv->customer_name,
                'customer_cohort'  => $cohort,
                'branch_name'      => $inv->branch_id ? ($branchNames[$inv->branch_id] ?? "Branch #{$inv->branch_id}") : '—',
                'salesperson_name' => $inv->salesperson_id ? ($userNames[$inv->salesperson_id] ?? "User #{$inv->salesperson_id}") : 'Unassigned',
                'status'           => $inv->status,
                'payment_bucket'   => $inv->payment_bucket,
                'is_overdue'       => $inv->is_overdue,
            ];

            if ($access['can_view_financials']) {
                $item['net_sales'] = $inv->net_taxable_sales;
                $item['discount_amount'] = $inv->discount_amount;
                $item['tax_amount'] = $inv->tax_amount;
                $item['total_amount'] = $inv->gross_total;
                $item['paid_amount'] = $inv->paid_amount;
                $item['due_amount'] = $inv->due_amount;
            }

            $rows[] = $item;
        }

        $sortBy = (string) ($filters['sort_by'] ?? 'invoice_date');
        $sortDir = strtolower((string) ($filters['sort_dir'] ?? 'desc')) === 'asc' ? 1 : -1;
        usort($rows, function ($a, $b) use ($sortBy, $sortDir) {
            $va = $a[$sortBy] ?? '';
            $vb = $b[$sortBy] ?? '';
            if ($va === $vb) return $b['invoice_id'] <=> $a['invoice_id'];
            return ($va <=> $vb) * $sortDir;
        });

        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = min(200, max(1, (int) ($filters['per_page'] ?? 25)));
        $total = count($rows);

        return [
            'status_breakdown' => array_values(array_map(function ($s) use ($access) {
                $out = ['status' => $s['status'], 'count' => $s['count']];
                if ($access['can_view_financials']) {
                    $out['total_amount'] = round($s['total_amount'], 2);
                    $out['paid_amount'] = round($s['paid_amount'], 2);
                    $out['due_amount'] = round($s['due_amount'], 2);
                }
                return $out;
            }, $statusBreakdown)),
            'payment_methods' => $access['can_view_financials'] ? $collections['by_method'] : [],
            'summary' => $access['can_view_financials'] ? [
                'total_billed'           => round($totalBilled, 2),
                'allocated_paid'         => round($totalAllocatedPaid, 2),
                'cash_collections'       => round($collections['total'], 2),
                'outstanding_receivables'=> round($totalDue, 2),
                'collection_rate_pct'    => $totalBilled > 0 ? round(($totalAllocatedPaid / $totalBilled) * 100, 2) : null,
            ] : [],
            'invoices' => array_slice($rows, ($page - 1) * $perPage, $perPage),
            'meta'     => [
                'current_page' => $page,
                'per_page'     => $perPage,
                'total'        => $total,
                'last_page'    => max(1, (int) ceil($total / $perPage)),
            ],
            'access'   => $access,
        ];
    }
}
