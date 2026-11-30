<?php

namespace App\Services\DemandIntelligence;

use App\Models\FestivalSeasonalEvent;
use App\Models\InvoiceItem;
use App\Models\Product;
use App\Services\TenantContext;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class SeasonalDemandService
{
    /**
     * Retrieve festival and seasonal demand intelligence.
     */
    public function getSeasonalIntelligence(array $filters = []): array
    {
        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            isset($filters['company_id']) ? (int) $filters['company_id'] : null,
            isset($filters['branch_id']) ? (int) $filters['branch_id'] : null
        );

        $eventsQuery = FestivalSeasonalEvent::query()->where('is_active', true);
        if ($scopedCompanyId) {
            $eventsQuery->where(function ($q) use ($scopedCompanyId) {
                $q->where('company_id', $scopedCompanyId)->orWhereNull('company_id');
            });
        }
        $events = $eventsQuery->orderBy('start_date', 'asc')->get();

        $activeAndUpcomingEvents = [];
        $today = Carbon::today();

        foreach ($events as $event) {
            $startDate = Carbon::parse($event->start_date);
            $endDate = Carbon::parse($event->end_date);
            $leadUpStart = $startDate->copy()->subDays($event->lead_up_days);

            $daysUntil = $today->diffInDays($leadUpStart, false);
            $isActiveNow = $today->between($leadUpStart, $endDate);

            $activeAndUpcomingEvents[] = [
                'id'            => $event->id,
                'name'          => $event->name,
                'season_type'   => $event->season_type,
                'start_date'    => $startDate->toDateString(),
                'end_date'      => $endDate->toDateString(),
                'lead_up_days'  => $event->lead_up_days,
                'lead_up_start' => $leadUpStart->toDateString(),
                'is_active_now' => $isActiveNow,
                'days_until'    => (int) $daysUntil,
                'description'   => $event->description,
            ];
        }

        $seasonFilter = $filters['season'] ?? null;
        $search = $filters['search'] ?? null;

        // Analyze product seasonal lifts
        $allSeasonalProducts = $this->analyzeProductSeasonalSensitivity($scopedCompanyId, $scopedBranchId);

        // Find Wedding Season (Lagan) event
        $weddingEvent = collect($activeAndUpcomingEvents)->first(function ($e) {
            return str_contains(strtolower($e['name']), 'wedding') || str_contains(strtolower($e['name']), 'lagan');
        });

        // Dedicated Wedding Season target products
        $weddingTargetProducts = array_values(array_filter($allSeasonalProducts, function ($p) {
            return str_contains(strtolower($p['peak_season']), 'wedding') || str_contains(strtolower($p['peak_season']), 'lagan');
        }));

        $weddingDaysRemaining = 0;
        if ($weddingEvent) {
            $end = Carbon::parse($weddingEvent['end_date']);
            $weddingDaysRemaining = max(0, (int) $today->diffInDays($end, false));
        }

        $weddingSeasonTarget = [
            'is_active_now'         => $weddingEvent ? $weddingEvent['is_active_now'] : true,
            'event_name'            => $weddingEvent['name'] ?? 'Wedding Season (Lagan)',
            'start_date'            => $weddingEvent['start_date'] ?? '2026-11-15',
            'end_date'              => $weddingEvent['end_date'] ?? '2027-02-28',
            'days_remaining'        => $weddingDaysRemaining,
            'target_multiplier'     => 1.75,
            'target_products_count' => count($weddingTargetProducts),
            'top_wedding_products'  => array_slice($weddingTargetProducts, 0, 10),
            'procurement_recommendation' => 'Procure 1.5x - 2.0x buffer for banquet, catering, edible oils, packaging, and gift commodities to cover peak Lagan volume through February.',
        ];

        // Apply filters to returned seasonal products
        $filteredProducts = $allSeasonalProducts;
        if (!empty($seasonFilter)) {
            $sf = strtolower($seasonFilter);
            $filteredProducts = array_values(array_filter($filteredProducts, function ($p) use ($sf) {
                $ps = strtolower($p['peak_season']);
                if ($sf === 'wedding' || $sf === 'lagan') {
                    return str_contains($ps, 'wedding') || str_contains($ps, 'lagan');
                }
                if ($sf === 'diwali' || $sf === 'festive' || $sf === 'chhath') {
                    return str_contains($ps, 'diwali') || str_contains($ps, 'festive') || str_contains($ps, 'chhath');
                }
                if ($sf === 'summer') {
                    return str_contains($ps, 'summer');
                }
                if ($sf === 'winter') {
                    return str_contains($ps, 'winter');
                }
                if ($sf === 'holi') {
                    return str_contains($ps, 'holi');
                }
                return str_contains($ps, $sf);
            }));
        }

        if (!empty($search)) {
            $s = strtolower(trim($search));
            $filteredProducts = array_values(array_filter($filteredProducts, function ($p) use ($s) {
                return str_contains(strtolower($p['name']), $s)
                    || str_contains(strtolower($p['sku']), $s)
                    || str_contains(strtolower($p['brand'] ?? ''), $s);
            }));
        }

        return [
            'calendar_events'       => $activeAndUpcomingEvents,
            'seasonal_products'     => array_slice($filteredProducts, 0, 50),
            'wedding_season_target' => $weddingSeasonTarget,
        ];
    }

    /**
     * Identify products that exhibit significant demand spikes during past seasonal windows.
     */
    public function analyzeProductSeasonalSensitivity(?int $companyId, ?int $branchId): array
    {
        // Sample recent 12 months sales
        $oneYearAgo = Carbon::today()->subYear()->toDateString();

        $productSales = InvoiceItem::query()
            ->join('invoices', 'invoice_items.invoice_id', '=', 'invoices.id')
            ->join('products', 'invoice_items.product_id', '=', 'products.id')
            ->whereNull('invoices.deleted_at')
            ->whereNotIn('invoices.status', ['draft', 'cancelled', 'void'])
            ->whereDate('invoices.invoice_date', '>=', $oneYearAgo);

        if ($companyId) {
            $productSales->where('invoices.company_id', $companyId);
        }
        if ($branchId) {
            $productSales->where('invoices.branch_id', $branchId);
        }

        $isSqlite = DB::connection()->getDriverName() === 'sqlite';
        $monthExpr = $isSqlite
            ? DB::raw("CAST(strftime('%m', invoices.invoice_date) AS INTEGER) as sale_month")
            : DB::raw("MONTH(invoices.invoice_date) as sale_month");

        $records = $productSales->select(
            'products.id as product_id',
            'products.name as product_name',
            'products.sku',
            'products.brand',
            'products.stock_quantity',
            'products.purchase_price',
            $monthExpr,
            DB::raw('SUM(invoice_items.quantity) as month_qty'),
            DB::raw('SUM(invoice_items.total) as month_revenue')
        )
            ->groupBy('products.id', 'products.name', 'products.sku', 'products.brand', 'products.stock_quantity', 'products.purchase_price', 'sale_month')
            ->get();

        if ($records->isEmpty()) {
            return [];
        }

        $byProduct = [];
        foreach ($records as $r) {
            $pid = $r->product_id;
            if (!isset($byProduct[$pid])) {
                $byProduct[$pid] = [
                    'product_id'     => $pid,
                    'name'           => $r->product_name,
                    'sku'            => $r->sku,
                    'brand'          => $r->brand,
                    'stock_quantity' => (float) $r->stock_quantity,
                    'purchase_price' => (float) $r->purchase_price,
                    'months'         => array_fill(1, 12, 0.0),
                    'total_qty'      => 0.0,
                ];
            }
            $byProduct[$pid]['months'][(int) $r->sale_month] = (float) $r->month_qty;
            $byProduct[$pid]['total_qty'] += (float) $r->month_qty;
        }

        $results = [];
        foreach ($byProduct as $prod) {
            if ($prod['total_qty'] < 5) {
                continue; // Insufficient volume for seasonal classification
            }

            $monthlyAvg = $prod['total_qty'] / 12.0;
            $maxMonthQty = max($prod['months']);
            $maxMonth = array_search($maxMonthQty, $prod['months']);

            // Seasonal Lift Index = peak month demand / average monthly demand
            $liftIndex = $monthlyAvg > 0 ? ($maxMonthQty / $monthlyAvg) : 1.0;

            if ($liftIndex >= 1.3) {
                $monthNames = [
                    1 => 'January', 2 => 'February', 3 => 'March', 4 => 'April',
                    5 => 'May', 6 => 'June', 7 => 'July', 8 => 'August',
                    9 => 'September', 10 => 'October', 11 => 'November', 12 => 'December'
                ];

                $peakSeason = 'General Seasonal';
                $weddingTargetMultiplier = 1.0;

                if (in_array($maxMonth, [11, 12, 1, 2])) {
                    $peakSeason = 'Wedding Season (Lagan)';
                    $weddingTargetMultiplier = round(max(1.5, min(2.5, $liftIndex)), 2);
                } elseif (in_array($maxMonth, [10])) {
                    $peakSeason = 'Diwali / Chhath Festive Surge';
                } elseif (in_array($maxMonth, [4, 5, 6])) {
                    $peakSeason = 'Summer Peak';
                } elseif (in_array($maxMonth, [3])) {
                    $peakSeason = 'Holi Spring Peak';
                }

                $suggestedBufferQty = $weddingTargetMultiplier > 1.0
                    ? round(max(0, ($monthlyAvg * $weddingTargetMultiplier) - $prod['stock_quantity']), 1)
                    : 0.0;

                $results[] = [
                    'product_id'           => $prod['product_id'],
                    'name'                 => $prod['name'],
                    'sku'                  => $prod['sku'],
                    'brand'                => $prod['brand'],
                    'lift_index'           => round($liftIndex, 2),
                    'peak_month'           => $monthNames[$maxMonth] ?? "Month {$maxMonth}",
                    'peak_season'          => $peakSeason,
                    'current_stock'        => $prod['stock_quantity'],
                    'purchase_price'       => $prod['purchase_price'],
                    'wedding_multiplier'   => $weddingTargetMultiplier,
                    'suggested_buffer_qty' => $suggestedBufferQty,
                    'total_annual'         => round($prod['total_qty'], 2),
                    'monthly_curve'        => array_values($prod['months']),
                ];
            }
        }

        usort($results, fn ($a, $b) => $b['lift_index'] <=> $a['lift_index']);

        return $results;
    }
}