<?php

namespace App\Services\DemandIntelligence;

use App\Models\DemandForecast;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Product;
use App\Models\ReturnItem;
use App\Models\StockMovement;
use App\Services\TenantContext;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class DemandForecastService
{
    /**
     * Horizon configurations in days
     */
    public const HORIZONS = [
        '7d'  => 7,
        '15d' => 15,
        '30d' => 30,
        '60d' => 60,
        '90d' => 90,
    ];

    /**
     * Generate and cache forecasts for all or selected products within authorized scope.
     *
     * @param array $filters ['company_id', 'branch_id', 'warehouse_id', 'product_id', 'category', 'brand', 'horizon']
     * @return Collection
     */
    public function generateForecasts(array $filters = []): Collection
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
        if (!empty($filters['product_id'])) {
            $productQuery->where('id', (int) $filters['product_id']);
        }
        if (!empty($filters['brand'])) {
            $productQuery->where('brand', $filters['brand']);
        }

        $products = $productQuery->get();
        $results = collect();
        $targetHorizons = !empty($filters['horizon']) && isset(self::HORIZONS[$filters['horizon']])
            ? [$filters['horizon'] => self::HORIZONS[$filters['horizon']]]
            : self::HORIZONS;

        $warehouseId = !empty($filters['warehouse_id']) ? (int) $filters['warehouse_id'] : null;

        foreach ($products as $product) {
            // Retrieve daily net historical demand over past 180 days
            $dailyDemand = $this->getHistoricalDailyDemand($product->id, $scopedCompanyId, $scopedBranchId, 180);
            $stockoutDays = $this->countStockoutDays($product->id, $scopedCompanyId, $scopedBranchId, $warehouseId, 180);

            foreach ($targetHorizons as $periodKey => $daysAhead) {
                $forecastData = $this->calculateProductForecast($product, $dailyDemand, $daysAhead, $stockoutDays);

                $record = DemandForecast::updateOrCreate(
                    [
                        'company_id'      => $scopedCompanyId,
                        'branch_id'       => $scopedBranchId,
                        'warehouse_id'    => $warehouseId,
                        'product_id'      => $product->id,
                        'forecast_period' => $periodKey,
                        'forecast_date'   => Carbon::today()->toDateString(),
                    ],
                    [
                        'forecast_quantity'         => $forecastData['forecast_quantity'],
                        'daily_avg_demand'          => $forecastData['daily_avg_demand'],
                        'demand_trend'              => $forecastData['demand_trend'],
                        'confidence_score'          => $forecastData['confidence_score'],
                        'confidence_lower'          => $forecastData['confidence_lower'],
                        'confidence_upper'          => $forecastData['confidence_upper'],
                        'forecast_method'           => $forecastData['forecast_method'],
                        'historical_sales_qty'      => $forecastData['historical_sales_qty'],
                        'historical_days_evaluated' => $forecastData['historical_days_evaluated'],
                        'stockout_days_count'       => $stockoutDays,
                        'data_quality_status'       => $forecastData['data_quality_status'],
                        'generated_at'              => Carbon::now(),
                    ]
                );

                $record->setRelation('product', $product);
                $results->push($record);
            }
        }

        return $results;
    }

    /**
     * Compute statistical forecast for a single product across multiple methods.
     */
    public function calculateProductForecast(Product $product, array $dailyDemand, int $daysAhead, int $stockoutDays): array
    {
        $nonZeroDays = array_filter($dailyDemand, fn ($qty) => $qty > 0);
        $totalEvaluatedDays = count($dailyDemand);
        $totalSalesQty = array_sum($dailyDemand);
        $distinctSalePeriods = count($nonZeroDays);

        // Insufficient historical data gate
        if ($distinctSalePeriods < 3 || $totalSalesQty <= 0) {
            return [
                'forecast_quantity'         => 0.0,
                'daily_avg_demand'          => 0.0,
                'demand_trend'              => 'stable',
                'confidence_score'          => null,
                'confidence_lower'          => 0.0,
                'confidence_upper'          => 0.0,
                'forecast_method'           => 'insufficient_data',
                'historical_sales_qty'      => (float) $totalSalesQty,
                'historical_days_evaluated' => $totalEvaluatedDays,
                'data_quality_status'       => 'insufficient_data',
            ];
        }

        // Adjust for stockouts: remove zero-sales days where stock was depleted so we don't artificially depress demand
        $effectiveActiveDays = max(1, $totalEvaluatedDays - $stockoutDays);
        $adjustedBaseDailyDemand = $totalSalesQty / $effectiveActiveDays;

        // Check if demand is intermittent (more than 70% zero-demand days)
        $zeroDemandRatio = ($totalEvaluatedDays - $distinctSalePeriods) / max(1, $totalEvaluatedDays);
        $isIntermittent = ($zeroDemandRatio >= 0.70);

        if ($isIntermittent) {
            // Croston's Method for intermittent demand
            $crostonDaily = $this->calculateCrostonDailyDemand($dailyDemand);
            $dailyForecastRate = $crostonDaily > 0 ? $crostonDaily : $adjustedBaseDailyDemand;
            $selectedMethod = 'croston';
        } else {
            // Candidate methods: WMA, Exponential Smoothing (Holt's), SMA
            $wmaDaily = $this->calculateWeightedMovingAverage($dailyDemand, 30);
            $expDaily = $this->calculateExponentialSmoothing($dailyDemand, 0.3);

            // Blend WMA (60%) and Exponential Smoothing (40%) for stable, responsive projection
            $dailyForecastRate = ($wmaDaily * 0.60) + ($expDaily * 0.40);
            $selectedMethod = 'weighted_moving_average';
        }

        // Project total for the forecast horizon
        $projectedTotal = round(max(0, $dailyForecastRate * $daysAhead), 2);

        // Trend analysis (compare past 30 days vs previous 30 days)
        $trend = $this->determineTrend($dailyDemand);

        // Uncertainty intervals based on demand standard deviation
        $stdDev = $this->calculateStandardDeviation($dailyDemand);
        $standardError = $stdDev * sqrt($daysAhead);
        $marginOfError = 1.96 * $standardError; // 95% confidence level

        $lowerBound = round(max(0, $projectedTotal - $marginOfError), 2);
        $upperBound = round($projectedTotal + $marginOfError, 2);

        // Confidence score between 40% and 95% based on data points and volatility
        $cv = $adjustedBaseDailyDemand > 0 ? ($stdDev / $adjustedBaseDailyDemand) : 1.0;
        $confidenceScore = round(max(40.0, min(95.0, 95.0 - ($cv * 20.0) + min(10.0, $distinctSalePeriods * 0.5))), 1);

        return [
            'forecast_quantity'         => $projectedTotal,
            'daily_avg_demand'          => round($dailyForecastRate, 3),
            'demand_trend'              => $trend,
            'confidence_score'          => $confidenceScore,
            'confidence_lower'          => $lowerBound,
            'confidence_upper'          => $upperBound,
            'forecast_method'           => $selectedMethod,
            'historical_sales_qty'      => round((float) $totalSalesQty, 2),
            'historical_days_evaluated' => $totalEvaluatedDays,
            'data_quality_status'       => $distinctSalePeriods >= 10 ? 'sufficient' : 'moderate',
        ];
    }

    /**
     * Retrieve daily net sales demand for a product (sales minus returns).
     */
    public function getHistoricalDailyDemand(int $productId, ?int $companyId, ?int $branchId, int $lookbackDays = 180): array
    {
        $startDate = Carbon::today()->subDays($lookbackDays)->toDateString();
        $endDate = Carbon::today()->toDateString();

        // 1. Invoiced quantities by date
        $salesQuery = InvoiceItem::query()
            ->join('invoices', 'invoice_items.invoice_id', '=', 'invoices.id')
            ->where('invoice_items.product_id', $productId)
            ->whereNull('invoices.deleted_at')
            ->whereNotIn('invoices.status', ['draft', 'cancelled', 'void'])
            ->whereDate('invoices.invoice_date', '>=', $startDate)
            ->whereDate('invoices.invoice_date', '<=', $endDate);

        if ($companyId) {
            $salesQuery->where('invoices.company_id', $companyId);
        }
        if ($branchId) {
            $salesQuery->where('invoices.branch_id', $branchId);
        }

        $salesByDate = $salesQuery->select(
            DB::raw('DATE(invoices.invoice_date) as s_date'),
            DB::raw('SUM(invoice_items.quantity) as total_qty')
        )
            ->groupBy('s_date')
            ->pluck('total_qty', 's_date')
            ->all();

        // 2. Return quantities by date
        $returnsQuery = ReturnItem::query()
            ->join('sales_returns', 'return_items.sales_return_id', '=', 'sales_returns.id')
            ->where('return_items.product_id', $productId)
            ->where('sales_returns.status', '!=', 'cancelled')
            ->whereDate('sales_returns.return_date', '>=', $startDate)
            ->whereDate('sales_returns.return_date', '<=', $endDate);

        if ($companyId || $branchId) {
            $returnsQuery->join('warehouses', 'sales_returns.warehouse_id', '=', 'warehouses.id');
            if ($companyId) {
                $returnsQuery->where('warehouses.company_id', $companyId);
            }
            if ($branchId) {
                $returnsQuery->where('warehouses.branch_id', $branchId);
            }
        }

        $returnsByDate = $returnsQuery->select(
            DB::raw('DATE(sales_returns.return_date) as r_date'),
            DB::raw('SUM(return_items.return_qty) as total_ret')
        )
            ->groupBy('r_date')
            ->pluck('total_ret', 'r_date')
            ->all();

        // Build continuous daily sequence
        $daily = [];
        for ($i = $lookbackDays; $i >= 0; $i--) {
            $d = Carbon::today()->subDays($i)->toDateString();
            $sold = isset($salesByDate[$d]) ? (float) $salesByDate[$d] : 0.0;
            $ret = isset($returnsByDate[$d]) ? (float) $returnsByDate[$d] : 0.0;
            $daily[$d] = max(0.0, $sold - $ret);
        }

        return $daily;
    }

    /**
     * Count days where product stock was zero or negative during the lookback period.
     */
    public function countStockoutDays(int $productId, ?int $companyId, ?int $branchId, ?int $warehouseId, int $lookbackDays = 180): int
    {
        $startDate = Carbon::today()->subDays($lookbackDays)->toDateString();

        // Check stock movement records indicating stock_after <= 0
        $movementQuery = StockMovement::query()
            ->where('product_id', $productId)
            ->whereDate('transaction_date', '>=', $startDate)
            ->where('stock_after', '<=', 0);

        if ($companyId) {
            $movementQuery->where('company_id', $companyId);
        }
        if ($branchId) {
            $movementQuery->where('branch_id', $branchId);
        }
        if ($warehouseId) {
            $movementQuery->where('warehouse_id', $warehouseId);
        }

        $stockoutDays = $movementQuery->distinct(DB::raw('DATE(transaction_date)'))->count();

        // Also check if current stock is 0 and no recent movements
        $product = Product::find($productId);
        if ($product && (float) $product->stock_quantity <= 0 && $stockoutDays === 0) {
            $stockoutDays = min($lookbackDays, 14); // Conservative estimate of recent stockout
        }

        return min($lookbackDays, $stockoutDays);
    }

    /**
     * Croston's Method for intermittent demand series.
     * Separates demand size z and inter-arrival time p: F = z / p.
     */
    public function calculateCrostonDailyDemand(array $dailyDemand, float $alpha = 0.15): float
    {
        $z = null; // estimated non-zero demand size
        $p = null; // estimated interval between demand events
        $intervalCounter = 0;

        foreach ($dailyDemand as $qty) {
            $intervalCounter++;
            if ($qty > 0) {
                if ($z === null) {
                    $z = (float) $qty;
                    $p = (float) $intervalCounter;
                } else {
                    $z = $z + $alpha * ($qty - $z);
                    $p = $p + $alpha * ($intervalCounter - $p);
                }
                $intervalCounter = 0;
            }
        }

        if ($z === null || $p === null || $p <= 0) {
            return 0.0;
        }

        return $z / $p;
    }

    /**
     * Weighted Moving Average giving highest weight to recent days.
     */
    public function calculateWeightedMovingAverage(array $dailyDemand, int $window = 30): float
    {
        $slice = array_slice($dailyDemand, -$window);
        $n = count($slice);
        if ($n === 0) {
            return 0.0;
        }

        $weightedSum = 0.0;
        $weightTotal = 0;
        $i = 1;

        foreach ($slice as $qty) {
            $weightedSum += ($qty * $i);
            $weightTotal += $i;
            $i++;
        }

        return $weightTotal > 0 ? ($weightedSum / $weightTotal) : 0.0;
    }

    /**
     * Single Exponential Smoothing.
     */
    public function calculateExponentialSmoothing(array $dailyDemand, float $alpha = 0.3): float
    {
        if (empty($dailyDemand)) {
            return 0.0;
        }

        $values = array_values($dailyDemand);
        $forecast = (float) $values[0];

        foreach ($values as $actual) {
            $forecast = ($alpha * $actual) + ((1.0 - $alpha) * $forecast);
        }

        return max(0.0, $forecast);
    }

    /**
     * Determine trend direction by comparing the latest 30 days vs previous 30 days.
     */
    public function determineTrend(array $dailyDemand): string
    {
        $recent30 = array_slice($dailyDemand, -30);
        $prior30 = array_slice($dailyDemand, -60, 30);

        $recentSum = array_sum($recent30);
        $priorSum = array_sum($prior30);

        if ($priorSum <= 0) {
            return $recentSum > 0 ? 'increasing' : 'stable';
        }

        $changeRatio = ($recentSum - $priorSum) / $priorSum;

        if ($changeRatio >= 0.15) {
            return 'increasing';
        }
        if ($changeRatio <= -0.15) {
            return 'declining';
        }

        // Check volatility
        $std = $this->calculateStandardDeviation($recent30);
        $mean = array_sum($recent30) / max(1, count($recent30));
        if ($mean > 0 && ($std / $mean) > 1.2) {
            return 'volatile';
        }

        return 'stable';
    }

    /**
     * Standard deviation helper.
     */
    public function calculateStandardDeviation(array $values): float
    {
        $count = count($values);
        if ($count <= 1) {
            return 0.0;
        }

        $mean = array_sum($values) / $count;
        $variance = 0.0;

        foreach ($values as $v) {
            $variance += pow($v - $mean, 2);
        }

        return sqrt($variance / ($count - 1));
    }
}
