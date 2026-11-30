<?php

namespace App\Services\DemandIntelligence;

use App\Models\InventoryReorderRecommendation;
use App\Models\Product;
use App\Models\ProductWarehouseStock;
use App\Models\PurchaseInvoice;
use App\Models\PurchaseInvoiceItem;
use App\Models\Supplier;
use App\Services\TenantContext;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class InventoryReorderService
{
    protected DemandForecastService $forecastService;

    public function __construct(DemandForecastService $forecastService)
    {
        $this->forecastService = $forecastService;
    }

    /**
     * Compute and cache replenishment recommendations for products in scope.
     */
    public function generateRecommendations(array $filters = []): Collection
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

        $products = $productQuery->get();
        $results = collect();
        $today = Carbon::today();
        $warehouseId = !empty($filters['warehouse_id']) ? (int) $filters['warehouse_id'] : null;

        foreach ($products as $product) {
            $rec = $this->calculateProductReorder($product, $scopedCompanyId, $scopedBranchId, $warehouseId, $today);

            $record = InventoryReorderRecommendation::updateOrCreate(
                [
                    'company_id'   => $scopedCompanyId,
                    'branch_id'    => $scopedBranchId,
                    'warehouse_id' => $warehouseId,
                    'product_id'   => $product->id,
                ],
                [
                    'supplier_id'            => $rec['supplier_id'],
                    'current_stock'          => $rec['current_stock'],
                    'reserved_stock'         => $rec['reserved_stock'],
                    'available_stock'        => $rec['available_stock'],
                    'pending_po_qty'         => $rec['pending_po_qty'],
                    'avg_daily_demand'       => $rec['avg_daily_demand'],
                    'lead_time_days'         => $rec['lead_time_days'],
                    'safety_stock'           => $rec['safety_stock'],
                    'reorder_point'          => $rec['reorder_point'],
                    'suggested_reorder_qty'  => $rec['suggested_reorder_qty'],
                    'estimated_cost'         => $rec['estimated_cost'],
                    'expected_stockout_date' => $rec['expected_stockout_date'],
                    'suggested_reorder_date' => $rec['suggested_reorder_date'],
                    'urgency_status'         => $rec['urgency_status'],
                ]
            );

            $record->setRelation('product', $product);
            if ($record->supplier_id) {
                $record->setRelation('supplier', Supplier::find($record->supplier_id));
            }
            $results->push($record);
        }

        return $results;
    }

    /**
     * Calculate reorder dynamics for a single product.
     */
    public function calculateProductReorder(
        Product $product,
        ?int $companyId,
        ?int $branchId,
        ?int $warehouseId,
        Carbon $today
    ): array {
        // 1. Current stock, reserved stock, and available stock
        $currentStock = (float) $product->stock_quantity;
        $reservedStock = 0.0;
        $warehouseStock = null;

        if ($warehouseId) {
            $warehouseStock = ProductWarehouseStock::where('product_id', $product->id)
                ->where('warehouse_id', $warehouseId)
                ->first();
            if ($warehouseStock) {
                $currentStock = (float) $warehouseStock->quantity;
                $reservedStock = (float) $warehouseStock->reserved_quantity;
            }
        }

        // 2. Pending purchase quantities (PO sent or partially received, not closed)
        $pendingPoQty = (float) PurchaseInvoiceItem::query()
            ->join('purchase_invoices', 'purchase_invoice_items.purchase_invoice_id', '=', 'purchase_invoices.id')
            ->where('purchase_invoice_items.product_id', $product->id)
            ->whereNull('purchase_invoices.deleted_at')
            ->whereIn('purchase_invoices.status', ['pending', 'ordered', 'partial'])
            ->where(function ($q) {
                $q->whereNull('purchase_invoices.receipt_status')
                    ->orWhere('purchase_invoices.receipt_status', '!=', 'received');
            })
            ->sum(DB::raw('CASE WHEN (purchase_invoice_items.quantity - COALESCE(purchase_invoice_items.received_quantity, 0)) > 0 THEN (purchase_invoice_items.quantity - COALESCE(purchase_invoice_items.received_quantity, 0)) ELSE 0 END'));

        $availableStock = max(0.0, ($currentStock - $reservedStock) + $pendingPoQty);

        // 3. Historical daily demand & variability
        $dailyDemand = $this->forecastService->getHistoricalDailyDemand($product->id, $companyId, $branchId, 90);
        $nonZeroSales = array_filter($dailyDemand, fn ($q) => $q > 0);
        $totalSalesQty = array_sum($dailyDemand);
        $distinctSaleDays = count($nonZeroSales);

        // 4. Supplier lead time and preferred supplier
        $supplierInfo = $this->resolvePreferredSupplierAndLeadTime($product->id, $companyId);
        $leadTimeDays = $supplierInfo['lead_time_days'];
        $supplierId = $supplierInfo['supplier_id'];
        $unitCost = (float) ($supplierInfo['unit_cost'] ?: ($product->purchase_price ?: 0.0));

        // Insufficient historical data
        if ($distinctSaleDays < 2 || $totalSalesQty <= 0) {
            $configuredMin = (float) ($product->reorder_level ?: 0.0);
            $urgency = ($currentStock <= 0) ? 'critical_stockout' : (($currentStock <= $configuredMin && $configuredMin > 0) ? 'reorder_now' : 'insufficient_data');
            $suggestedQty = ($currentStock < $configuredMin) ? ($configuredMin - $currentStock) : 0.0;

            return [
                'supplier_id'            => $supplierId,
                'current_stock'          => $currentStock,
                'reserved_stock'         => $reservedStock,
                'available_stock'        => $availableStock,
                'pending_po_qty'         => $pendingPoQty,
                'avg_daily_demand'       => 0.0,
                'lead_time_days'         => $leadTimeDays,
                'safety_stock'           => 0.0,
                'reorder_point'          => $configuredMin,
                'suggested_reorder_qty'  => round($suggestedQty, 2),
                'estimated_cost'         => round($suggestedQty * $unitCost, 2),
                'expected_stockout_date' => ($currentStock <= 0) ? $today->toDateString() : null,
                'suggested_reorder_date' => ($urgency === 'reorder_now' || $urgency === 'critical_stockout') ? $today->toDateString() : null,
                'urgency_status'         => $urgency,
            ];
        }

        // Daily demand rate (last 90 days)
        $avgDailyDemand = $totalSalesQty / 90.0;
        $stdDevDemand = $this->forecastService->calculateStandardDeviation($dailyDemand);

        // Safety Stock = Z (1.65 for 95% service level) * stdDev * sqrt(leadTime)
        $safetyStock = round(1.65 * $stdDevDemand * sqrt($leadTimeDays), 2);
        // Ensure safety stock is at least configured reorder_level if higher
        if ((float) $product->reorder_level > $safetyStock) {
            $safetyStock = (float) $product->reorder_level;
        }

        // Reorder Point = (Avg Daily Demand * Lead Time) + Safety Stock
        $reorderPoint = round(($avgDailyDemand * $leadTimeDays) + $safetyStock, 2);

        // Replenishment target (cover lead time + 30 days review cycle + safety stock)
        $reviewCycleDays = 30;
        $targetStock = ($avgDailyDemand * ($leadTimeDays + $reviewCycleDays)) + $safetyStock;
        $rawSuggestedQty = max(0.0, $targetStock - $availableStock);

        // Round to whole numbers or realistic decimal
        $suggestedReorderQty = round($rawSuggestedQty, 2);

        // Expected stockout date
        $daysUntilStockout = ($avgDailyDemand > 0) ? ($availableStock / $avgDailyDemand) : 999;
        $expectedStockoutDate = null;
        if ($daysUntilStockout <= 180) {
            $expectedStockoutDate = $today->copy()->addDays((int) floor($daysUntilStockout))->toDateString();
        }

        // Urgency status
        if ($availableStock <= 0 || $daysUntilStockout <= $leadTimeDays) {
            $urgencyStatus = 'critical_stockout';
            $suggestedReorderDate = $today->toDateString();
        } elseif ($availableStock <= $reorderPoint) {
            $urgencyStatus = 'reorder_now';
            $suggestedReorderDate = $today->toDateString();
        } elseif ($availableStock <= ($reorderPoint * 1.25)) {
            $urgencyStatus = 'reorder_soon';
            $daysToRop = max(1, (int) floor(($availableStock - $reorderPoint) / max(0.01, $avgDailyDemand)));
            $suggestedReorderDate = $today->copy()->addDays($daysToRop)->toDateString();
        } elseif ($availableStock > ($reorderPoint + ($avgDailyDemand * 90))) {
            $urgencyStatus = 'overstock_risk';
            $suggestedReorderDate = null;
            $suggestedReorderQty = 0.0;
        } else {
            $urgencyStatus = 'sufficient_inventory';
            $daysToRop = max(1, (int) floor(($availableStock - $reorderPoint) / max(0.01, $avgDailyDemand)));
            $suggestedReorderDate = $today->copy()->addDays($daysToRop)->toDateString();
            $suggestedReorderQty = 0.0;
        }

        $estimatedCost = round($suggestedReorderQty * $unitCost, 2);

        return [
            'supplier_id'            => $supplierId,
            'current_stock'          => $currentStock,
            'reserved_stock'         => $reservedStock,
            'available_stock'        => $availableStock,
            'pending_po_qty'         => $pendingPoQty,
            'avg_daily_demand'       => round($avgDailyDemand, 3),
            'lead_time_days'         => $leadTimeDays,
            'safety_stock'           => $safetyStock,
            'reorder_point'          => $reorderPoint,
            'suggested_reorder_qty'  => $suggestedReorderQty,
            'estimated_cost'         => $estimatedCost,
            'expected_stockout_date' => $expectedStockoutDate,
            'suggested_reorder_date' => $suggestedReorderDate,
            'urgency_status'         => $urgencyStatus,
        ];
    }

    /**
     * Resolve most frequent supplier and measure historical lead time from actual purchase records.
     */
    protected function resolvePreferredSupplierAndLeadTime(int $productId, ?int $companyId): array
    {
        $defaultLeadTime = 7;

        $recentPurchase = PurchaseInvoiceItem::query()
            ->join('purchase_invoices', 'purchase_invoice_items.purchase_invoice_id', '=', 'purchase_invoices.id')
            ->where('purchase_invoice_items.product_id', $productId)
            ->whereNull('purchase_invoices.deleted_at')
            ->orderByDesc('purchase_invoices.purchase_date')
            ->select(
                'purchase_invoices.supplier_id',
                'purchase_invoices.purchase_date',
                'purchase_invoices.received_at',
                'purchase_invoice_items.purchase_price'
            )
            ->first();

        if (!$recentPurchase || !$recentPurchase->supplier_id) {
            // Fallback to first active supplier in company if any
            $fallbackSupplier = Supplier::query()->where('is_active', true);
            if ($companyId) {
                $fallbackSupplier->where('company_id', $companyId);
            }
            $fallback = $fallbackSupplier->first();

            return [
                'supplier_id'    => $fallback?->id,
                'lead_time_days' => $defaultLeadTime,
                'unit_cost'      => null,
            ];
        }

        $leadTime = $defaultLeadTime;
        if (!empty($recentPurchase->purchase_date) && !empty($recentPurchase->received_at)) {
            $pDate = Carbon::parse($recentPurchase->purchase_date);
            $rDate = Carbon::parse($recentPurchase->received_at);
            $diff = (int) $pDate->diffInDays($rDate);
            if ($diff > 0 && $diff <= 60) {
                $leadTime = $diff;
            }
        }

        return [
            'supplier_id'    => (int) $recentPurchase->supplier_id,
            'lead_time_days' => $leadTime,
            'unit_cost'      => (float) $recentPurchase->purchase_price,
        ];
    }

    /**
     * Convert an approved recommendation into an existing ERP PurchaseInvoice DRAFT.
     * Guaranteed never to auto-submit or execute unauthorized stock movements.
     */
    public function convertToPurchaseOrderDraft(int $recommendationId, int $userId): PurchaseInvoice
    {
        $rec = InventoryReorderRecommendation::findOrFail($recommendationId);
        $product = Product::findOrFail($rec->product_id);

        return DB::transaction(function () use ($rec, $product, $userId) {
            $companyId = $rec->company_id ?: $product->company_id;
            $branchId = $rec->branch_id ?: $product->branch_id;
            $supplierId = $rec->supplier_id;

            if (!$supplierId) {
                $supplier = Supplier::where('is_active', true);
                if ($companyId) {
                    $supplier->where('company_id', $companyId);
                }
                $supplierId = $supplier->value('id');
            }

            $orderQuantity = $rec->suggested_reorder_qty > 0 ? (float) $rec->suggested_reorder_qty : 10.0;
            $unitCost = (float) ($product->purchase_price ?: 0.0);
            $subtotal = round($orderQuantity * $unitCost, 2);
            $taxRate = (float) ($product->tax_rate ?: 18.0);
            $taxAmount = round($subtotal * ($taxRate / 100), 2);
            $grandTotal = round($subtotal + $taxAmount, 2);

            $purchaseNumber = 'PO-AI-' . date('Ymd') . '-' . str_pad((string) random_int(1, 9999), 4, '0', STR_PAD_LEFT);

            $po = PurchaseInvoice::create([
                'company_id'             => $companyId,
                'branch_id'              => $branchId,
                'warehouse_id'           => $rec->warehouse_id,
                'supplier_id'            => $supplierId,
                'purchase_number'        => $purchaseNumber,
                'bill_number'            => $purchaseNumber,
                'purchase_date'          => Carbon::today()->toDateString(),
                'expected_delivery_date' => Carbon::today()->addDays($rec->lead_time_days ?: 7)->toDateString(),
                'status'                 => 'draft', // DRAFT state requires human approval
                'receipt_status'         => 'pending',
                'payment_status'         => 'unpaid',
                'subtotal'               => $subtotal,
                'tax_amount'             => $taxAmount,
                'grand_total'            => $grandTotal,
                'notes'                  => "Draft generated by AI Demand Intelligence replenishment engine for product: {$product->name} (SKU: {$product->sku}).",
                'internal_remarks'       => "Suggested ROP: {$rec->reorder_point}, Available Stock: {$rec->available_stock}, Safety Stock: {$rec->safety_stock}",
            ]);

            PurchaseInvoiceItem::create([
                'purchase_invoice_id' => $po->id,
                'product_id'          => $product->id,
                'product_name'        => $product->name,
                'sku'                 => $product->sku,
                'unit'                => $product->unit ?: 'PCS',
                'quantity'            => $orderQuantity,
                'received_quantity'   => 0,
                'purchase_price'      => $unitCost,
                'gst_slab'            => $taxRate,
                'total'               => $grandTotal,
            ]);

            // Update recommendation status
            $rec->update([
                'approval_status'     => 'converted_to_po',
                'approved_by'         => $userId,
                'approved_at'         => Carbon::now(),
                'purchase_invoice_id' => $po->id,
            ]);

            return $po;
        });
    }
}
