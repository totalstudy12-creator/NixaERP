<?php

namespace App\Services\Analytics;

use App\Models\Setting;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

class CustomerSegmentationService
{
    public const DEFAULT_RULES = [
        'inactivity_days'          => 60,
        'lost_days'                => 180,
        'at_risk_multiplier'       => 1.5,
        'new_customer_days'        => 30,
        'regular_min_invoices'     => 2,
        'frequent_min_invoices'    => 4,
        'high_value_min_revenue'   => 50000.0,
        'rfm_recency_thresholds'   => [15, 30, 60, 120],   // <=15 => R5, <=30 => R4, <=60 => R3, <=120 => R2, >120 => R1
        'rfm_frequency_thresholds' => [10, 6, 3, 2],       // >=10 => F5, >=6 => F4, >=3 => F3, >=2 => F2, 1 => F1
        'rfm_monetary_thresholds'  => [100000, 50000, 20000, 5000],
    ];

    public function __construct(protected AnalyticsBaseService $base)
    {
    }

    /**
     * Load configured segmentation rules from settings table, merged with defaults.
     *
     * @return array<string, mixed>
     */
    public function getRules(?int $companyId = null): array
    {
        $key = $companyId ? "analytics_segment_rules_co_{$companyId}" : 'analytics_segment_rules';
        $raw = Setting::where('key', $key)->value('value')
            ?? Setting::where('key', 'analytics_segment_rules')->value('value');

        if ($raw) {
            $decoded = json_decode((string) $raw, true);
            if (is_array($decoded)) {
                return array_merge(self::DEFAULT_RULES, $decoded);
            }
        }

        return self::DEFAULT_RULES;
    }

    /**
     * Persist updated segmentation thresholds for an authorized administrator.
     *
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function saveRules(array $input, ?int $companyId = null, ?int $userId = null): array
    {
        $current = $this->getRules($companyId);
        $merged = array_merge($current, array_filter([
            'inactivity_days'          => isset($input['inactivity_days']) ? max(7, (int) $input['inactivity_days']) : null,
            'lost_days'                => isset($input['lost_days']) ? max(14, (int) $input['lost_days']) : null,
            'at_risk_multiplier'       => isset($input['at_risk_multiplier']) ? max(1.1, (float) $input['at_risk_multiplier']) : null,
            'new_customer_days'        => isset($input['new_customer_days']) ? max(1, (int) $input['new_customer_days']) : null,
            'regular_min_invoices'     => isset($input['regular_min_invoices']) ? max(2, (int) $input['regular_min_invoices']) : null,
            'frequent_min_invoices'    => isset($input['frequent_min_invoices']) ? max(2, (int) $input['frequent_min_invoices']) : null,
            'high_value_min_revenue'   => isset($input['high_value_min_revenue']) ? max(0.0, (float) $input['high_value_min_revenue']) : null,
            'rfm_recency_thresholds'   => $input['rfm_recency_thresholds'] ?? null,
            'rfm_frequency_thresholds' => $input['rfm_frequency_thresholds'] ?? null,
            'rfm_monetary_thresholds'  => $input['rfm_monetary_thresholds'] ?? null,
        ], fn ($v) => $v !== null));

        if ($merged['lost_days'] < $merged['inactivity_days']) {
            $merged['lost_days'] = $merged['inactivity_days'];
        }
        if ($merged['frequent_min_invoices'] < $merged['regular_min_invoices']) {
            $merged['frequent_min_invoices'] = $merged['regular_min_invoices'];
        }

        $key = $companyId ? "analytics_segment_rules_co_{$companyId}" : 'analytics_segment_rules';
        Setting::updateOrCreate(
            ['key' => $key],
            [
                'value'       => json_encode($merged, JSON_THROW_ON_ERROR),
                'group'       => 'analytics',
                'type'        => 'json',
                'description' => 'Customer segmentation & RFM scoring thresholds',
                'updated_by'  => $userId,
            ]
        );

        AnalyticsCacheService::bumpVersion();

        return $merged;
    }

    /**
     * Classify a single customer deterministically with transparent explanation and RFM scores.
     *
     * @param array<string, mixed> $stats
     * @param array<string, mixed> $rules
     * @return array{segment: string, reason: string, rfm: array{r:int, f:int, m:int, total:int, label:string}}
     */
    public function classifyCustomer(array $stats, array $rules): array
    {
        $invoiceCount = (int) ($stats['total_invoices'] ?? 0);
        $daysSinceLast = (int) ($stats['days_since_last_purchase'] ?? 9999);
        $daysSinceFirst = (int) ($stats['days_since_first_purchase'] ?? 9999);
        $netRevenue = (float) ($stats['net_revenue'] ?? 0.0);
        $avgGap = $stats['avg_days_between_purchases'] ?? null;

        $inactivityDays = (int) ($rules['inactivity_days'] ?? 60);
        $lostDays = (int) ($rules['lost_days'] ?? 180);
        $atRiskMult = (float) ($rules['at_risk_multiplier'] ?? 1.5);
        $newDays = (int) ($rules['new_customer_days'] ?? 30);
        $regularMin = (int) ($rules['regular_min_invoices'] ?? 2);
        $frequentMin = (int) ($rules['frequent_min_invoices'] ?? 4);
        $highValMin = (float) ($rules['high_value_min_revenue'] ?? 50000.0);

        // Deterministic RFM scoring
        $rThresholds = $rules['rfm_recency_thresholds'] ?? [15, 30, 60, 120];
        $fThresholds = $rules['rfm_frequency_thresholds'] ?? [10, 6, 3, 2];
        $mThresholds = $rules['rfm_monetary_thresholds'] ?? [100000, 50000, 20000, 5000];

        $rScore = 1;
        if ($daysSinceLast <= (int) ($rThresholds[0] ?? 15)) $rScore = 5;
        elseif ($daysSinceLast <= (int) ($rThresholds[1] ?? 30)) $rScore = 4;
        elseif ($daysSinceLast <= (int) ($rThresholds[2] ?? 60)) $rScore = 3;
        elseif ($daysSinceLast <= (int) ($rThresholds[3] ?? 120)) $rScore = 2;

        $fScore = 1;
        if ($invoiceCount >= (int) ($fThresholds[0] ?? 10)) $fScore = 5;
        elseif ($invoiceCount >= (int) ($fThresholds[1] ?? 6)) $fScore = 4;
        elseif ($invoiceCount >= (int) ($fThresholds[2] ?? 3)) $fScore = 3;
        elseif ($invoiceCount >= (int) ($fThresholds[3] ?? 2)) $fScore = 2;

        $mScore = 1;
        if ($netRevenue >= (float) ($mThresholds[0] ?? 100000)) $mScore = 5;
        elseif ($netRevenue >= (float) ($mThresholds[1] ?? 50000)) $mScore = 4;
        elseif ($netRevenue >= (float) ($mThresholds[2] ?? 20000)) $mScore = 3;
        elseif ($netRevenue >= (float) ($mThresholds[3] ?? 5000)) $mScore = 2;

        $rfm = [
            'r'     => $rScore,
            'f'     => $fScore,
            'm'     => $mScore,
            'total' => $rScore + $fScore + $mScore,
            'label' => "R{$rScore}-F{$fScore}-M{$mScore}",
        ];

        // Priority-ordered transparent segmentation rules
        if ($daysSinceLast > $lostDays) {
            return [
                'segment' => 'Lost',
                'reason'  => "Last purchase was {$daysSinceLast} days ago, exceeding the {$lostDays}-day lost threshold.",
                'rfm'     => $rfm,
            ];
        }

        if ($daysSinceLast > $inactivityDays) {
            return [
                'segment' => 'Inactive',
                'reason'  => "No qualifying purchase in {$daysSinceLast} days (inactivity threshold: {$inactivityDays} days).",
                'rfm'     => $rfm,
            ];
        }

        if ($invoiceCount >= 2 && $avgGap !== null && $avgGap > 0 && $daysSinceLast > ($avgGap * $atRiskMult)) {
            $expectedMax = round($avgGap * $atRiskMult, 0);
            return [
                'segment' => 'At Risk',
                'reason'  => "Typically buys every " . round($avgGap, 1) . " days, but {$daysSinceLast} days have elapsed (> {$expectedMax} days).",
                'rfm'     => $rfm,
            ];
        }

        if ($invoiceCount === 1 && $daysSinceFirst <= $newDays) {
            return [
                'segment' => 'New',
                'reason'  => "First qualifying invoice occurred {$daysSinceFirst} days ago (within {$newDays}-day new customer window).",
                'rfm'     => $rfm,
            ];
        }

        if ($netRevenue >= $highValMin && $invoiceCount >= 2) {
            return [
                'segment' => 'High Value',
                'reason'  => "Lifetime net sales of INR " . number_format($netRevenue, 0) . " meets high-value threshold (INR " . number_format($highValMin, 0) . ") across {$invoiceCount} invoices.",
                'rfm'     => $rfm,
            ];
        }

        if ($invoiceCount >= $frequentMin) {
            return [
                'segment' => 'Frequent',
                'reason'  => "Active buyer with {$invoiceCount} qualifying invoices (>= {$frequentMin} frequent threshold) and last order {$daysSinceLast} days ago.",
                'rfm'     => $rfm,
            ];
        }

        if ($invoiceCount >= $regularMin) {
            return [
                'segment' => 'Regular',
                'reason'  => "Repeat purchaser with {$invoiceCount} qualifying invoices and recent activity ({$daysSinceLast} days ago).",
                'rfm'     => $rfm,
            ];
        }

        return [
            'segment' => 'New',
            'reason'  => "Single qualifying invoice ({$daysSinceLast} days ago) awaiting second repeat purchase.",
            'rfm'     => $rfm,
        ];
    }

    /**
     * Build full segment distribution + paginated customer RFM segmentation table.
     */
    public function getSegments(array $filters, ?User $user = null): array
    {
        [$companyId, $branchId] = $this->base->resolveTenantScope($filters, $user);
        $access = $this->base->resolveAccessFlags($user);
        $ranges = $this->base->resolveDateRanges($filters);

        $rules = $this->getRules($companyId);
        if (!empty($filters['inactivity_days'])) {
            $rules['inactivity_days'] = max(7, (int) $filters['inactivity_days']);
        }
        if (!empty($filters['lost_days'])) {
            $rules['lost_days'] = max($rules['inactivity_days'], (int) $filters['lost_days']);
        }

        $asOf = $ranges['to'];
        $asOfStr = $asOf->toDateString();

        $allInvoices = $this->base->fetchInvoicesWithFinancials($companyId, $branchId, null, $asOf, $filters);
        $returns = $this->base->getSalesReturnsAndCreditNotesSummary(
            $companyId,
            $branchId,
            Carbon::create(2000, 1, 1, 0, 0, 0, $this->base->timezone()),
            $asOf
        );

        $grouped = [];
        foreach ($allInvoices as $inv) {
            if ($inv->is_walk_in || !$inv->customer_id) {
                continue;
            }
            $cid = $inv->customer_id;
            if (!isset($grouped[$cid])) {
                $grouped[$cid] = [
                    'customer_id'   => $cid,
                    'customer_name' => $inv->customer_name,
                    'phone'         => $inv->customer_phone,
                    'customer_type' => $inv->customer_type,
                    'salesperson_id'=> $inv->salesperson_id,
                    'dates'         => [],
                    'invoice_count' => 0,
                    'net_sales'     => 0.0,
                    'gross_total'   => 0.0,
                ];
            }
            $grouped[$cid]['dates'][] = $inv->effective_date;
            $grouped[$cid]['invoice_count']++;
            $grouped[$cid]['net_sales'] += $inv->net_taxable_sales;
            $grouped[$cid]['gross_total'] += $inv->gross_total;
        }

        $segmentCounts = [
            'New'        => ['segment' => 'New', 'count' => 0, 'net_revenue' => 0.0],
            'Regular'    => ['segment' => 'Regular', 'count' => 0, 'net_revenue' => 0.0],
            'Frequent'   => ['segment' => 'Frequent', 'count' => 0, 'net_revenue' => 0.0],
            'High Value' => ['segment' => 'High Value', 'count' => 0, 'net_revenue' => 0.0],
            'At Risk'    => ['segment' => 'At Risk', 'count' => 0, 'net_revenue' => 0.0],
            'Inactive'   => ['segment' => 'Inactive', 'count' => 0, 'net_revenue' => 0.0],
            'Lost'       => ['segment' => 'Lost', 'count' => 0, 'net_revenue' => 0.0],
        ];

        $rows = [];
        foreach ($grouped as $cid => $g) {
            $dates = $g['dates'];
            sort($dates);
            $firstDate = $dates[0];
            $lastDate = $dates[count($dates) - 1];

            $daysSinceFirst = (int) Carbon::parse($firstDate)->diffInDays(Carbon::parse($asOfStr));
            $daysSinceLast = (int) Carbon::parse($lastDate)->diffInDays(Carbon::parse($asOfStr));

            $avgGap = null;
            if (count($dates) >= 2) {
                $totalSpan = (int) Carbon::parse($firstDate)->diffInDays(Carbon::parse($lastDate));
                $avgGap = round($totalSpan / (count($dates) - 1), 1);
            }

            $returnAmt = (float) ($returns['by_customer'][$cid] ?? 0.0);
            $netRevenue = round(max(0.0, $g['net_sales'] - $returnAmt), 2);

            $classification = $this->classifyCustomer([
                'total_invoices'             => $g['invoice_count'],
                'days_since_last_purchase'   => $daysSinceLast,
                'days_since_first_purchase'  => $daysSinceFirst,
                'net_revenue'                => $netRevenue,
                'avg_days_between_purchases' => $avgGap,
            ], $rules);

            $seg = $classification['segment'];
            $segmentCounts[$seg]['count']++;
            $segmentCounts[$seg]['net_revenue'] += $netRevenue;

            $row = [
                'customer_id'                => $cid,
                'customer_name'              => $g['customer_name'],
                'phone'                      => $g['phone'],
                'customer_type'              => $g['customer_type'],
                'first_invoice_date'         => $firstDate,
                'latest_invoice_date'        => $lastDate,
                'total_invoices'             => $g['invoice_count'],
                'days_since_last_purchase'   => $daysSinceLast,
                'avg_days_between_purchases' => $avgGap,
                'segment'                    => $seg,
                'segment_reason'             => $classification['reason'],
                'rfm'                        => $access['can_view_financials']
                    ? $classification['rfm']
                    : [
                        'r'     => $classification['rfm']['r'],
                        'f'     => $classification['rfm']['f'],
                        'm'     => null,
                        'total' => null,
                        'label' => "R{$classification['rfm']['r']}-F{$classification['rfm']['f']}-M*",
                    ],
            ];

            if ($access['can_view_financials']) {
                $row['net_revenue'] = $netRevenue;
                $row['gross_total'] = round($g['gross_total'], 2);
                $row['avg_invoice_value'] = $g['invoice_count'] > 0 ? round($netRevenue / $g['invoice_count'], 2) : 0.0;
            }

            $rows[] = $row;
        }

        // Filter by segment & search
        if (!empty($filters['segment']) && $filters['segment'] !== 'all') {
            $segNeedle = mb_strtolower((string) $filters['segment']);
            $rows = array_values(array_filter($rows, fn ($r) => mb_strtolower($r['segment']) === $segNeedle));
        }
        if (!empty($filters['search'])) {
            $needle = mb_strtolower(trim((string) $filters['search']));
            $rows = array_values(array_filter($rows, fn ($r) =>
                str_contains(mb_strtolower($r['customer_name']), $needle)
                || str_contains(mb_strtolower((string) ($r['phone'] ?? '')), $needle)
                || str_contains(mb_strtolower($r['segment']), $needle)
            ));
        }

        $sortBy = (string) ($filters['sort_by'] ?? 'days_since_last_purchase');
        $sortDir = strtolower((string) ($filters['sort_dir'] ?? 'asc')) === 'desc' ? -1 : 1;
        usort($rows, function ($a, $b) use ($sortBy, $sortDir) {
            $va = $a[$sortBy] ?? 0;
            $vb = $b[$sortBy] ?? 0;
            if ($va === $vb) return $a['customer_id'] <=> $b['customer_id'];
            return ($va <=> $vb) * $sortDir;
        });

        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = min(200, max(1, (int) ($filters['per_page'] ?? 25)));
        $total = count($rows);

        $distribution = array_values(array_map(function ($s) use ($access) {
            $item = [
                'segment' => $s['segment'],
                'count'   => $s['count'],
            ];
            if ($access['can_view_financials']) {
                $item['net_revenue'] = round($s['net_revenue'], 2);
            }
            return $item;
        }, $segmentCounts));

        return [
            'rules'        => $rules,
            'distribution' => $distribution,
            'data'         => array_slice($rows, ($page - 1) * $perPage, $perPage),
            'meta'         => [
                'current_page' => $page,
                'per_page'     => $perPage,
                'total'        => $total,
                'last_page'    => max(1, (int) ceil($total / $perPage)),
                'as_of'        => $asOfStr,
            ],
            'access'       => $access,
        ];
    }
}
