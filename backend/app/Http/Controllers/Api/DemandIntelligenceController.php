<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CustomerPurchasePrediction;
use App\Models\DemandForecast;
use App\Models\InventoryReorderRecommendation;
use App\Models\Product;
use App\Services\DemandIntelligence\AIExplanationService;
use App\Services\DemandIntelligence\CustomerPurchasePredictionService;
use App\Services\DemandIntelligence\DemandForecastService;
use App\Services\DemandIntelligence\ForecastAccuracyService;
use App\Services\DemandIntelligence\InventoryReorderService;
use App\Services\DemandIntelligence\SeasonalDemandService;
use App\Services\DemandIntelligence\SlowMovingInventoryService;
use App\Services\TenantContext;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;

class DemandIntelligenceController extends Controller
{
    protected DemandForecastService $forecastService;
    protected CustomerPurchasePredictionService $customerService;
    protected InventoryReorderService $reorderService;
    protected SeasonalDemandService $seasonalService;
    protected SlowMovingInventoryService $slowMovingService;
    protected ForecastAccuracyService $accuracyService;
    protected AIExplanationService $explanationService;

    public function __construct(
        DemandForecastService $forecastService,
        CustomerPurchasePredictionService $customerService,
        InventoryReorderService $reorderService,
        SeasonalDemandService $seasonalService,
        SlowMovingInventoryService $slowMovingService,
        ForecastAccuracyService $accuracyService,
        AIExplanationService $explanationService
    ) {
        $this->forecastService = $forecastService;
        $this->customerService = $customerService;
        $this->reorderService = $reorderService;
        $this->seasonalService = $seasonalService;
        $this->slowMovingService = $slowMovingService;
        $this->accuracyService = $accuracyService;
        $this->explanationService = $explanationService;
    }

    /**
     * High-level executive KPI overview.
     */
    public function overview(Request $request): JsonResponse
    {
        [$companyId, $branchId] = TenantContext::resolveScope(
            $request->query('company_id') ? (int) $request->query('company_id') : null,
            $request->query('branch_id') ? (int) $request->query('branch_id') : null
        );

        $productCount = Product::query()->where('active', true)
            ->when($companyId, fn ($q) => $q->where(fn ($sub) => $sub->where('company_id', $companyId)->orWhereNull('company_id')))
            ->when($branchId, fn ($q) => $q->where(fn ($sub) => $sub->where('branch_id', $branchId)->orWhereNull('branch_id')))
            ->count();

        $forecastCount = DemandForecast::query()
            ->when($companyId, fn ($q) => $q->where('company_id', $companyId))
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->where('forecast_period', '30d')
            ->count();

        // Reorder urgency counts
        $reorders = InventoryReorderRecommendation::query()
            ->when($companyId, fn ($q) => $q->where('company_id', $companyId))
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->select('urgency_status', DB::raw('count(*) as total'))
            ->groupBy('urgency_status')
            ->pluck('total', 'urgency_status')
            ->all();

        $criticalStockouts = $reorders['critical_stockout'] ?? 0;
        $reorderNow = $reorders['reorder_now'] ?? 0;
        $reorderSoon = $reorders['reorder_soon'] ?? 0;
        $overstockRisk = $reorders['overstock_risk'] ?? 0;

        // Customer prediction counts
        $customerTrends = CustomerPurchasePrediction::query()
            ->when($companyId, fn ($q) => $q->where('company_id', $companyId))
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->select('engagement_trend', DB::raw('count(*) as total'))
            ->groupBy('engagement_trend')
            ->pluck('total', 'engagement_trend')
            ->all();

        $reorderWindowOpen = $customerTrends['reorder_window_open'] ?? 0;
        $atRiskChurn = ($customerTrends['at_risk_churn'] ?? 0) + ($customerTrends['churned'] ?? 0);

        // Slow moving summary
        $slowSummary = $this->slowMovingService->getSlowMovingInventory([
            'company_id' => $companyId,
            'branch_id'  => $branchId,
        ]);

        // Seasonal active events
        $seasonalData = $this->seasonalService->getSeasonalIntelligence([
            'company_id' => $companyId,
            'branch_id'  => $branchId,
        ]);
        $activeEventsCount = count(array_filter($seasonalData['calendar_events'], fn ($e) => $e['is_active_now']));

        // Accuracy report
        $accuracy = $this->accuracyService->getAccuracyReport([
            'company_id' => $companyId,
            'branch_id'  => $branchId,
        ]);

        return response()->json([
            'success' => true,
            'data'    => [
                'kpis' => [
                    'active_products_count'   => $productCount,
                    'forecasted_products'     => $forecastCount,
                    'critical_stockout_count' => $criticalStockouts,
                    'reorder_needed_count'    => $criticalStockouts + $reorderNow,
                    'reorder_soon_count'      => $reorderSoon,
                    'overstock_count'         => $overstockRisk,
                    'reorder_window_clients'  => $reorderWindowOpen,
                    'at_risk_clients'         => $atRiskChurn,
                    'active_festivals_count'  => $activeEventsCount,
                    'dead_capital_locked'     => $slowSummary['summary']['dead_capital_locked'] ?? 0.0,
                    'total_capital_in_stock'  => $slowSummary['summary']['total_capital_in_stock'] ?? 0.0,
                    'forecast_accuracy_pct'   => $accuracy['metrics']['accuracy_percentage'] ?? null,
                    'forecast_wape'           => $accuracy['metrics']['wape'] ?? null,
                ],
                'upcoming_festivals' => array_slice($seasonalData['calendar_events'], 0, 3),
                'top_reorders'       => InventoryReorderRecommendation::with('product:id,name,sku,sale_price,purchase_price')
                    ->when($companyId, fn ($q) => $q->where('company_id', $companyId))
                    ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
                    ->whereIn('urgency_status', ['critical_stockout', 'reorder_now'])
                    ->orderBy('expected_stockout_date', 'asc')
                    ->limit(5)
                    ->get(),
            ],
        ]);
    }

    /**
     * Product demand forecasts list with filtering.
     */
    public function forecasts(Request $request): JsonResponse
    {
        [$companyId, $branchId] = TenantContext::resolveScope(
            $request->query('company_id') ? (int) $request->query('company_id') : null,
            $request->query('branch_id') ? (int) $request->query('branch_id') : null
        );

        $horizon = $request->query('horizon', '30d');
        if (!in_array($horizon, ['7d', '15d', '30d', '60d', '90d'])) {
            $horizon = '30d';
        }

        $query = DemandForecast::query()
            ->with(['product:id,name,sku,barcode,brand,sale_price,purchase_price,stock_quantity'])
            ->where('forecast_period', $horizon)
            ->when($companyId, fn ($q) => $q->where('company_id', $companyId))
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId));

        if ($request->filled('trend')) {
            $query->where('demand_trend', $request->query('trend'));
        }

        if ($request->filled('status')) {
            $query->where('data_quality_status', $request->query('status'));
        }

        if ($request->filled('search')) {
            $s = trim($request->query('search'));
            $query->whereHas('product', function ($q) use ($s) {
                $q->where('name', 'like', "%{$s}%")->orWhere('sku', 'like', "%{$s}%");
            });
        }

        // If forecasts for the requested horizon do not exist, run automatic generation
        if ($query->count() === 0 && !DemandForecast::where('forecast_period', $horizon)->exists()) {
            $this->forecastService->generateForecasts([
                'company_id' => $companyId,
                'branch_id'  => $branchId,
                'horizon'    => $horizon,
            ]);
        }

        $sort = $request->query('sort', 'forecast_quantity');
        $dir = $request->query('dir', 'desc');
        $perPage = min(100, max(5, (int) $request->query('per_page', 20)));

        $forecasts = $query->orderBy($sort, $dir)->paginate($perPage);

        return response()->json([
            'success' => true,
            'data'    => $forecasts,
        ]);
    }

    /**
     * Customer buying forecasts & purchase intervals.
     */
    public function customerPredictions(Request $request): JsonResponse
    {
        [$companyId, $branchId] = TenantContext::resolveScope(
            $request->query('company_id') ? (int) $request->query('company_id') : null,
            $request->query('branch_id') ? (int) $request->query('branch_id') : null
        );

        $query = CustomerPurchasePrediction::query()
            ->with(['customer:id,name,phone,email,billing_city,billing_state'])
            ->when($companyId, fn ($q) => $q->where('company_id', $companyId))
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId));

        if ($request->filled('trend')) {
            $query->where('engagement_trend', $request->query('trend'));
        }

        if ($request->filled('search')) {
            $s = trim($request->query('search'));
            $query->whereHas('customer', function ($q) use ($s) {
                $q->where('name', 'like', "%{$s}%")->orWhere('phone', 'like', "%{$s}%");
            });
        }

        if ($query->count() === 0 && !CustomerPurchasePrediction::exists()) {
            $this->customerService->generatePredictions([
                'company_id' => $companyId,
                'branch_id'  => $branchId,
            ]);
        }

        $perPage = min(100, max(5, (int) $request->query('per_page', 20)));
        $predictions = $query->orderByDesc('repeat_probability')->paginate($perPage);

        return response()->json([
            'success' => true,
            'data'    => $predictions,
        ]);
    }

    /**
     * Smart inventory reorder recommendations list.
     */
    public function reorderRecommendations(Request $request): JsonResponse
    {
        [$companyId, $branchId] = TenantContext::resolveScope(
            $request->query('company_id') ? (int) $request->query('company_id') : null,
            $request->query('branch_id') ? (int) $request->query('branch_id') : null
        );

        $query = InventoryReorderRecommendation::query()
            ->with([
                'product:id,name,sku,barcode,unit,stock_quantity,purchase_price,sale_price',
                'supplier:id,name,phone,email',
            ])
            ->when($companyId, fn ($q) => $q->where('company_id', $companyId))
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId));

        if ($request->filled('urgency')) {
            $query->where('urgency_status', $request->query('urgency'));
        }

        if ($request->filled('approval_status')) {
            $query->where('approval_status', $request->query('approval_status'));
        }

        if ($request->filled('search')) {
            $s = trim($request->query('search'));
            $query->whereHas('product', function ($q) use ($s) {
                $q->where('name', 'like', "%{$s}%")->orWhere('sku', 'like', "%{$s}%");
            });
        }

        if ($query->count() === 0 && !InventoryReorderRecommendation::exists()) {
            $this->reorderService->generateRecommendations([
                'company_id' => $companyId,
                'branch_id'  => $branchId,
            ]);
        }

        $perPage = min(100, max(5, (int) $request->query('per_page', 20)));
        $reorders = $query->orderByRaw("CASE urgency_status 
            WHEN 'critical_stockout' THEN 1 
            WHEN 'reorder_now' THEN 2 
            WHEN 'reorder_soon' THEN 3 
            WHEN 'insufficient_data' THEN 4 
            WHEN 'sufficient_inventory' THEN 5 
            WHEN 'overstock_risk' THEN 6 
            ELSE 7 END")
            ->orderBy('expected_stockout_date', 'asc')
            ->paginate($perPage);

        return response()->json([
            'success' => true,
            'data'    => $reorders,
        ]);
    }

    /**
     * Critical and high-risk stockout risks.
     */
    public function stockoutRisks(Request $request): JsonResponse
    {
        [$companyId, $branchId] = TenantContext::resolveScope(
            $request->query('company_id') ? (int) $request->query('company_id') : null,
            $request->query('branch_id') ? (int) $request->query('branch_id') : null
        );

        $risks = InventoryReorderRecommendation::query()
            ->with(['product:id,name,sku,stock_quantity,purchase_price', 'supplier:id,name'])
            ->when($companyId, fn ($q) => $q->where('company_id', $companyId))
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->whereIn('urgency_status', ['critical_stockout', 'reorder_now'])
            ->orderBy('expected_stockout_date', 'asc')
            ->limit(30)
            ->get();

        return response()->json([
            'success' => true,
            'data'    => $risks,
        ]);
    }

    /**
     * Festival calendar and seasonal demand intelligence.
     */
    public function seasonalForecasts(Request $request): JsonResponse
    {
        [$companyId, $branchId] = TenantContext::resolveScope(
            $request->query('company_id') ? (int) $request->query('company_id') : null,
            $request->query('branch_id') ? (int) $request->query('branch_id') : null
        );

        $data = $this->seasonalService->getSeasonalIntelligence([
            'company_id' => $companyId,
            'branch_id'  => $branchId,
            'season'     => $request->query('season'),
            'search'     => $request->query('search'),
        ]);

        return response()->json([
            'success' => true,
            'data'    => $data,
        ]);
    }

    /**
     * Slow-moving, dead stock, and aging inventory.
     */
    public function slowMoving(Request $request): JsonResponse
    {
        [$companyId, $branchId] = TenantContext::resolveScope(
            $request->query('company_id') ? (int) $request->query('company_id') : null,
            $request->query('branch_id') ? (int) $request->query('branch_id') : null
        );

        $data = $this->slowMovingService->getSlowMovingInventory([
            'company_id' => $companyId,
            'branch_id'  => $branchId,
            'search'     => $request->query('search'),
            'severity'   => $request->query('severity'),
        ]);

        return response()->json([
            'success' => true,
            'data'    => $data,
        ]);
    }

    /**
     * Forecast accuracy metrics and backtesting snapshots.
     */
    public function accuracy(Request $request): JsonResponse
    {
        [$companyId, $branchId] = TenantContext::resolveScope(
            $request->query('company_id') ? (int) $request->query('company_id') : null,
            $request->query('branch_id') ? (int) $request->query('branch_id') : null
        );

        $report = $this->accuracyService->getAccuracyReport([
            'company_id' => $companyId,
            'branch_id'  => $branchId,
        ]);

        return response()->json([
            'success' => true,
            'data'    => $report,
        ]);
    }

    /**
     * Trigger fresh calculation for forecasts, reorders, and customer purchase windows.
     */
    public function generate(Request $request): JsonResponse
    {
        [$companyId, $branchId] = TenantContext::resolveScope(
            $request->input('company_id') ? (int) $request->input('company_id') : null,
            $request->input('branch_id') ? (int) $request->input('branch_id') : null
        );

        $horizon = $request->input('horizon');
        $params = [
            'company_id' => $companyId,
            'branch_id'  => $branchId,
            'horizon'    => $horizon,
        ];

        $forecasts = $this->forecastService->generateForecasts($params);
        $reorders = $this->reorderService->generateRecommendations($params);
        $customers = $this->customerService->generatePredictions($params);
        $this->accuracyService->runBacktesting($companyId, $branchId);

        return response()->json([
            'success' => true,
            'message' => 'AI Demand Intelligence calculations generated successfully.',
            'data'    => [
                'forecasts_generated' => $forecasts->count(),
                'reorders_calculated' => $reorders->count(),
                'customers_analyzed'  => $customers->count(),
                'calculated_at'       => Carbon::now()->toIso8601String(),
            ],
        ]);
    }

    /**
     * Approve a replenishment recommendation.
     */
    public function approveReorder(Request $request, int $id): JsonResponse
    {
        $rec = InventoryReorderRecommendation::findOrFail($id);

        $rec->update([
            'approval_status' => 'approved',
            'approved_by'     => $request->user()?->id,
            'approved_at'     => Carbon::now(),
            'admin_notes'     => $request->input('notes', $rec->admin_notes),
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Replenishment recommendation approved successfully.',
            'data'    => $rec,
        ]);
    }

    /**
     * Convert an approved recommendation into an existing ERP Purchase Invoice draft.
     */
    public function createPurchaseOrder(Request $request, int $id): JsonResponse
    {
        $userId = $request->user()?->id ?: 1;

        try {
            $po = $this->reorderService->convertToPurchaseOrderDraft($id, $userId);

            return response()->json([
                'success' => true,
                'message' => 'Purchase order draft created successfully.',
                'data'    => [
                    'purchase_invoice_id' => $po->id,
                    'purchase_number'     => $po->purchase_number,
                    'supplier_id'         => $po->supplier_id,
                    'grand_total'         => $po->grand_total,
                    'status'              => $po->status,
                ],
            ]);
        } catch (\Throwable $e) {
            Log::error("Failed to convert reorder recommendation {$id} to PO: " . $e->getMessage());

            return response()->json([
                'success' => false,
                'message' => 'Failed to create purchase order: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Generate an AI executive explanation for a product demand position.
     */
    public function explain(Request $request, int $productId): JsonResponse
    {
        try {
            $result = $this->explanationService->explainForecastOrReorder($productId);

            return response()->json([
                'success' => true,
                'data'    => $result,
            ]);
        } catch (\Throwable $e) {
            Log::warning("Demand Intelligence explanation fallback invoked for product {$productId}: " . $e->getMessage());

            return response()->json([
                'success' => true,
                'data'    => [
                    'success'     => true,
                    'product_id'  => $productId,
                    'explanation' => "Statistical demand tracking active. Review safety stock and reorder points based on current velocity.",
                    'source'      => 'system_fallback',
                ],
            ]);
        }
    }
}
