<?php

namespace App\Services\DemandIntelligence;

use App\Models\InvoiceItem;
use App\Models\Product;
use App\Services\TenantContext;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

class SlowMovingInventoryService
{
    /**
     * Identify slow-moving, aging, and dead stock items with locked-up capital.
     */
    public function getSlowMovingInventory(array $filters = []): array
    {
        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            isset($filters['company_id']) ? (int) $filters['company_id'] : null,
            isset($filters['branch_id']) ? (int) $filters['branch_id'] : null
        );

        $productQuery = Product::query()->where('active', true);
        if ($scopedCompanyId) {
            $productQuery->where(function ($q) use ($scopedCompanyId) {
                $q->where('company_id', $scopedCompanyId)->orWhereNull('company_id');
            });
        }
        if ($scopedBranchId) {
            $productQuery->where(function ($q) use ($scopedBranchId) {
                $q->where('branch_id', $scopedBranchId)->orWhereNull('branch_id');
            });
        }

        $products = $productQuery->get();
        $today = Carbon::today();
        $ninetyDaysAgo = $today->copy()->subDays(90)->toDateString();

        // 1. Fetch latest sale date and 90-day sales volume for each product
        $salesMetrics = InvoiceItem::query()
            ->join('invoices', 'invoice_items.invoice_id', '=', 'invoices.id')
            ->whereNull('invoices.deleted_at')
            ->whereNotIn('invoices.status', ['draft', 'cancelled', 'void'])
            ->select(
                'invoice_items.product_id',
                DB::raw('MAX(invoices.invoice_date) as last_sale_date'),
                DB::raw("SUM(CASE WHEN invoices.invoice_date >= '{$ninetyDaysAgo}' THEN invoice_items.quantity ELSE 0 END) as qty_90d")
            )
            ->groupBy('invoice_items.product_id')
            ->get()
            ->keyBy('product_id');

        $deadStockItems = [];
        $slowMovingItems = [];
        $healthyItems = [];
        $totalCapitalLocked = 0.0;
        $deadCapitalLocked = 0.0;

        foreach ($products as $p) {
            $currentStock = (float) $p->stock_quantity;
            $unitCost = (float) ($p->purchase_price ?: 0.0);
            $capital = round($currentStock * $unitCost, 2);
            $totalCapitalLocked += $capital;

            $metric = $salesMetrics->get($p->id);
            $lastSaleDate = $metric ? $metric->last_sale_date : null;
            $qty90d = $metric ? (float) $metric->qty_90d : 0.0;

            $daysWithoutSales = $lastSaleDate
                ? (int) Carbon::parse($lastSaleDate)->diffInDays($today)
                : 999;

            $dailyVelocity = round($qty90d / 90.0, 3);
            $estimatedDaysOfStock = $dailyVelocity > 0
                ? round($currentStock / $dailyVelocity, 1)
                : ($currentStock > 0 ? 999.0 : 0.0);

            // Classification logic
            if ($currentStock > 0) {
                if ($daysWithoutSales >= 90) {
                    $deadCapitalLocked += $capital;
                    $deadStockItems[] = [
                        'product_id'             => $p->id,
                        'name'                   => $p->name,
                        'sku'                    => $p->sku,
                        'brand'                  => $p->brand,
                        'current_stock'          => $currentStock,
                        'purchase_price'         => $unitCost,
                        'capital_locked'         => $capital,
                        'last_sale_date'         => $lastSaleDate,
                        'days_without_sales'     => $daysWithoutSales,
                        'sales_velocity'         => $dailyVelocity,
                        'estimated_days_of_stock'=> $estimatedDaysOfStock,
                        'severity'               => 'dead_stock',
                        'recommended_action'     => 'Immediate clearance markdown (15-30%) or stop purchasing; evaluate inter-branch transfer to higher-velocity branches.',
                    ];
                } elseif ($estimatedDaysOfStock >= 120 || ($dailyVelocity <= 0.05 && $daysWithoutSales >= 45)) {
                    $slowMovingItems[] = [
                        'product_id'             => $p->id,
                        'name'                   => $p->name,
                        'sku'                    => $p->sku,
                        'brand'                  => $p->brand,
                        'current_stock'          => $currentStock,
                        'purchase_price'         => $unitCost,
                        'capital_locked'         => $capital,
                        'last_sale_date'         => $lastSaleDate,
                        'days_without_sales'     => $daysWithoutSales,
                        'sales_velocity'         => $dailyVelocity,
                        'estimated_days_of_stock'=> $estimatedDaysOfStock,
                        'severity'               => 'slow_moving',
                        'recommended_action'     => 'Pause replenishment; bundle with high-velocity companion products or feature in targeted sales.',
                    ];
                } else {
                    $healthyItems[] = [
                        'product_id'             => $p->id,
                        'name'                   => $p->name,
                        'sku'                    => $p->sku,
                        'current_stock'          => $currentStock,
                        'sales_velocity'         => $dailyVelocity,
                        'estimated_days_of_stock'=> $estimatedDaysOfStock,
                        'severity'               => 'healthy',
                    ];
                }
            }
        }

        // Apply search filter if passed
        $search = $filters['search'] ?? null;
        if (!empty($search)) {
            $s = strtolower(trim($search));
            $deadStockItems = array_values(array_filter($deadStockItems, function ($i) use ($s) {
                return str_contains(strtolower($i['name']), $s)
                    || str_contains(strtolower($i['sku']), $s)
                    || str_contains(strtolower($i['brand'] ?? ''), $s);
            }));
            $slowMovingItems = array_values(array_filter($slowMovingItems, function ($i) use ($s) {
                return str_contains(strtolower($i['name']), $s)
                    || str_contains(strtolower($i['sku']), $s)
                    || str_contains(strtolower($i['brand'] ?? ''), $s);
            }));
        }

        $severityFilter = $filters['severity'] ?? null;
        if ($severityFilter === 'dead_stock') {
            $slowMovingItems = [];
        } elseif ($severityFilter === 'slow_moving') {
            $deadStockItems = [];
        }

        usort($deadStockItems, fn ($a, $b) => $b['capital_locked'] <=> $a['capital_locked']);
        usort($slowMovingItems, fn ($a, $b) => $b['capital_locked'] <=> $a['capital_locked']);

        return [
            'summary' => [
                'total_capital_in_stock' => round($totalCapitalLocked, 2),
                'dead_capital_locked'    => round($deadCapitalLocked, 2),
                'dead_stock_count'       => count($deadStockItems),
                'slow_moving_count'      => count($slowMovingItems),
                'healthy_movers_count'   => count($healthyItems),
            ],
            'dead_stock'   => array_slice($deadStockItems, 0, 50),
            'slow_moving'  => array_slice($slowMovingItems, 0, 50),
        ];
    }
}