<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\Company;
use App\Models\Branch;
use App\Models\Warehouse;
use App\Models\ProductWarehouseStock;
use App\Models\StockMovement;
use App\Models\ProductPurchasePriceHistory;
use App\Services\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Auth;

class ProductController extends Controller
{
    /**
     * Display a listing of products with optional pagination or all.
     */
    /**
     * Check if user can view purchase price.
     */
    private function canViewPurchasePrice(?Request $request = null): bool
    {
        $user = $request?->user() ?? Auth::user();
        if (!$user) {
            return false;
        }
        if ($user->hasRole('Admin') || $user->hasRole('Super Admin')) {
            return true;
        }
        return $user->hasPermission('products.purchase_price.view')
            || $user->hasPermission('view purchase price')
            || $user->hasPermission('wms.inventory.view_cost');
    }

    /**
     * Check if user can edit purchase price.
     */
    private function canEditPurchasePrice(?Request $request = null): bool
    {
        $user = $request?->user() ?? Auth::user();
        if (!$user) {
            return false;
        }
        if ($user->hasRole('Admin') || $user->hasRole('Super Admin')) {
            return true;
        }
        return $user->hasPermission('products.purchase_price.edit')
            || $user->hasPermission('edit purchase price')
            || $this->canViewPurchasePrice($request);
    }

    public function index(Request $request)
    {
        $perPage = $request->input('per_page', 15);

        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            $request->filled('company_id') ? (int) $request->input('company_id') : null,
            ($request->filled('branch_id') && $request->input('branch_id') !== 'all') ? (int) $request->input('branch_id') : null
        );

        $query = Product::with(['company:id,name', 'branch:id,name,company_id'])->orderBy('name');
        if ($scopedCompanyId !== null) {
            $query->where('company_id', $scopedCompanyId);
        }
        if ($scopedBranchId !== null) {
            $query->where('branch_id', $scopedBranchId);
        }

        if ($perPage === 'all') {
            try {
                $products = (clone $query)->get();
            } catch (\Exception $e) {
                $products = Product::orderBy('name')->get();
            }
            if (!$this->canViewPurchasePrice($request)) {
                $products->each(function ($product) {
                    $product->makeHidden('purchase_price');
                    $product->purchase_price = null;
                });
            }
            return $products;
        }

        try {
            $products = (clone $query)->paginate((int) $perPage);
        } catch (\Exception $e) {
            $products = Product::orderBy('name')->paginate((int) $perPage);
        }

        if (!$this->canViewPurchasePrice($request)) {
            $items = ($products instanceof \Illuminate\Contracts\Pagination\LengthAwarePaginator)
                ? $products->getCollection()
                : $products;
            $items->each(function ($product) {
                $product->makeHidden('purchase_price');
                $product->purchase_price = null;
            });
        }

        return $products;
    }

    /**
     * Store a newly created product.
     * Also creates initial stock record if stock_quantity > 0 and warehouse_id provided.
     */
    public function store(Request $request)
    {
        $data = $request->validate([
            'company_id'     => 'required|exists:companies,id',
            'branch_id'      => 'nullable|exists:branches,id',
            'name'           => 'required|string|max:255',
            'sku'            => 'nullable|string|max:100|unique:products,sku',
            'barcode'        => 'nullable|string|max:100|unique:products,barcode',
            'qr_code'        => 'nullable|string|max:255',
            'brand'          => 'nullable|string|max:255',
            'unit'           => 'nullable|string|max:50',
            'purchase_price' => 'nullable|numeric|min:0',
            'sale_price'     => 'nullable|numeric|min:0',
            'tax_rate'       => 'nullable|numeric|min:0',
            'stock_quantity' => 'nullable|numeric|min:0',
            'reorder_level'  => 'nullable|numeric|min:0',
            'description'    => 'nullable|string',
            'active'         => 'boolean',
            'warehouse_id'   => 'nullable|exists:warehouses,id',
        ]);

        if (empty($data['sku'])) {
            $data['sku'] = Product::generateUniqueSku($data['name'] ?? null);
        }
        if (empty($data['barcode'])) {
            $data['barcode'] = Product::generateUniqueBarcode();
        }
        if (empty($data['qr_code'])) {
            $data['qr_code'] = Product::generateUniqueQrCode($data['sku'] ?? 'PRD', $data['company_id'] ?? null);
        }

        $data = $this->prepareProductData($data);

        if (!$this->canEditPurchasePrice($request)) {
            unset($data['purchase_price']);
        }

        $product = Product::create($data);

        // If stock_quantity > 0 and warehouse provided, create initial stock movement
        if ($product->stock_quantity > 0 && !empty($data['warehouse_id'])) {
            $this->createInitialStock($product, $data['warehouse_id']);
        }

        return $product->fresh();
    }

    /**
     * Sanitize a string to UTF-8.
     */
    private function sanitizeString($value)
    {
        if (is_string($value)) {
            $encoding = mb_detect_encoding($value, mb_detect_order(), true);
            if ($encoding !== 'UTF-8') {
                $value = mb_convert_encoding($value, 'UTF-8', $encoding ?: 'auto');
            }
            $value = mb_convert_encoding($value, 'UTF-8', 'UTF-8');
        }
        return $value;
    }

    /**
     * Recursively sanitize an array.
     */
    private function sanitizeArray(array $data): array
    {
        array_walk_recursive($data, function (&$value) {
            $value = $this->sanitizeString($value);
        });
        return $data;
    }

    /**
     * Import products from CSV.
     */
    public function import(Request $request)
    {
        $request->validate([
            'file'             => 'required|file|mimes:csv,txt|max:10240',
            'duplicate_action' => 'required|in:skip,update,stop',
            'dry_run'          => 'boolean',
        ]);

        $file            = $request->file('file');
        $duplicateAction = $request->input('duplicate_action');
        $dryRun          = $request->boolean('dry_run', false);

        $rows = $this->parseCsv($file);
        if (empty($rows)) {
            return response()->json([
                'success' => false,
                'message' => 'The CSV file is empty or has invalid headers.',
            ], 422);
        }

        $rows = $this->sanitizeArray($rows);

        $expectedHeaders = [
            'company_id', 'branch_id', 'name', 'sku', 'barcode', 'brand', 'unit',
            'purchase_price', 'sale_price', 'tax_rate', 'stock_quantity',
            'reorder_level', 'description', 'active',
        ];
        $headers = array_keys($rows[0]);
        if (array_diff($expectedHeaders, $headers)) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid CSV headers. Please use the template.',
            ], 422);
        }

        $previewRows = [];
        $errors      = [];
        $validCount  = 0;
        $allSku      = [];

        $companyIds = array_unique(array_column($rows, 'company_id'));
        $companies  = Company::whereIn('id', $companyIds)->pluck('id')->toArray();
        $branches   = Branch::whereIn('company_id', $companyIds)
            ->get()
            ->groupBy('company_id')
            ->map->pluck('id')
            ->toArray();

        foreach ($rows as $index => $row) {
            $rowNumber = $index + 1;
            $rowErrors = [];

            if (empty($row['company_id']) || !in_array($row['company_id'], $companies)) {
                $rowErrors['company_id'] = 'Invalid or missing company ID.';
            }
            if (empty($row['name'])) $rowErrors['name'] = 'Name is required.';
            if (empty($row['sku']))  $rowErrors['sku']  = 'SKU is required.';
            if (!isset($row['sale_price']) || $row['sale_price'] === '' || !is_numeric($row['sale_price']) || $row['sale_price'] < 0) {
                $rowErrors['sale_price'] = 'Sale price is required and must be non-negative.';
            }
            if (!isset($row['stock_quantity']) || $row['stock_quantity'] === '' || !is_numeric($row['stock_quantity']) || $row['stock_quantity'] < 0) {
                $rowErrors['stock_quantity'] = 'Stock quantity is required and must be non-negative.';
            }

            if (!empty($row['branch_id'])) {
                $branchId = $row['branch_id'];
                if (!isset($branches[$row['company_id']]) || !in_array($branchId, $branches[$row['company_id']])) {
                    $rowErrors['branch_id'] = 'Branch does not belong to the given company.';
                }
            }

            if (!empty($row['sku'])) {
                if (in_array($row['sku'], $allSku)) {
                    $rowErrors['sku'] = 'Duplicate SKU within the file.';
                } else {
                    $allSku[] = $row['sku'];
                    $existing = Product::where('sku', $row['sku'])->first();
                    if ($existing) {
                        if ($duplicateAction === 'stop') {
                            $rowErrors['sku'] = 'SKU already exists in database (stop action).';
                        } elseif ($duplicateAction === 'skip') {
                            $row['_duplicate'] = true;
                        } elseif ($duplicateAction === 'update') {
                            $row['_existing_id'] = $existing->id;
                        }
                    }
                }
            }

            if (!empty($row['barcode'])) {
                $existingBarcode = Product::where('barcode', $row['barcode'])->first();
                if ($existingBarcode) {
                    if (!isset($row['_existing_id']) || $existingBarcode->id !== $row['_existing_id']) {
                        $rowErrors['barcode'] = 'Barcode already exists in database.';
                    }
                }
            }

            $numericFields = ['purchase_price', 'sale_price', 'tax_rate', 'stock_quantity', 'reorder_level'];
            foreach ($numericFields as $field) {
                if (isset($row[$field]) && $row[$field] !== '' && !is_numeric($row[$field])) {
                    $rowErrors[$field] = "{$field} must be a number.";
                }
                if (isset($row[$field]) && is_numeric($row[$field]) && $row[$field] < 0) {
                    $rowErrors[$field] = "{$field} cannot be negative.";
                }
            }

            if (isset($row['active']) && $row['active'] !== '') {
                if (!in_array(strtolower($row['active']), ['1', '0', 'true', 'false', 'yes', 'no', 'active', 'inactive'])) {
                    $rowErrors['active'] = 'Active must be 1/0, true/false, yes/no, or active/inactive.';
                }
            }

            $valid = empty($rowErrors);
            if ($valid) $validCount++;

            $rowData = $row;
            foreach ($numericFields as $field) {
                if (isset($rowData[$field]) && $rowData[$field] !== '') {
                    $rowData[$field] = (float) $rowData[$field];
                } else {
                    $rowData[$field] = 0;
                }
            }

            if (isset($rowData['barcode']) && trim((string) $rowData['barcode']) === '') {
                $rowData['barcode'] = null;
            }

            if (isset($rowData['active']) && $rowData['active'] !== '') {
                $val = strtolower($rowData['active']);
                $rowData['active'] = in_array($val, ['1', 'true', 'yes', 'active']);
            } else {
                $rowData['active'] = true;
            }

            $rowData = $this->sanitizeArray($rowData);

            $previewRows[] = [
                'row'    => $rowNumber,
                'data'   => $rowData,
                'valid'  => $valid,
                'errors' => $rowErrors,
                'sku'    => $rowData['sku'] ?? '',
                'name'   => $rowData['name'] ?? '',
            ];

            if (!$valid) {
                $errors[] = [
                    'row'     => $rowNumber,
                    'field'   => implode(', ', array_keys($rowErrors)),
                    'message' => implode('; ', $rowErrors),
                ];
            }
        }

        if ($dryRun) {
            return response()->json([
                'preview' => $previewRows,
                'errors'  => $errors,
                'total'   => count($rows),
                'valid'   => $validCount,
                'invalid' => count($rows) - $validCount,
            ]);
        }

        $created = 0;
        $updated = 0;
        $skipped = 0;
        $failed  = 0;

        DB::beginTransaction();
        try {
            foreach ($previewRows as $previewRow) {
                if (!$previewRow['valid']) {
                    $failed++;
                    continue;
                }
                $data = $previewRow['data'];
                unset($data['_duplicate'], $data['_existing_id']);

                if (isset($data['barcode']) && trim((string) $data['barcode']) === '') {
                    $data['barcode'] = null;
                }

                if ($duplicateAction === 'skip' && isset($previewRow['data']['_duplicate'])) {
                    $skipped++;
                    continue;
                }

                if ($duplicateAction === 'update' && isset($previewRow['data']['_existing_id'])) {
                    $product = Product::find($previewRow['data']['_existing_id']);
                    if ($product) {
                        $product->fill($data)->save();
                        $updated++;
                        continue;
                    }
                }

                Product::create($data);
                $created++;
            }
            DB::commit();

            return response()->json([
                'success' => true,
                'message' => 'Import completed successfully.',
                'summary' => [
                    'total'   => count($rows),
                    'created' => $created,
                    'updated' => $updated,
                    'skipped' => $skipped,
                    'failed'  => $failed,
                ],
                'errors' => $errors,
            ]);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json([
                'success' => false,
                'message' => 'Import failed: ' . $e->getMessage(),
                'summary' => [
                    'total'   => count($rows),
                    'created' => 0,
                    'updated' => 0,
                    'skipped' => 0,
                    'failed'  => count($rows),
                ],
                'errors' => $errors,
            ], 500);
        }
    }

    /**
     * Parse CSV file and return non-empty rows.
     */
    private function parseCsv($file)
    {
        $rows   = [];
        $handle = fopen($file->getRealPath(), 'r');
        if (!$handle) return [];

        $headers = fgetcsv($handle);
        if (!$headers) {
            fclose($handle);
            return [];
        }

        $headers = array_map('trim', $headers);

        while (($row = fgetcsv($handle)) !== false) {
            if (count($row) < count($headers)) {
                $row = array_pad($row, count($headers), '');
            } elseif (count($row) > count($headers)) {
                $row = array_slice($row, 0, count($headers));
            }

            $assoc = array_combine($headers, $row);

            $allEmpty = true;
            foreach ($assoc as $value) {
                if ($value !== null && trim((string) $value) !== '') {
                    $allEmpty = false;
                    break;
                }
            }
            if ($allEmpty) continue;

            $rows[] = $assoc;
        }
        fclose($handle);
        return $rows;
    }

    /**
     * Export products as CSV.
     */
    public function export(Request $request)
    {
        $query = Product::query();

        if ($request->filled('company_id')) {
            $query->where('company_id', $request->company_id);
        }
        if ($request->filled('branch_id')) {
            $query->where('branch_id', $request->branch_id);
        }
        if ($request->filled('brand')) {
            $query->where('brand', $request->brand);
        }
        if ($request->filled('status')) {
            $status = $request->status;
            if ($status === 'active')        $query->where('active', true);
            elseif ($status === 'inactive')  $query->where('active', false);
            elseif ($status === 'in_stock')  $query->whereColumn('stock_quantity', '>', 'reorder_level');
            elseif ($status === 'low')       $query->where('stock_quantity', '>', 0)->whereColumn('stock_quantity', '<=', 'reorder_level');
            elseif ($status === 'out')       $query->where('stock_quantity', '<=', 0);
        }
        if ($request->filled('search')) {
            $search = $request->search;
            $query->where(function ($q) use ($search) {
                $q->where('name', 'LIKE', "%{$search}%")
                  ->orWhere('sku', 'LIKE', "%{$search}%")
                  ->orWhere('barcode', 'LIKE', "%{$search}%")
                  ->orWhere('brand', 'LIKE', "%{$search}%")
                  ->orWhere('description', 'LIKE', "%{$search}%");
            });
        }
        if ($request->filled('selected_ids')) {
            $ids = explode(',', $request->selected_ids);
            $query->whereIn('id', $ids);
        }

        $products = $query->with(['company', 'branch'])->get();

        if ($products->isEmpty()) {
            return response()->json(['message' => 'No products to export.'], 404);
        }

        $headers = [
            'ID', 'Company', 'Branch', 'Company ID', 'Branch ID', 'Name', 'SKU', 'Barcode',
            'Brand', 'Unit', 'Purchase Price', 'Sale Price', 'Tax Rate', 'Stock Quantity',
            'Reorder Level', 'Description', 'Status', 'Created At', 'Updated At',
        ];

        $canViewPrice = $this->canViewPurchasePrice($request);

        $rows = $products->map(function ($product) use ($canViewPrice) {
            return [
                $product->id,
                $product->company->name ?? '',
                $product->branch->name ?? '',
                $product->company_id,
                $product->branch_id,
                $product->name,
                $product->sku,
                $product->barcode,
                $product->brand,
                $product->unit,
                $canViewPrice ? number_format($product->purchase_price, 2) : '***',
                number_format($product->sale_price, 2),
                number_format($product->tax_rate, 2),
                $product->stock_quantity,
                $product->reorder_level,
                $product->description,
                $product->active ? 'Active' : 'Inactive',
                $product->created_at,
                $product->updated_at,
            ];
        })->toArray();

        $output = fopen('php://temp', 'r+');
        fputcsv($output, $headers);
        foreach ($rows as $row) {
            fputcsv($output, $row);
        }
        rewind($output);
        $csv = stream_get_contents($output);
        fclose($output);

        return response($csv, 200, [
            'Content-Type'        => 'text/csv',
            'Content-Disposition' => "attachment; filename=\"inventory-export-" . date('Y-m-d') . ".csv\"",
        ]);
    }

    /**
     * Download CSV template for import.
     */
    public function template()
    {
        $headers = [
            'company_id', 'branch_id', 'name', 'sku', 'barcode', 'brand', 'unit',
            'purchase_price', 'sale_price', 'tax_rate', 'stock_quantity',
            'reorder_level', 'description', 'active',
        ];

        $output = fopen('php://temp', 'r+');
        fputcsv($output, $headers);
        rewind($output);
        $csv = stream_get_contents($output);
        fclose($output);

        return response($csv, 200, [
            'Content-Type'        => 'text/csv',
            'Content-Disposition' => "attachment; filename=\"inventory_template.csv\"",
        ]);
    }

    /**
     * Display the specified product.
     */
    public function show(Product $product)
    {
        TenantContext::authorize($product);
        $product->load(['company', 'branch']);
        if (!$this->canViewPurchasePrice(request())) {
            $product->makeHidden('purchase_price');
            $product->purchase_price = null;
        }
        return $product;
    }

    /**
     * Update the specified product.
     * Also tracks stock_quantity changes and creates adjustment movements.
     */
    public function update(Request $request, Product $product)
    {
        TenantContext::authorize($product);
        $data = $request->validate([
            'company_id'     => 'required|exists:companies,id',
            'branch_id'      => 'nullable|exists:branches,id',
            'name'           => 'required|string|max:255',
            'sku'            => 'required|string|max:100|unique:products,sku,' . $product->id,
            'barcode'        => 'nullable|string|max:100|unique:products,barcode,' . $product->id,
            'qr_code'        => 'nullable|string|max:255',
            'brand'          => 'nullable|string|max:255',
            'unit'           => 'nullable|string|max:50',
            'purchase_price' => 'nullable|numeric|min:0',
            'sale_price'     => 'nullable|numeric|min:0',
            'tax_rate'       => 'nullable|numeric|min:0',
            'stock_quantity' => 'nullable|numeric',          // ← allow negative
            'reorder_level'  => 'nullable|numeric|min:0',
            'description'    => 'nullable|string',
            'active'         => 'boolean',
        ]);

        // Handle stock_quantity separately — it must be driven by warehouse stock
        $requestedStock = $data['stock_quantity'] ?? null;
        unset($data['stock_quantity']);

        if (!$this->canEditPurchasePrice($request)) {
            unset($data['purchase_price']);
        }

        $data = $this->prepareProductData($data);
        $product->update($data);

        if ($requestedStock !== null) {
            $currentTotal = (float) ProductWarehouseStock::where('product_id', $product->id)->sum('quantity');
            $difference = (float) $requestedStock - $currentTotal;

            if ($difference > 0) {
                $this->adjustStock($product, $difference, 'IN', 'adjustment', 'Manual stock increase');
            } elseif ($difference < 0) {
                $this->adjustStock($product, abs($difference), 'OUT', 'adjustment', 'Manual stock decrease');
            }

            // adjustStock() already syncs, but call again to be safe
            $this->syncProductStock($product);
        }

        return $product->fresh();
    }

    /**
     * Remove the specified product from storage.
     */
    public function destroy(Product $product)
    {
        TenantContext::authorize($product);
        $product->delete();
        return response()->noContent();
    }

    // ======================= INVENTORY ENDPOINTS =======================

    public function inventorySummary(Product $product)
    {
        TenantContext::authorize($product);
        $totalStock     = $product->warehouseStocks()->sum('quantity');
        $reservedStock  = $product->warehouseStocks()->sum('reserved_quantity');
        $availableStock = $product->warehouseStocks()->sum('available_quantity');

        $canViewPrice = $this->canViewPurchasePrice(request());
        $lastPurchase = null;
        $averagePurchase = null;
        if ($canViewPrice) {
            $lastPurchase = $product->purchasePriceHistory()
                ->latest('purchase_date')
                ->first();
            $averagePurchase = $product->purchasePriceHistory()
                ->avg('unit_price');
        }

        $lastSale = $product->stockMovements()
            ->where('reference_type', 'sale')
            ->latest('transaction_date')
            ->first();

        return response()->json([
            'success' => true,
            'data'    => [
                'total_stock'            => $totalStock,
                'reserved_stock'         => $reservedStock,
                'available_stock'        => $availableStock,
                'last_purchase_price'    => $lastPurchase ? $lastPurchase->unit_price : null,
                'average_purchase_price' => $averagePurchase,
                'last_sale_price'        => $lastSale ? $lastSale->unit_price : null,
            ],
        ]);
    }

    public function warehouseStock(Product $product)
    {
        $canViewPrice = $this->canViewPurchasePrice(request());
        $stocks = $product->warehouseStocks()
            ->with('warehouse:id,name')
            ->get()
            ->map(function ($stock) use ($canViewPrice) {
                return [
                    'warehouse_id'        => $stock->warehouse_id,
                    'warehouse_name'      => $stock->warehouse->name ?? 'Unknown',
                    'quantity'            => $stock->quantity,
                    'reserved_quantity'   => $stock->reserved_quantity,
                    'available_quantity'  => $stock->available_quantity,
                    'average_cost'        => $canViewPrice ? $stock->average_cost : null,
                    'last_purchase_price' => $canViewPrice ? $stock->last_purchase_price : null,
                ];
            });

        return response()->json([
            'success' => true,
            'data'    => $stocks,
        ]);
    }

    public function stockMovements(Request $request, Product $product)
    {
        $query = $product->stockMovements()
            ->with(['warehouse:id,name', 'creator:id,name']);

        if ($request->filled('warehouse_id'))    $query->where('warehouse_id', $request->warehouse_id);
        if ($request->filled('transaction_type'))$query->where('transaction_type', $request->transaction_type);
        if ($request->filled('reference_type'))  $query->where('reference_type', $request->reference_type);
        if ($request->filled('reference_id'))    $query->where('reference_id', $request->reference_id);
        if ($request->filled('user_id'))         $query->where('created_by', $request->user_id);
        if ($request->filled('date_from'))       $query->whereDate('transaction_date', '>=', $request->date_from);
        if ($request->filled('date_to'))         $query->whereDate('transaction_date', '<=', $request->date_to);

        $perPage = $request->input('per_page', 20);

        $movements = $query->orderBy('transaction_date', 'desc')->paginate($perPage);

        return response()->json([
            'success' => true,
            'data'    => $movements,
        ]);
    }

    public function purchasePriceHistory(Request $request, Product $product)
    {
        if (!$this->canViewPurchasePrice($request)) {
            return response()->json([
                'success' => false,
                'message' => "You don't have permission to view purchase prices.",
            ], 403);
        }
        $perPage = $request->input('per_page', 20);

        $history = $product->purchasePriceHistory()
            ->with(['supplier:id,name'])
            ->orderBy('purchase_date', 'desc')
            ->paginate($perPage);

        return response()->json([
            'success' => true,
            'data'    => $history,
        ]);
    }

    public function transactions(Request $request, Product $product)
    {
        $canViewPurchase = $this->canViewPurchasePrice($request);
        $type = $request->query('type', 'all');

        $sales = collect();
        if ($type === 'all' || $type === 'sale') {
            $sales = $product->invoiceItems()
                ->whereHas('invoice')
                ->with(['invoice.customer:id,name', 'invoice'])
                ->get()
                ->map(function ($item) {
                    $invoice = $item->invoice;
                    $qty = (float) $item->quantity;
                    $unitPrice = (float) $item->unit_price;
                    $taxRate = (float) ($item->tax_rate ?? (($item->cgst_percent ?? 0) + ($item->sgst_percent ?? 0) + ($item->igst_percent ?? 0)));
                    $priceWithTax = $qty > 0 && (float) $item->total > 0
                        ? round((float) $item->total / $qty, 2)
                        : round($unitPrice * (1 + $taxRate / 100), 2);
                    $net = (float) ($item->subtotal ?? ($unitPrice * $qty));
                    $total = (float) ($item->total ?? $net);

                    $partyName = $invoice->customer->name ?? ($invoice->customer_name ?? 'Unknown');
                    $billNumber = $invoice->invoice_no ?? 'N/A';
                    $date = $invoice->invoice_date
                        ? (is_string($invoice->invoice_date) ? substr($invoice->invoice_date, 0, 10) : $invoice->invoice_date->format('Y-m-d'))
                        : ($invoice->created_at ? $invoice->created_at->format('Y-m-d') : null);

                    return [
                        'type'           => 'sale',
                        'bill_number'    => $billNumber,
                        'party_name'     => $partyName,
                        'date'           => $date,
                        'unit_price'     => $unitPrice,
                        'price_with_tax' => $priceWithTax,
                        'quantity'       => $qty,
                        'item_discount'  => (float) ($item->discount_percent ?? 0),
                        'item_net'       => $net,
                        'item_total'     => $total,
                    ];
                });
        }

        $purchases = collect();
        if ($type === 'all' || $type === 'purchase') {
            $purchases = $product->purchaseInvoiceItems()
                ->whereHas('purchaseInvoice')
                ->with(['purchaseInvoice.supplier:id,name', 'purchaseInvoice'])
                ->get()
                ->map(function ($item) use ($canViewPurchase) {
                    $purchase = $item->purchaseInvoice;
                    $qty = (float) $item->quantity;
                    $unitPrice = (float) $item->purchase_price;
                    $priceWithTax = $qty > 0 && (float) $item->total > 0
                        ? round((float) $item->total / $qty, 2)
                        : $unitPrice;
                    $net = round($qty * $unitPrice - (float) ($item->discount_amount ?? 0), 2);
                    $total = (float) $item->total;

                    $partyName = $purchase->supplier->name ?? 'Unknown';
                    $billNumber = $purchase->bill_number ?: ($purchase->purchase_number ?: 'N/A');
                    $date = $purchase->purchase_date
                        ? (is_string($purchase->purchase_date) ? substr($purchase->purchase_date, 0, 10) : $purchase->purchase_date->format('Y-m-d'))
                        : ($purchase->created_at ? $purchase->created_at->format('Y-m-d') : null);

                    return [
                        'type'           => 'purchase',
                        'bill_number'    => $billNumber,
                        'party_name'     => $partyName,
                        'date'           => $date,
                        'unit_price'     => $canViewPurchase ? $unitPrice : null,
                        'price_with_tax' => $canViewPurchase ? $priceWithTax : null,
                        'quantity'       => $qty,
                        'item_discount'  => (float) ($item->discount_percent ?? 0),
                        'item_net'       => $canViewPurchase ? $net : null,
                        'item_total'     => $canViewPurchase ? $total : null,
                    ];
                });
        }

        $all = $sales->concat($purchases)->sortByDesc(function ($item) {
            return $item['date'] ?? '';
        });

        return response()->json([
            'success' => true,
            'data'    => $all->values(),
        ]);
    }

    public function partyTransactions(Request $request, Product $product)
    {
        $response = $this->transactions($request, $product);
        $data = $response->getData(true);
        $transactions = $data['data'] ?? [];
        $grouped = collect($transactions)->groupBy('party_name');

        return response()->json([
            'success' => true,
            'data'    => $grouped,
        ]);
    }

    public function priceList(Product $product)
    {
        $canViewPrice = $this->canViewPurchasePrice(request());
        return response()->json([
            'success' => true,
            'data'    => [
                'purchase_price'    => $canViewPrice ? $product->purchase_price : null,
                'sale_price'        => $product->sale_price,
                'mrp'               => $product->mrp ?? null,
                'wholesale_price'   => $product->wholesale_price ?? null,
                'dealer_price'      => $product->dealer_price ?? null,
                'distributor_price' => $product->distributor_price ?? null,
                'tax_rate'          => $product->tax_rate,
                'discount'          => $product->discount ?? 0,
            ],
        ]);
    }

    /**
     * Manual Stock IN.
     *
     * Accepts quantity >= 0 (allows creating a row with 0 to prepare for
     * future stock-out without requiring an initial positive quantity).
     */
    public function stockIn(Request $request, Product $product)
    {
        $data = $request->validate([
            'warehouse_id'     => 'required|exists:warehouses,id',
            'quantity'         => 'required|numeric|min:0.001',
            'unit_cost'        => 'nullable|numeric|min:0',
            'reference_type'   => 'required|in:purchase,return,adjustment,transfer,opening_stock,manual,other',
            'reference_id'     => 'nullable|string|max:100',
            'transaction_date' => 'required|date',
            'remark'           => 'nullable|string|max:255',
        ]);

        try {
            DB::beginTransaction();

            $stock = ProductWarehouseStock::firstOrCreate(
                [
                    'product_id'   => $product->id,
                    'warehouse_id' => $data['warehouse_id'],
                ],
                [
                    'company_id'         => $product->company_id,
                    'branch_id'          => $product->branch_id,
                    'quantity'           => 0,
                    'reserved_quantity'  => 0,
                    'available_quantity' => 0,
                    'average_cost'       => 0,
                ]
            );
            $stock->lockForUpdate();

            $before = $stock->quantity;
            $after  = $before + $data['quantity'];

            $stock->quantity           = $after;
            $stock->available_quantity = $after - $stock->reserved_quantity;

            if (!is_null($data['unit_cost']) && $data['quantity'] > 0) {
                $totalCost = ($stock->average_cost * $before) + ($data['unit_cost'] * $data['quantity']);
                $stock->average_cost        = $after > 0 ? round($totalCost / $after, 2) : 0;
                $stock->last_purchase_price = $data['unit_cost'];
            }

            $stock->save();

            StockMovement::create([
                'product_id'       => $product->id,
                'warehouse_id'     => $data['warehouse_id'],
                'company_id'       => $product->company_id,
                'branch_id'        => $product->branch_id,
                'transaction_type' => 'IN',
                'reference_type'   => $data['reference_type'],
                'reference_id'     => $data['reference_id'] ?? null,
                'quantity'         => $data['quantity'],
                'unit_price'       => $data['unit_cost'] ?? 0,
                'stock_before'     => $before,
                'stock_after'      => $after,
                'remark'           => $data['remark'] ?? null,
                'transaction_date' => $data['transaction_date'],
                'created_by'       => Auth::id(),
            ]);

            if ($data['reference_type'] === 'purchase' && $data['quantity'] > 0) {
                ProductPurchasePriceHistory::create([
                    'product_id'    => $product->id,
                    'bill_number'   => $data['reference_id'] ?? null,
                    'quantity'      => $data['quantity'],
                    'unit_price'    => $data['unit_cost'] ?? 0,
                    'purchase_date' => $data['transaction_date'],
                ]);
            }

            $this->syncProductStock($product);

            DB::commit();

            return response()->json([
                'success' => true,
                'message' => 'Stock IN successful',
                'data'    => [
                    'product_id'          => $product->id,
                    'warehouse_id'        => $data['warehouse_id'],
                    'stock_before'        => $before,
                    'quantity'            => $data['quantity'],
                    'stock_after'         => $after,
                    'product_total_stock' => (float) $product->stock_quantity,
                ],
            ]);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json([
                'success' => false,
                'message' => 'Stock IN failed: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Manual Stock OUT.
     *
     * ✅ AUTO-CREATES a missing warehouse stock row (quantity 0) instead of
     *    404'ing with "No stock record found for this warehouse".
     * ✅ ALLOWS stock to go NEGATIVE (no insufficient-stock rejection), so a
     *    sale of 13 with only 10 in stock leaves balance = -3.
     */
    public function stockOut(Request $request, Product $product)
    {
        $data = $request->validate([
            'warehouse_id'     => 'required|exists:warehouses,id',
            'quantity'         => 'required|integer|min:1',
            'unit_price'       => 'nullable|numeric|min:0',
            'reference_type'   => 'required|in:sale,return,adjustment,transfer,manual,other',
            'reference_id'     => 'nullable|string|max:100',
            'transaction_date' => 'required|date',
            'remark'           => 'nullable|string|max:255',
        ]);

        try {
            DB::beginTransaction();

            $stock = ProductWarehouseStock::where([
                'product_id'   => $product->id,
                'warehouse_id' => $data['warehouse_id'],
            ])->lockForUpdate()->first();

            // ✅ AUTO-CREATE the missing stock row (quantity 0) — no more 404
            if (!$stock) {
                $stock = ProductWarehouseStock::getOrCreateStock(
                    $product->id,
                    $data['warehouse_id'],
                    $product->company_id,
                    $product->branch_id
                );
                $stock->average_cost        = $product->purchase_price ?? 0;
                $stock->last_purchase_price = $product->purchase_price ?? 0;
                $stock->save();
                // Re-fetch with lock so we own the row for the update below
                $stock = ProductWarehouseStock::where('id', $stock->id)
                    ->lockForUpdate()
                    ->first();
            }

            // ✅ NEGATIVE STOCK ALLOWED — no insufficient-stock check.

            $before = $stock->quantity;
            $after  = $before - $data['quantity'];   // can be < 0

            $stock->quantity           = $after;
            $stock->available_quantity = $after - $stock->reserved_quantity;
            $stock->save();

            StockMovement::create([
                'product_id'       => $product->id,
                'warehouse_id'     => $data['warehouse_id'],
                'company_id'       => $product->company_id,
                'branch_id'        => $product->branch_id,
                'transaction_type' => 'OUT',
                'reference_type'   => $data['reference_type'],
                'reference_id'     => $data['reference_id'] ?? null,
                'quantity'         => $data['quantity'],
                'unit_price'       => $data['unit_price'] ?? 0,
                'stock_before'     => $before,
                'stock_after'      => $after,
                'remark'           => $data['remark'] ?? null,
                'transaction_date' => $data['transaction_date'],
                'created_by'       => Auth::id(),
            ]);

            $this->syncProductStock($product);

            DB::commit();

            return response()->json([
                'success' => true,
                'message' => 'Stock OUT successful',
                'data'    => [
                    'product_id'          => $product->id,
                    'warehouse_id'        => $data['warehouse_id'],
                    'stock_before'        => $before,
                    'quantity'            => $data['quantity'],
                    'stock_after'         => $after,
                    'product_total_stock' => (float) $product->stock_quantity,
                ],
            ]);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json([
                'success' => false,
                'message' => 'Stock OUT failed: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Warehouse Transfer.
     *
     * Source warehouse must have sufficient stock (transfer is a physical
     * move — negative balances don't make sense here).
     */
    public function transfer(Request $request, Product $product)
    {
        $data = $request->validate([
            'from_warehouse_id' => 'required|exists:warehouses,id|different:to_warehouse_id',
            'to_warehouse_id'   => 'required|exists:warehouses,id',
            'quantity'          => 'required|integer|min:1',
            'remark'            => 'nullable|string|max:255',
            'transaction_date'  => 'required|date',
        ]);

        try {
            DB::beginTransaction();

            $fromStock = ProductWarehouseStock::where([
                'product_id'   => $product->id,
                'warehouse_id' => $data['from_warehouse_id'],
            ])->lockForUpdate()->first();

            if (!$fromStock || $fromStock->available_quantity < $data['quantity']) {
                DB::rollBack();
                return response()->json([
                    'success' => false,
                    'message' => 'Insufficient stock in source warehouse.',
                ], 422);
            }

            $fromBefore = $fromStock->quantity;
            $fromAfter  = $fromBefore - $data['quantity'];
            $fromStock->quantity           = $fromAfter;
            $fromStock->available_quantity = $fromAfter - $fromStock->reserved_quantity;
            $fromStock->save();

            $toStock = ProductWarehouseStock::firstOrCreate(
                [
                    'product_id'   => $product->id,
                    'warehouse_id' => $data['to_warehouse_id'],
                ],
                [
                    'company_id'         => $product->company_id,
                    'branch_id'          => $product->branch_id,
                    'quantity'           => 0,
                    'reserved_quantity'  => 0,
                    'available_quantity' => 0,
                    'average_cost'       => $fromStock->average_cost,
                ]
            );
            $toStock->lockForUpdate();

            $toBefore = $toStock->quantity;
            $toAfter  = $toBefore + $data['quantity'];
            $toStock->quantity           = $toAfter;
            $toStock->available_quantity = $toAfter - $toStock->reserved_quantity;
            $toStock->average_cost       = $fromStock->average_cost;
            $toStock->save();

            $transferRef = 'TRF-' . uniqid();

            StockMovement::create([
                'product_id'       => $product->id,
                'warehouse_id'     => $data['from_warehouse_id'],
                'company_id'       => $product->company_id,
                'branch_id'        => $product->branch_id,
                'transaction_type' => 'OUT',
                'reference_type'   => 'transfer',
                'reference_id'     => $transferRef,
                'quantity'         => $data['quantity'],
                'unit_price'       => $fromStock->average_cost,
                'stock_before'     => $fromBefore,
                'stock_after'      => $fromAfter,
                'remark'           => $data['remark'] ?? 'Transfer OUT',
                'transaction_date' => $data['transaction_date'],
                'created_by'       => Auth::id(),
            ]);

            StockMovement::create([
                'product_id'       => $product->id,
                'warehouse_id'     => $data['to_warehouse_id'],
                'company_id'       => $product->company_id,
                'branch_id'        => $product->branch_id,
                'transaction_type' => 'IN',
                'reference_type'   => 'transfer',
                'reference_id'     => $transferRef,
                'quantity'         => $data['quantity'],
                'unit_price'       => $fromStock->average_cost,
                'stock_before'     => $toBefore,
                'stock_after'      => $toAfter,
                'remark'           => $data['remark'] ?? 'Transfer IN',
                'transaction_date' => $data['transaction_date'],
                'created_by'       => Auth::id(),
            ]);

            $this->syncProductStock($product);

            DB::commit();

            return response()->json([
                'success' => true,
                'message' => 'Warehouse transfer successful',
                'data'    => [
                    'transfer_ref'      => $transferRef,
                    'from_warehouse_id' => $data['from_warehouse_id'],
                    'to_warehouse_id'   => $data['to_warehouse_id'],
                    'quantity'          => $data['quantity'],
                ],
            ]);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json([
                'success' => false,
                'message' => 'Transfer failed: ' . $e->getMessage(),
            ], 500);
        }
    }

    // ======================= PRIVATE HELPER METHODS =======================

    /**
     * Recalculate products.stock_quantity = SUM(product_warehouse_stocks.quantity).
     * Call this after ANY change to product_warehouse_stocks.
     */
    private function syncProductStock(Product $product): void
    {
        $total = (float) ProductWarehouseStock::where('product_id', $product->id)->sum('quantity');

        if (abs((float) $product->stock_quantity - $total) > 0.0001) {
            $product->stock_quantity = $total;
            $product->saveQuietly(); // use save() if you want updated_at bumped
        }
    }

    /**
     * Create initial stock record when product is first created with stock.
     */
    private function createInitialStock(Product $product, int $warehouseId)
    {
        DB::transaction(function () use ($product, $warehouseId) {
            $whStock = ProductWarehouseStock::getOrCreateStock(
                $product->id,
                $warehouseId,
                $product->company_id,
                $product->branch_id
            );
            $whStock->quantity            = $product->stock_quantity;
            $whStock->reserved_quantity   = 0;
            $whStock->available_quantity  = $product->stock_quantity;
            $whStock->average_cost        = $product->purchase_price;
            $whStock->last_purchase_price = $product->purchase_price;
            $whStock->save();

            StockMovement::create([
                'product_id'       => $product->id,
                'warehouse_id'     => $warehouseId,
                'company_id'       => $product->company_id,
                'branch_id'        => $product->branch_id,
                'transaction_type' => 'IN',
                'reference_type'   => 'opening_stock',
                'reference_id'     => null,
                'quantity'         => $product->stock_quantity,
                'unit_price'       => $product->purchase_price,
                'stock_before'     => 0,
                'stock_after'      => $product->stock_quantity,
                'remark'           => 'Opening stock',
                'transaction_date' => now(),
                'created_by'       => Auth::id(),
            ]);

            $this->syncProductStock($product);
        });
    }

    /**
     * Adjust stock for a product (used on update when stock_quantity changes).
     *
     * ✅ NEGATIVE STOCK ALLOWED — the `$after < 0` guard was removed.
     */
    private function adjustStock(Product $product, float $qty, string $type, string $refType, string $remark)
    {
        $warehouse = $product->warehouseStocks()->first();
        if (!$warehouse) {
            $defaultWarehouse = Warehouse::first();
            if (!$defaultWarehouse) return;
            $warehouse = ProductWarehouseStock::getOrCreateStock(
                $product->id,
                $defaultWarehouse->id,
                $product->company_id,
                $product->branch_id
            );
            $warehouse->save();
        }

        DB::transaction(function () use ($product, $warehouse, $qty, $type, $refType, $remark) {
            $stock = ProductWarehouseStock::where('id', $warehouse->id)->lockForUpdate()->first();
            $before = $stock->quantity;
            $after  = $type === 'IN' ? $before + $qty : $before - $qty;

            // ✅ Negative guard removed — adjustments may push stock below zero.

            $stock->quantity           = $after;
            $stock->available_quantity = $after - $stock->reserved_quantity;
            $stock->save();

            StockMovement::create([
                'product_id'       => $product->id,
                'warehouse_id'     => $stock->warehouse_id,
                'company_id'       => $product->company_id,
                'branch_id'        => $product->branch_id,
                'transaction_type' => $type,
                'reference_type'   => $refType,
                'reference_id'     => null,
                'quantity'         => $qty,
                'unit_price'       => $product->purchase_price,
                'stock_before'     => $before,
                'stock_after'      => $after,
                'remark'           => $remark,
                'transaction_date' => now(),
                'created_by'       => Auth::id(),
            ]);

            $this->syncProductStock($product);
        });
    }

    /**
     * Prepare product data: set empty barcode to null, apply default numeric values.
     * NOTE: stock_quantity is intentionally NOT defaulted here — it must be
     * driven by warehouse stock, never by request payload.
     */
    private function prepareProductData(array $data): array
    {
        if (empty($data['barcode'])) {
            $data['barcode'] = Product::generateUniqueBarcode();
        }
        if (empty($data['qr_code'])) {
            $data['qr_code'] = Product::generateUniqueQrCode($data['sku'] ?? 'PRD', $data['company_id'] ?? null);
        }
        $data['purchase_price'] = $data['purchase_price'] ?? 0;
        $data['tax_rate']       = $data['tax_rate'] ?? 0;
        $data['reorder_level']  = $data['reorder_level'] ?? 0;
        return $data;
    }

    public function regenerateBarcode(Product $product)
    {
        $product->barcode = Product::generateUniqueBarcode();
        $product->save();

        return response()->json([
            'success' => true,
            'message' => 'Barcode regenerated successfully.',
            'data'    => $product->fresh(),
        ]);
    }

    public function regenerateQr(Product $product)
    {
        $product->qr_code = Product::generateUniqueQrCode($product->sku, $product->company_id);
        $product->save();

        return response()->json([
            'success' => true,
            'message' => 'QR code regenerated successfully.',
            'data'    => $product->fresh(),
        ]);
    }

    /**
     * Bulk edit products (prices, stock quantity, etc.)
     */
    public function bulkEdit(Request $request)
    {
        $data = $request->validate([
            'product_ids'            => 'required|array|min:1',
            'product_ids.*'          => 'required|integer|exists:products,id',
            'sale_price_action'      => 'nullable|string|in:keep,set,increase_percent,decrease_percent,increase_fixed,decrease_fixed',
            'sale_price_value'       => 'nullable|numeric|min:0',
            'purchase_price_action'  => 'nullable|string|in:keep,set,increase_percent,decrease_percent,increase_fixed,decrease_fixed',
            'purchase_price_value'   => 'nullable|numeric|min:0',
            'stock_quantity_action'  => 'nullable|string|in:keep,set,add,subtract',
            'stock_quantity_value'   => 'nullable|numeric',
            'warehouse_id'           => 'nullable|exists:warehouses,id',
            'remark'                 => 'nullable|string|max:255',
            'auto_generate_sku'      => 'nullable|boolean',
            'auto_generate_barcode'  => 'nullable|boolean',
            'auto_generate_qr'       => 'nullable|boolean',
        ]);

        $canEditPurchase = $this->canEditPurchasePrice($request);
        $products = Product::whereIn('id', $data['product_ids'])->get();
        $updatedCount = 0;
        $remark = $data['remark'] ?? 'Bulk inventory edit';

        DB::transaction(function () use ($products, $data, $canEditPurchase, $remark, &$updatedCount) {
            foreach ($products as $product) {
                $changed = false;

                // Sale Price Action
                $spAction = $data['sale_price_action'] ?? 'keep';
                if ($spAction !== 'keep' && isset($data['sale_price_value'])) {
                    $val = (float) $data['sale_price_value'];
                    $curr = (float) $product->sale_price;
                    $newSp = $curr;
                    if ($spAction === 'set') {
                        $newSp = $val;
                    } elseif ($spAction === 'increase_percent') {
                        $newSp = $curr * (1 + ($val / 100));
                    } elseif ($spAction === 'decrease_percent') {
                        $newSp = max(0, $curr * (1 - ($val / 100)));
                    } elseif ($spAction === 'increase_fixed') {
                        $newSp = $curr + $val;
                    } elseif ($spAction === 'decrease_fixed') {
                        $newSp = max(0, $curr - $val);
                    }
                    $product->sale_price = round($newSp, 2);
                    $changed = true;
                }

                // Purchase Price Action
                $ppAction = $data['purchase_price_action'] ?? 'keep';
                if ($canEditPurchase && $ppAction !== 'keep' && isset($data['purchase_price_value'])) {
                    $val = (float) $data['purchase_price_value'];
                    $curr = (float) $product->purchase_price;
                    $newPp = $curr;
                    if ($ppAction === 'set') {
                        $newPp = $val;
                    } elseif ($ppAction === 'increase_percent') {
                        $newPp = $curr * (1 + ($val / 100));
                    } elseif ($ppAction === 'decrease_percent') {
                        $newPp = max(0, $curr * (1 - ($val / 100)));
                    } elseif ($ppAction === 'increase_fixed') {
                        $newPp = $curr + $val;
                    } elseif ($ppAction === 'decrease_fixed') {
                        $newPp = max(0, $curr - $val);
                    }
                    $product->purchase_price = round($newPp, 2);
                    $changed = true;
                }

                // Auto-generate unique Barcode if requested
                if (!empty($data['auto_generate_barcode'])) {
                    $product->barcode = Product::generateUniqueBarcode();
                    $changed = true;
                }

                // Auto-generate unique SKU if requested
                if (!empty($data['auto_generate_sku'])) {
                    $product->sku = Product::generateUniqueSku($product->name);
                    $changed = true;
                }

                // Auto-generate unique QR if requested or if SKU changed
                if (!empty($data['auto_generate_qr']) || (!empty($data['auto_generate_sku']) && empty($product->qr_code))) {
                    $product->qr_code = Product::generateUniqueQrCode($product->sku, $product->company_id);
                    $changed = true;
                }

                if ($changed) {
                    $product->save();
                }

                // Stock Quantity Action
                $sqAction = $data['stock_quantity_action'] ?? 'keep';
                if ($sqAction !== 'keep' && isset($data['stock_quantity_value'])) {
                    $val = (float) $data['stock_quantity_value'];
                    $currentTotal = (float) ProductWarehouseStock::where('product_id', $product->id)->sum('quantity');

                    if ($sqAction === 'set') {
                        $diff = $val - $currentTotal;
                        if ($diff > 0) {
                            $this->adjustStock($product, $diff, 'IN', 'adjustment', $remark);
                        } elseif ($diff < 0) {
                            $this->adjustStock($product, abs($diff), 'OUT', 'adjustment', $remark);
                        }
                    } elseif ($sqAction === 'add' && $val > 0) {
                        $this->adjustStock($product, $val, 'IN', 'adjustment', $remark);
                    } elseif ($sqAction === 'subtract' && $val > 0) {
                        $this->adjustStock($product, $val, 'OUT', 'adjustment', $remark);
                    }
                    $this->syncProductStock($product);
                    $changed = true;
                }

                if ($changed) {
                    $updatedCount++;
                }
            }
        });

        return response()->json([
            'success'       => true,
            'message'       => "Successfully updated {$updatedCount} products.",
            'updated_count' => $updatedCount,
        ]);
    }

    public function generateSku(Request $request)
    {
        $name = $request->query('name');
        $prefix = $request->query('prefix', 'PRD');
        $sku = Product::generateUniqueSku($name, $prefix);

        return response()->json([
            'success' => true,
            'sku'     => $sku,
        ]);
    }

    public function lookupBarcode(string $barcode)
    {
        $product = Product::with(['company', 'branch', 'warehouseStocks'])
            ->where('barcode', $barcode)
            ->orWhere('qr_code', $barcode)
            ->orWhere('sku', $barcode)
            ->first();

        if (!$product) {
            return response()->json([
                'success' => false,
                'message' => 'Product not found for the provided barcode/QR code.',
            ], 404);
        }

        return response()->json([
            'success' => true,
            'data'    => $product,
        ]);
    }
}
