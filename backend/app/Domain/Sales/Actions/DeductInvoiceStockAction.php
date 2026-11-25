<?php

namespace App\Domain\Sales\Actions;

use App\Models\Invoice;
use App\Models\Product;
use App\Models\ProductWarehouseStock;
use App\Models\StockMovement;
use App\Models\Warehouse;
use Illuminate\Support\Facades\Auth;

class DeductInvoiceStockAction
{
    /**
     * Deducts stock for an invoice across product totals and specific warehouse stocks.
     * Respects the business rule intentionally permitting negative stock (no zero-clamping).
     */
    public function execute(Invoice $invoice, ?int $explicitWarehouseId = null): void
    {
        $invoice->loadMissing(['items', 'company', 'branch']);

        $companyId    = (int) $invoice->company_id;
        $branchId     = $invoice->branch_id ? (int) $invoice->branch_id : null;
        $warehouseId  = $explicitWarehouseId ?: $this->resolveWarehouseId($invoice);
        $businessDate = $invoice->invoice_date ?? now()->toDateString();

        foreach ($invoice->items as $item) {
            if (empty($item->product_id)) {
                continue;
            }

            $product = Product::lockForUpdate()->find($item->product_id);
            if (! $product) {
                continue;
            }

            $qty = (float) $item->quantity;
            if ($qty <= 0) {
                continue;
            }

            $stockBefore = (float) ($product->stock_quantity ?? 0);
            $stockAfter  = $stockBefore - $qty;

            $product->stock_quantity = $stockAfter;
            $product->save();

            StockMovement::create([
                'product_id'       => $product->id,
                'warehouse_id'     => $warehouseId,
                'company_id'       => $companyId,
                'branch_id'        => $branchId,
                'transaction_type' => 'OUT',
                'reference_type'   => 'sale',
                'reference_id'     => $invoice->id,
                'quantity'         => $qty,
                'unit_price'       => (float) $item->unit_price,
                'stock_before'     => $stockBefore,
                'stock_after'      => $stockAfter,
                'remark'           => 'Invoice #' . $invoice->invoice_no,
                'transaction_date' => $businessDate,
                'created_by'       => Auth::id(),
            ]);

            if ($warehouseId) {
                $whStock = ProductWarehouseStock::where('product_id', $product->id)
                    ->where('warehouse_id', $warehouseId)
                    ->lockForUpdate()
                    ->first();

                if (! $whStock) {
                    $whStock = ProductWarehouseStock::getOrCreateStock(
                        $product->id,
                        $warehouseId,
                        $companyId,
                        $branchId
                    );
                }

                $whStock->quantity = (float) ($whStock->quantity ?? 0) - $qty;
                $whStock->available_quantity = (float) ($whStock->available_quantity ?? 0) - $qty;
                $whStock->save();
            }
        }
    }

    private function resolveWarehouseId(Invoice $invoice): ?int
    {
        $companyId = (int) $invoice->company_id;
        $branchId  = $invoice->branch_id ? (int) $invoice->branch_id : null;

        if (! empty($invoice->warehouse_id)) {
            return (int) $invoice->warehouse_id;
        }

        $whQuery = Warehouse::query()->where('company_id', $companyId);

        if ($branchId) {
            $whQuery->where('branch_id', $branchId);
        }

        $wh = $whQuery->orderBy('id')->first();

        if (! $wh) {
            $wh = Warehouse::where('company_id', $companyId)->orderBy('id')->first();
        }

        return $wh ? (int) $wh->id : null;
    }
}
