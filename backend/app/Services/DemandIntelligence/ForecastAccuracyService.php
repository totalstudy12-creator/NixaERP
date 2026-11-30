<?php

namespace App\Services\DemandIntelligence;

use App\Models\ForecastAccuracySnapshot;
use App\Models\InvoiceItem;
use App\Models\Product;
use App\Services\TenantContext;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class ForecastAccuracyService
{
    protected DemandForecastService $forecastService;

    public function __construct(DemandForecastService $forecastService)
    {
        $this->forecastService = $forecastService;
    }

    /**
     * Run backtesting on historical data using time-based train/test splits.
     * Evaluates predictions against observed sales over test horizons.
     */
    public function runBacktesting(?int $companyId = null, ?int $branchId = null): array
    {
        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope($companyId, $branchId);

        $products = Product::query()
            ->where('active', true)
            ->when($scopedCompanyId, fn ($q) => $q->where(fn ($sub) => $sub->where('company_id', $scopedCompanyId)->orWhereNull('company_id')))
            ->when($scopedBranchId, fn ($q) => $q->where(fn ($sub) => $sub->where('branch_id', $scopedBranchId)->orWhereNull('branch_id')))
            ->limit(50)
            ->get();

        $snapshots = [];
        $totalActual = 0.0;
        $totalAbsError = 0.0;
        $totalBias = 0.0;
        $evaluationCount = 0;

        // Split: Train on data older than 30 days ago, Test on last 30 days
        $testWindowDays = 30;
        $cutoffDate = Carbon::today()->subDays($testWindowDays);

        foreach ($products as $product) {
            $fullSeries = $this->forecastService->getHistoricalDailyDemand($product->id, $scopedCompanyId, $scopedBranchId, 180);

            // Split series
            $trainSeries = array_slice($fullSeries, 0, count($fullSeries) - $testWindowDays);
            $testSeries = array_slice($fullSeries, -$testWindowDays);

            $actualQtyInTest = array_sum($testSeries);
            $trainQty = array_sum($trainSeries);

            if ($trainQty <= 0 && $actualQtyInTest <= 0) {
                continue; // Skip products with no sales in both train and test
            }

            // Generate backtested forecast using train series only
            $stockoutDays = 0;
            $trainForecast = $this->forecastService->calculateProductForecast($product, $trainSeries, $testWindowDays, $stockoutDays);
            $predictedQty = (float) $trainForecast['forecast_quantity'];

            $absError = abs($actualQtyInTest - $predictedQty);
            $bias = $predictedQty - $actualQtyInTest;
            $pctError = $actualQtyInTest > 0 ? round(($absError / $actualQtyInTest) * 100, 2) : ($predictedQty > 0 ? 100.0 : 0.0);

            $snapshot = ForecastAccuracySnapshot::create([
                'company_id'         => $scopedCompanyId,
                'branch_id'          => $scopedBranchId,
                'product_id'         => $product->id,
                'forecast_period'    => '30d',
                'forecast_method'    => $trainForecast['forecast_method'],
                'evaluation_date'    => Carbon::today()->toDateString(),
                'predicted_quantity' => $predictedQty,
                'actual_quantity'    => $actualQtyInTest,
                'absolute_error'     => $absError,
                'percentage_error'   => $pctError,
                'bias'               => $bias,
            ]);

            $totalActual += $actualQtyInTest;
            $totalAbsError += $absError;
            $totalBias += $bias;
            $evaluationCount++;

            $snapshots[] = [
                'product_id'     => $product->id,
                'product_name'   => $product->name,
                'sku'            => $product->sku,
                'method'         => $trainForecast['forecast_method'],
                'predicted_qty'  => round($predictedQty, 2),
                'actual_qty'     => round($actualQtyInTest, 2),
                'absolute_error' => round($absError, 2),
                'bias'           => round($bias, 2),
                'pct_error'      => $pctError,
            ];
        }

        $wape = $totalActual > 0 ? round(($totalAbsError / $totalActual) * 100, 2) : 0.0;
        $mae = $evaluationCount > 0 ? round($totalAbsError / $evaluationCount, 2) : 0.0;
        $avgBias = $evaluationCount > 0 ? round($totalBias / $evaluationCount, 2) : 0.0;
        $accuracyPct = max(0.0, round(100.0 - $wape, 2));

        return [
            'metrics' => [
                'evaluated_products_count' => $evaluationCount,
                'mae'                      => $mae,
                'wape'                     => $wape,
                'accuracy_percentage'      => $totalActual > 0 ? $accuracyPct : null,
                'overall_bias'             => $avgBias,
                'bias_direction'           => $avgBias > 0.5 ? 'over_forecasting' : ($avgBias < -0.5 ? 'under_forecasting' : 'balanced'),
                'evaluation_window'        => "Past {$testWindowDays} days historical split",
            ],
            'product_results' => $snapshots,
        ];
    }

    /**
     * Get latest stored accuracy summary and snapshots.
     */
    public function getAccuracyReport(array $filters = []): array
    {
        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            isset($filters['company_id']) ? (int) $filters['company_id'] : null,
            isset($filters['branch_id']) ? (int) $filters['branch_id'] : null
        );

        $query = ForecastAccuracySnapshot::query()
            ->with('product:id,name,sku,brand')
            ->when($scopedCompanyId, fn ($q) => $q->where('company_id', $scopedCompanyId))
            ->when($scopedBranchId, fn ($q) => $q->where('branch_id', $scopedBranchId))
            ->orderByDesc('evaluation_date')
            ->limit(50);

        $records = $query->get();

        if ($records->isEmpty()) {
            return $this->runBacktesting($scopedCompanyId, $scopedBranchId);
        }

        $totalActual = (float) $records->sum('actual_quantity');
        $totalAbsError = (float) $records->sum('absolute_error');
        $totalBias = (float) $records->sum('bias');
        $count = $records->count();

        $wape = $totalActual > 0 ? round(($totalAbsError / $totalActual) * 100, 2) : 0.0;
        $mae = $count > 0 ? round($totalAbsError / $count, 2) : 0.0;
        $avgBias = $count > 0 ? round($totalBias / $count, 2) : 0.0;
        $accuracyPct = $totalActual > 0 ? max(0.0, round(100.0 - $wape, 2)) : null;

        return [
            'metrics' => [
                'evaluated_products_count' => $count,
                'mae'                      => $mae,
                'wape'                     => $wape,
                'accuracy_percentage'      => $accuracyPct,
                'overall_bias'             => $avgBias,
                'bias_direction'           => $avgBias > 0.5 ? 'over_forecasting' : ($avgBias < -0.5 ? 'under_forecasting' : 'balanced'),
                'evaluation_window'        => 'Past 30 days historical split',
            ],
            'product_results' => $records->map(fn ($r) => [
                'product_id'     => $r->product_id,
                'product_name'   => $r->product?->name ?? "Product #{$r->product_id}",
                'sku'            => $r->product?->sku ?? '',
                'method'         => $r->forecast_method,
                'predicted_qty'  => (float) $r->predicted_quantity,
                'actual_qty'     => (float) $r->actual_quantity,
                'absolute_error' => (float) $r->absolute_error,
                'bias'           => (float) $r->bias,
                'pct_error'      => (float) $r->percentage_error,
            ])->all(),
        ];
    }
}
