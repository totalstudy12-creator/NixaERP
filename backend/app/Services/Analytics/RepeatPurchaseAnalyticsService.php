<?php

namespace App\Services\Analytics;

use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

class RepeatPurchaseAnalyticsService
{
    public function __construct(protected AnalyticsBaseService $base)
    {
    }

    /**
     * Product & Category Repeat Purchase Intelligence.
     * Supports filtering by category, brand, product_id, branch_id, company_id, date range.
     * Never leaks internal purchase_price/cost or supplier info without financial/cost permissions.
     */
    public function getRepeatPurchaseAnalytics(array $filters, ?User $user = null): array
    {
        [$companyId, $branchId] = $this->base->resolveTenantScope($filters, $user);
        $access = $this->base->resolveAccessFlags($user);
        $ranges = $this->base->resolveDateRanges($filters);

        $fromStr = $ranges['from']->toDateString();
        $toStr = $ranges['to']->toDateString();

        $historyIndex = $this->base->getCustomerHistoryIndex($companyId, $branchId, $ranges['from'], $ranges['to']);
        $dateExpr = $this->base->invoiceDateExpression('invoices');
        $hasCategory = $this->base->hasColumn('products', 'category');

        $q = DB::table('invoice_items')
            ->join('invoices', 'invoices.id', '=', 'invoice_items.invoice_id')
            ->join('products', 'products.id', '=', 'invoice_items.product_id')
            ->leftJoin('customers', 'customers.id', '=', 'invoices.customer_id')
            ->whereNull('invoices.deleted_at')
            ->whereNull('products.deleted_at')
            ->whereRaw("LOWER(COALESCE(invoices.status, 'issued')) NOT IN ('draft', 'cancelled', 'void', 'quotation')")
            ->whereRaw("{$dateExpr} >= ?", [$fromStr])
            ->whereRaw("{$dateExpr} <= ?", [$toStr]);

        if ($companyId !== null) {
            $q->where('invoices.company_id', $companyId);
        }
        if ($branchId !== null) {
            $q->where('invoices.branch_id', $branchId);
        }
        if (!empty($filters['product_id']) && $filters['product_id'] !== 'all') {
            $q->where('invoice_items.product_id', (int) $filters['product_id']);
        }
        if (!empty($filters['brand']) && $filters['brand'] !== 'all') {
            $q->where('products.brand', (string) $filters['brand']);
        }
        if ($hasCategory && !empty($filters['category']) && $filters['category'] !== 'all') {
            $q->where('products.category', (string) $filters['category']);
        }
        if (!empty($filters['search'])) {
            $s = '%' . trim((string) $filters['search']) . '%';
            $q->where(function ($w) use ($s) {
                $w->where('products.name', 'like', $s)
                  ->orWhere('products.sku', 'like', $s)
                  ->orWhere('products.brand', 'like', $s);
            });
        }

        $selects = [
            'invoice_items.product_id',
            'invoice_items.invoice_id',
            'invoice_items.quantity',
            'invoice_items.subtotal',
            'invoice_items.discount_amount',
            'invoice_items.unit_price',
            'invoices.customer_id',
            'customers.name as customer_name',
            DB::raw("{$dateExpr} as effective_date"),
            'products.name as product_name',
            'products.sku',
            'products.brand',
            'products.unit',
        ];
        if ($hasCategory) {
            $selects[] = 'products.category as product_category';
        }

        $rows = $q->select($selects)->orderByRaw("{$dateExpr} asc")->get();

        $products = [];
        $categories = [];
        $custProductPairs = [];

        foreach ($rows as $row) {
            $pid = (int) $row->product_id;
            $cid = $row->customer_id ? (int) $row->customer_id : null;
            $isWalkIn = $this->base->isWalkInCustomer($cid, $row->customer_name);
            $cat = (string) (($row->product_category ?? null) ?: ($row->brand ?: 'Uncategorized'));
            $qty = max(0.0, (float) ($row->quantity ?? 0));
            $sub = (float) ($row->subtotal ?? 0);
            if ($sub <= 0) {
                $sub = $qty * (float) ($row->unit_price ?? 0);
            }
            $netLine = max(0.0, $sub - (float) ($row->discount_amount ?? 0));
            $date = substr((string) $row->effective_date, 0, 10);

            $isReturningBuyer = false;
            if (!$isWalkIn && $cid && isset($historyIndex[$cid])) {
                $h = $historyIndex[$cid];
                $isReturningBuyer = !($h['first_date'] >= $fromStr && $h['first_date'] <= $toStr && $h['count_before_from'] === 0);
            }

            if (!isset($products[$pid])) {
                $products[$pid] = [
                    'product_id'          => $pid,
                    'product_name'        => $row->product_name,
                    'sku'                 => $row->sku,
                    'brand'               => $row->brand,
                    'category'            => $cat,
                    'unit'                => $row->unit ?: 'NOS',
                    'invoice_set'         => [],
                    'returning_inv_set'   => [],
                    'customer_dates'      => [],
                    'returning_cust_set'  => [],
                    'total_qty'           => 0.0,
                    'net_revenue'         => 0.0,
                    'returning_revenue'   => 0.0,
                ];
            }

            $products[$pid]['invoice_set'][$row->invoice_id] = true;
            $products[$pid]['total_qty'] += $qty;
            $products[$pid]['net_revenue'] += $netLine;
            if ($isReturningBuyer) {
                $products[$pid]['returning_inv_set'][$row->invoice_id] = true;
                $products[$pid]['returning_revenue'] += $netLine;
                if ($cid) {
                    $products[$pid]['returning_cust_set'][$cid] = true;
                }
            }
            if (!$isWalkIn && $cid) {
                $products[$pid]['customer_dates'][$cid][] = $date;
                $pairKey = "{$cid}|{$pid}";
                if (!isset($custProductPairs[$pairKey])) {
                    $custProductPairs[$pairKey] = [
                        'customer_id'    => $cid,
                        'customer_name'  => $row->customer_name,
                        'product_id'     => $pid,
                        'product_name'   => $row->product_name,
                        'category'       => $cat,
                        'purchase_count' => 0,
                        'total_qty'      => 0.0,
                        'net_revenue'    => 0.0,
                        'last_purchased' => $date,
                    ];
                }
                $custProductPairs[$pairKey]['purchase_count']++;
                $custProductPairs[$pairKey]['total_qty'] += $qty;
                $custProductPairs[$pairKey]['net_revenue'] += $netLine;
                if ($date > $custProductPairs[$pairKey]['last_purchased']) {
                    $custProductPairs[$pairKey]['last_purchased'] = $date;
                }
            }

            if (!isset($categories[$cat])) {
                $categories[$cat] = [
                    'category'           => $cat,
                    'customer_counts'    => [],
                    'returning_cust_set' => [],
                    'invoice_set'        => [],
                    'total_qty'          => 0.0,
                    'net_revenue'        => 0.0,
                ];
            }
            $categories[$cat]['invoice_set'][$row->invoice_id] = true;
            $categories[$cat]['total_qty'] += $qty;
            $categories[$cat]['net_revenue'] += $netLine;
            if (!$isWalkIn && $cid) {
                $categories[$cat]['customer_counts'][$cid] = ($categories[$cat]['customer_counts'][$cid] ?? 0) + 1;
                if ($isReturningBuyer) {
                    $categories[$cat]['returning_cust_set'][$cid] = true;
                }
            }
        }

        $productOut = [];
        foreach ($products as $pid => $p) {
            $invoiceCount = count($p['invoice_set']);
            $uniqueCustomers = count($p['customer_dates']);
            $repeatCustomers = 0;
            $productIntervals = [];

            foreach ($p['customer_dates'] as $cid => $cDates) {
                $uniqueDates = array_values(array_unique($cDates));
                sort($uniqueDates);
                if (count($cDates) >= 2) {
                    $repeatCustomers++;
                }
                if (count($uniqueDates) >= 2) {
                    $span = (int) Carbon::parse($uniqueDates[0])->diffInDays(Carbon::parse($uniqueDates[count($uniqueDates) - 1]));
                    $productIntervals[] = $span / (count($uniqueDates) - 1);
                }
            }

            $avgInterval = count($productIntervals) > 0
                ? round(array_sum($productIntervals) / count($productIntervals), 1)
                : null;

            $item = [
                'product_id'                  => $pid,
                'product_name'                => $p['product_name'],
                'sku'                         => $p['sku'],
                'brand'                       => $p['brand'],
                'category'                    => $p['category'],
                'unit'                        => $p['unit'],
                'invoice_count'               => $invoiceCount,
                'unique_customers'            => $uniqueCustomers,
                'repeat_customers'            => $repeatCustomers,
                'returning_customers_buying'  => count($p['returning_cust_set']),
                'repeat_purchase_rate_pct'    => $uniqueCustomers > 0 ? round(($repeatCustomers / $uniqueCustomers) * 100, 1) : 0.0,
                'total_qty'                   => round($p['total_qty'], 3),
                'avg_qty_per_purchase'        => $invoiceCount > 0 ? round($p['total_qty'] / $invoiceCount, 2) : 0.0,
                'avg_days_between_purchases'  => $avgInterval,
            ];

            if ($access['can_view_financials']) {
                $item['net_revenue'] = round($p['net_revenue'], 2);
                $item['returning_customer_revenue'] = round($p['returning_revenue'], 2);
            }

            $productOut[] = $item;
        }

        usort($productOut, fn ($a, $b) => $b['repeat_customers'] <=> $a['repeat_customers'] ?: $b['invoice_count'] <=> $a['invoice_count']);

        $categoryOut = [];
        foreach ($categories as $cat => $c) {
            $uniq = count($c['customer_counts']);
            $rep = count(array_filter($c['customer_counts'], fn ($cnt) => $cnt >= 2));
            $row = [
                'category'                   => $cat,
                'invoice_count'              => count($c['invoice_set']),
                'unique_customers'           => $uniq,
                'repeat_customers'           => $rep,
                'returning_customers_buying' => count($c['returning_cust_set']),
                'repeat_purchase_rate_pct'   => $uniq > 0 ? round(($rep / $uniq) * 100, 1) : 0.0,
                'total_qty'                  => round($c['total_qty'], 3),
            ];
            if ($access['can_view_financials']) {
                $row['net_revenue'] = round($c['net_revenue'], 2);
            }
            $categoryOut[] = $row;
        }
        usort($categoryOut, fn ($a, $b) => $b['repeat_customers'] <=> $a['repeat_customers'] ?: $b['invoice_count'] <=> $a['invoice_count']);

        // Top customer-product repeat relationships (>= 2 purchases)
        $relationships = array_values(array_filter($custProductPairs, fn ($r) => $r['purchase_count'] >= 2));
        usort($relationships, fn ($a, $b) => $b['purchase_count'] <=> $a['purchase_count'] ?: $b['total_qty'] <=> $a['total_qty']);
        $relationships = array_map(function ($r) use ($access) {
            $out = [
                'customer_id'    => $r['customer_id'],
                'customer_name'  => $r['customer_name'],
                'product_id'     => $r['product_id'],
                'product_name'   => $r['product_name'],
                'category'       => $r['category'],
                'purchase_count' => $r['purchase_count'],
                'total_qty'      => round($r['total_qty'], 3),
                'last_purchased' => $r['last_purchased'],
            ];
            if ($access['can_view_financials']) {
                $out['net_revenue'] = round($r['net_revenue'], 2);
            }
            return $out;
        }, array_slice($relationships, 0, 50));

        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = min(200, max(1, (int) ($filters['per_page'] ?? 25)));
        $total = count($productOut);

        return [
            'products'                    => array_slice($productOut, ($page - 1) * $perPage, $perPage),
            'categories'                  => $categoryOut,
            'customer_product_relations'  => $relationships,
            'meta'                        => [
                'current_page' => $page,
                'per_page'     => $perPage,
                'total'        => $total,
                'last_page'    => max(1, (int) ceil($total / $perPage)),
            ],
            'access' => $access,
        ];
    }
}
