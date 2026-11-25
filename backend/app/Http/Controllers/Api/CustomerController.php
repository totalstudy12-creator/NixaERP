<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\Company;
use App\Models\Branch;
use App\Services\TenantContext;
use App\Services\CustomerBalanceService;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Throwable;

class CustomerController extends Controller
{
    private static array $tableColumnsCache = [];
    private static array $existingTableCache = [];
    private static array $pickedAmountColumnCache = [];

    /* ======================================================================
     |  CUSTOMER CRUD
     ====================================================================== */

    public function index(Request $request)
    {
        try {
            $query = Customer::query();
            $this->applyNotDeletedEloquent($query);

            $query->with([
                'company' => fn ($q) => $this->applyNotDeletedEloquent($q),
                'branch'  => fn ($q) => $this->applyNotDeletedEloquent($q),
                'group'   => fn ($q) => $this->applyNotDeletedEloquent($q),
            ]);

            $search    = trim((string) $request->query('search', ''));
            $companyId = $request->query('company_id');
            $branchId  = $request->query('branch_id');
            $type      = trim((string) $request->query('type', ''));
            $status    = trim((string) $request->query('status', ''));
            $isActive  = $request->query('is_active');

            if ($search !== '') {
                $like = '%' . $search . '%';
                $query->where(function ($q) use ($like) {
                    $q->where('name', 'like', $like)
                      ->orWhere('email', 'like', $like)
                      ->orWhere('contact_no', 'like', $like)
                      ->orWhere('gst_number', 'like', $like)
                      ->orWhere('pan', 'like', $like);
                });
            }
            [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
                ($companyId !== null && $companyId !== '') ? (int) $companyId : null,
                ($branchId !== null && $branchId !== '') ? (int) $branchId : null
            );
            if ($scopedCompanyId !== null) $query->where('company_id', $scopedCompanyId);
            if ($scopedBranchId !== null) $query->where('branch_id', $scopedBranchId);
            if ($type !== '')                              $query->where('type', $type);
            if ($status !== '')                            $query->where('status', $status);
            if ($isActive !== null && $isActive !== '') {
                $query->where('is_active', filter_var($isActive, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE));
            }

            $perPage = max(1, min((int) $request->query('per_page', 1000), 2000));

            $paginator = $query
                ->orderBy('name')
                ->paginate($perPage)
                ->appends($request->query());

            $items = $paginator->items();
            $outstandingMap = $this->computeOutstandingMapForCustomers($items);

            $enriched = array_map(function ($customer) use ($outstandingMap) {
                $arr = $customer->toArray();
                $arr['computed_outstanding'] = $outstandingMap[(int) $customer->id] ?? 0.0;
                return $arr;
            }, $items);

            return response()->json([
                'data'         => $enriched,
                'current_page' => $paginator->currentPage(),
                'last_page'    => $paginator->lastPage(),
                'per_page'     => $paginator->perPage(),
                'total'        => $paginator->total(),
                'from'         => $paginator->firstItem(),
                'to'           => $paginator->lastItem(),
            ]);
        } catch (Throwable $e) {
            Log::error('Customer index failed', ['error' => $e->getMessage()]);
            return response()->json(['message' => 'Unable to load customers.'], 500);
        }
    }

    public function store(Request $request)
    {
        $validator = Validator::make($request->all(), $this->rules());
        if ($validator->fails()) {
            return response()->json(['errors' => $validator->errors()], 422);
        }

        $data = $validator->validated();

        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            isset($data['company_id']) ? (int) $data['company_id'] : null,
            isset($data['branch_id']) ? (int) $data['branch_id'] : null
        );
        if ($scopedCompanyId !== null) {
            $data['company_id'] = $scopedCompanyId;
        }
        if ($scopedBranchId !== null && empty($data['branch_id'])) {
            $data['branch_id'] = $scopedBranchId;
        }

        $companyBranchError = $this->validateCompanyBranchRelation(
            $data['company_id'] ?? null,
            $data['branch_id'] ?? null
        );
        if ($companyBranchError) {
            return response()->json(['errors' => ['branch_id' => [$companyBranchError]]], 422);
        }

        try {
            $customer = DB::transaction(fn () => Customer::create($data));
            return response()->json($customer->fresh(['company', 'branch', 'group']), 201);
        } catch (Throwable $e) {
            Log::error('Customer create failed', ['error' => $e->getMessage()]);
            return response()->json([
                'message' => 'Unable to create customer.',
                'error'   => config('app.debug') ? $e->getMessage() : null,
            ], 500);
        }
    }

    public function show($customer)
    {
        try {
            $customerModel = $this->findActiveCustomer((int) $customer);
            if (!$customerModel) {
                return response()->json(['message' => 'Customer not found.'], 404);
            }
            TenantContext::authorize($customerModel);

            $loaded = $customerModel->load(['company', 'branch', 'group']);
            $arr = $loaded->toArray();
            $map = $this->computeOutstandingMapForCustomers([$loaded]);
            $arr['computed_outstanding'] = $map[(int) $loaded->id] ?? 0.0;

            return response()->json($arr);
        } catch (Throwable $e) {
            if ($e instanceof \Symfony\Component\HttpKernel\Exception\HttpExceptionInterface) {
                throw $e;
            }
            Log::error('Customer show failed', ['customer_id' => $customer, 'error' => $e->getMessage()]);
            return response()->json(['message' => 'Unable to load customer.'], 500);
        }
    }

    public function update(Request $request, $customer)
    {
        $customerModel = $this->findActiveCustomer((int) $customer);
        if (!$customerModel) {
            return response()->json(['message' => 'Customer not found.'], 404);
        }
        TenantContext::authorize($customerModel);

        $validator = Validator::make($request->all(), $this->rules());
        if ($validator->fails()) {
            return response()->json(['errors' => $validator->errors()], 422);
        }

        $data = $validator->validated();

        $companyBranchError = $this->validateCompanyBranchRelation(
            $data['company_id'] ?? $customerModel->company_id,
            $data['branch_id'] ?? $customerModel->branch_id
        );
        if ($companyBranchError) {
            return response()->json(['errors' => ['branch_id' => [$companyBranchError]]], 422);
        }

        try {
            DB::transaction(fn () => $customerModel->update($data));
            $fresh = $customerModel->fresh(['company', 'branch', 'group']);
            $arr = $fresh->toArray();
            $map = $this->computeOutstandingMapForCustomers([$fresh]);
            $arr['computed_outstanding'] = $map[(int) $fresh->id] ?? 0.0;

            return response()->json($arr);
        } catch (Throwable $e) {
            if ($e instanceof \Symfony\Component\HttpKernel\Exception\HttpExceptionInterface) {
                throw $e;
            }
            Log::error('Customer update failed', ['customer_id' => $customerModel->id, 'error' => $e->getMessage()]);
            return response()->json([
                'message' => 'Unable to update customer.',
                'error'   => config('app.debug') ? $e->getMessage() : null,
            ], 500);
        }
    }

    public function destroy($customer)
    {
        $customerModel = $this->findActiveCustomer((int) $customer);
        if (!$customerModel) {
            return response()->json(['message' => 'Customer not found.'], 404);
        }
        TenantContext::authorize($customerModel);

        // Rule: Do not permanently delete customers with linked financial history
        $hasInvoices = DB::table('invoices')->where('customer_id', $customerModel->id)->whereNull('deleted_at')->exists();
        $hasPayments = DB::table('payments')->where('customer_id', $customerModel->id)->whereNull('deleted_at')->exists();
        $hasOrders   = DB::table('orders')->where('customer_id', $customerModel->id)->whereNull('deleted_at')->exists();

        if ($hasInvoices || $hasPayments || $hasOrders) {
            return response()->json([
                'success' => false,
                'message' => 'Cannot delete customer with linked financial transactions (invoices, payments, or orders). Please archive or deactivate the customer instead.',
            ], 422);
        }

        try {
            $customerModel->delete();
            return response()->noContent();
        } catch (Throwable $e) {
            if ($e instanceof \Symfony\Component\HttpKernel\Exception\HttpExceptionInterface) {
                throw $e;
            }
            Log::error('Customer delete failed', ['customer_id' => $customerModel->id, 'error' => $e->getMessage()]);
            return response()->json(['message' => 'Unable to delete customer.'], 500);
        }
    }

    /* ======================================================================
     |  OUTSTANDING COMPUTATION
     |
     |  For each customer:
     |      outstanding = opening_balance
     |                  + Σ invoices.total_amount       (excl. draft/cancelled)
     |                  − Σ payments.amount             (inward only)
     |                  − Σ credit_notes.total_amount   (excl. draft/cancelled)
     |                  − Σ sales_returns.total_amount
     |
     |  Payments are subtracted from TWO sources, without double-counting:
     |     (a) rows where payments.customer_id = customer.id
     |     (b) rows where payments.customer_id IS NULL and payments.invoice_id
     |         points at one of the customer's invoices
     | ====================================================================== */

    /**
     * @param  array<int, Customer>  $customers
     * @return array<int, float>
     */
    private function computeOutstandingMapForCustomers(array $customers): array
    {
        return CustomerBalanceService::computeOutstandingMap($customers);
    }

    /**
     * Grouped sum per customer applied to the outstanding map with a sign.
     * No-op if the table or required columns are missing.
     */
    private function applyGroupedSum(
        array &$map,
        array $ids,
        string $table,
        array $fkCandidates,
        array $amountCandidates,
        int $sign,
        ?callable $extraWhere = null
    ): void {
        if (empty($ids)) return;

        try {
            $columns = $this->tableColumns($table);
            $fk = $this->pickColumn($columns, $fkCandidates);
            if (!$fk) return;

            $amountCol = $this->pickAmountColumn($table, $amountCandidates);
            if (!$amountCol) return;

            $query = DB::table($table)
                ->whereIn($fk, $ids)
                ->select($fk, DB::raw("SUM(`{$amountCol}`) AS total_sum"))
                ->groupBy($fk);

            if (isset($columns['deleted_at'])) {
                $query->whereNull('deleted_at');
            }
            if ($extraWhere) {
                $extraWhere($query, $columns);
            }

            foreach ($query->get() as $row) {
                $cid = (int) $row->{$fk};
                if (isset($map[$cid])) {
                    $map[$cid] += $sign * (float) $row->total_sum;
                }
            }
        } catch (Throwable $e) {
            Log::debug('applyGroupedSum skipped', [
                'table' => $table,
                'error' => $e->getMessage(),
            ]);
        }
    }

    /** Pick the first existing column from a candidate list. */
    private function pickColumn(array $columns, array $candidates): ?string
    {
        foreach ($candidates as $col) {
            if (isset($columns[$col])) return $col;
        }
        return null;
    }

    /** Pick an amount column, preferring one that actually holds non-zero data. */
    private function pickAmountColumn(string $table, array $candidates): ?string
    {
        $cacheKey = $table . ':' . implode(',', $candidates);
        if (array_key_exists($cacheKey, self::$pickedAmountColumnCache)) {
            return self::$pickedAmountColumnCache[$cacheKey];
        }

        $columns = $this->tableColumns($table);
        $existing = [];
        foreach ($candidates as $col) {
            if (isset($columns[$col])) $existing[] = $col;
        }
        if (empty($existing)) {
            return self::$pickedAmountColumnCache[$cacheKey] = null;
        }

        foreach ($existing as $col) {
            try {
                if (DB::table($table)->where($col, '>', 0)->limit(1)->exists()) {
                    return self::$pickedAmountColumnCache[$cacheKey] = $col;
                }
            } catch (Throwable $e) {
                // Column type doesn't support ">", skip.
            }
        }
        return self::$pickedAmountColumnCache[$cacheKey] = $existing[0];
    }

    /* ======================================================================
     |  CSV IMPORT
     ====================================================================== */

    /**
     * @param Request $request
     * @return JsonResponse
     */
    public function import(Request $request): JsonResponse
    {
        $request->validate([
            'file'             => 'required|file|mimes:csv,txt|max:10240',
            'duplicate_action' => 'required|in:skip,update,stop',
            'dry_run'          => 'boolean',
        ]);

        $file = $request->file('file');
        $duplicateAction = $request->input('duplicate_action');
        $dryRun = $request->boolean('dry_run', false);

        $rows = $this->parseCsv($file);
        if (empty($rows)) {
            return response()->json(['success' => false, 'message' => 'The CSV file is empty or has invalid headers.'], 422);
        }

        $expectedHeaders = $this->customerCsvHeaders();
        $headers = array_keys($rows[0]);
        $missingHeaders = array_values(array_diff($expectedHeaders, $headers));
        if (!empty($missingHeaders)) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid CSV headers. Please use the template.',
                'missing_headers' => $missingHeaders,
            ], 422);
        }

        $previewRows = [];
        $errors = [];
        $validCount = 0;

        $companyIds = array_values(array_unique(array_filter(
            array_map(fn ($id) => (int) $id, array_column($rows, 'company_id')),
            fn ($id) => $id > 0
        )));

        $companies = Company::query()
            ->whereIn('id', $companyIds)
            ->when(Schema::hasColumn('companies', 'deleted_at'), fn ($q) => $q->whereNull('deleted_at'))
            ->pluck('id')
            ->map(fn ($id) => (int) $id)
            ->all();

        $branches = Branch::query()
            ->whereIn('company_id', $companyIds)
            ->when(Schema::hasColumn('branches', 'deleted_at'), fn ($q) => $q->whereNull('deleted_at'))
            ->get(['id', 'company_id'])
            ->groupBy('company_id')
            ->map(fn ($items) => $items->pluck('id')->map(fn ($id) => (int) $id)->all())
            ->toArray();

        foreach ($rows as $index => $originalRow) {
            $row = $this->cleanCsvRow($originalRow);
            $rowNumber = $index + 2;
            $rowErrors = [];

            $companyId = (int) ($row['company_id'] ?? 0);
            $branchId  = !empty($row['branch_id']) ? (int) $row['branch_id'] : null;

            if ($companyId <= 0 || !in_array($companyId, $companies, true)) $rowErrors['company_id'] = 'Invalid or missing company ID.';
            if (empty($row['name']))            $rowErrors['name'] = 'Name is required.';
            if (empty($row['billing_city']))    $rowErrors['billing_city'] = 'Billing city is required.';

            if (!empty($row['email']) && !filter_var($row['email'], FILTER_VALIDATE_EMAIL)) {
                $rowErrors['email'] = 'Invalid email format.';
            }

            if ($branchId !== null) {
                if (!isset($branches[$companyId]) || !in_array($branchId, $branches[$companyId], true)) {
                    $rowErrors['branch_id'] = 'Branch does not belong to the given company.';
                }
            }

            foreach (['eway_bill_distance', 'opening_balance', 'credit_limit', 'due_days'] as $field) {
                $value = $row[$field] ?? null;
                if ($value !== null && $value !== '' && !is_numeric($value)) {
                    $rowErrors[$field] = "{$field} must be a number.";
                    continue;
                }
                if ($value !== null && $value !== '' && is_numeric($value) && (float) $value < 0
                    && in_array($field, ['eway_bill_distance', 'credit_limit', 'due_days'], true)) {
                    $rowErrors[$field] = "{$field} cannot be negative.";
                }
            }

            $duplicate = $this->findImportDuplicate($row);
            $rowAction = 'create';
            $existingId = null;

            if ($duplicate) {
                if ($duplicateAction === 'stop') {
                    $rowErrors['duplicate'] = 'Duplicate customer found (stop action).';
                } elseif ($duplicateAction === 'skip') {
                    $rowAction = 'skip'; $existingId = (int) $duplicate->id;
                } elseif ($duplicateAction === 'update') {
                    $rowAction = 'update'; $existingId = (int) $duplicate->id;
                }
            }

            $valid = empty($rowErrors);
            if ($valid) $validCount++;

            $rowData = $this->normalizeCustomerImportData($row);
            $previewRows[] = [
                'row'         => $rowNumber,
                'data'        => $rowData,
                'action'      => $rowAction,
                'existing_id' => $existingId,
                'valid'       => $valid,
                'errors'      => $rowErrors,
                'name'        => $rowData['name'] ?? '',
                'email'       => $rowData['email'] ?? '',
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
            $summary = [
                'created' => collect($previewRows)->where('valid', true)->where('action', 'create')->count(),
                'updated' => collect($previewRows)->where('valid', true)->where('action', 'update')->count(),
                'skipped' => collect($previewRows)->where('valid', true)->where('action', 'skip')->count(),
                'failed'  => count($rows) - $validCount,
            ];

            return response()->json([
                'preview' => $previewRows,
                'errors'  => $errors,
                'total'   => count($rows),
                'valid'   => $validCount,
                'invalid' => count($rows) - $validCount,
                'summary' => $summary,
            ]);
        }

        $created = 0; $updated = 0; $skipped = 0; $failed = 0;
        DB::beginTransaction();

        try {
            foreach ($previewRows as $previewRow) {
                if (!$previewRow['valid']) { $failed++; continue; }

                $data = $previewRow['data'];
                $action = $previewRow['action'];
                $existingId = $previewRow['existing_id'];

                if ($action === 'skip') { $skipped++; continue; }

                if ($action === 'update' && $existingId) {
                    $existingCustomer = $this->findActiveCustomer((int) $existingId);
                    if (!$existingCustomer) { Customer::create($data); $created++; }
                    else { $existingCustomer->update($data); $updated++; }
                    continue;
                }

                Customer::create($data);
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
        } catch (Throwable $e) {
            DB::rollBack();
            Log::error('Customer import failed', ['error' => $e->getMessage()]);

            return response()->json([
                'success' => false,
                'message' => 'Import failed.',
                'error'   => config('app.debug') ? $e->getMessage() : null,
                'summary' => [
                    'total' => count($rows), 'created' => 0, 'updated' => 0,
                    'skipped' => 0, 'failed' => count($rows),
                ],
                'errors' => $errors,
            ], 500);
        }
    }

    public function template()
    {
        $headers = $this->customerCsvHeaders();
        $output = fopen('php://temp', 'r+');
        if (!$output) {
            return response()->json(['message' => 'Unable to create CSV template.'], 500);
        }
        fputcsv($output, $headers);
        rewind($output);
        $csv = stream_get_contents($output);
        fclose($output);

        return response($csv, 200, [
            'Content-Type'        => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="customers_template.csv"',
            'Cache-Control'       => 'no-store, no-cache, must-revalidate',
        ]);
    }

    /* ======================================================================
     |  CUSTOMER 360 WORKSPACE
     ====================================================================== */

    /**
     * @param Request $request
     * @param int|string $customer
     * @return JsonResponse
     */
    public function customer360(Request $request, $customer): JsonResponse
    {
        $c = $this->findActiveCustomer((int) $customer);
        if (!$c) {
            return response()->json(['message' => 'Customer not found.'], 404);
        }

        // Enforce company / branch tenant isolation
        TenantContext::authorize($c);

        $customerId = (int) $c->id;

        // Resolve Financial Year (FY) parameter (e.g. "FY 2026-27", "all", null)
        $fyParam = $request->input('financial_year') ?: $request->input('fy');
        $fyRange = \App\Services\FinancialYearService::getFinancialYearRange($fyParam);
        $availableFys = \App\Services\FinancialYearService::getAvailableFinancialYears();

        // 1. Invoices
        $invoicesQuery = DB::table('invoices')
            ->where('customer_id', $customerId)
            ->whereNull('deleted_at');
        if (!$fyRange['is_all']) {
            $invoicesQuery->where(function ($q) use ($fyRange) {
                $q->whereBetween('invoice_date', [$fyRange['start_date'], $fyRange['end_date']])
                  ->orWhere(function ($q2) use ($fyRange) {
                      $q2->whereNull('invoice_date')
                         ->whereBetween('created_at', [$fyRange['start_date'] . ' 00:00:00', $fyRange['end_date'] . ' 23:59:59']);
                  });
            });
        }
        $invoices = $invoicesQuery
            ->orderByDesc('invoice_date')
            ->orderByDesc('id')
            ->get();

        // 2. Orders
        $ordersQuery = DB::table('orders')
            ->where('customer_id', $customerId)
            ->whereNull('deleted_at');
        if (!$fyRange['is_all']) {
            $ordersQuery->whereBetween('created_at', [$fyRange['start_date'] . ' 00:00:00', $fyRange['end_date'] . ' 23:59:59']);
        }
        $orders = $ordersQuery
            ->orderByDesc('created_at')
            ->get();

        // 3. Quotations
        $quotationsQuery = DB::table('quotations')
            ->where('customer_id', $customerId)
            ->whereNull('deleted_at');
        if (!$fyRange['is_all']) {
            $quotationsQuery->where(function ($q) use ($fyRange) {
                $q->whereBetween('quotation_date', [$fyRange['start_date'], $fyRange['end_date']])
                  ->orWhere(function ($q2) use ($fyRange) {
                      $q2->whereNull('quotation_date')
                         ->whereBetween('created_at', [$fyRange['start_date'] . ' 00:00:00', $fyRange['end_date'] . ' 23:59:59']);
                  });
            });
        }
        $quotations = $quotationsQuery
            ->orderByDesc('quotation_date')
            ->get();

        // 4. Sales Returns
        $returnsQuery = DB::table('sales_returns')
            ->where('customer_id', $customerId);
        if (!$fyRange['is_all']) {
            $returnsQuery->whereBetween('created_at', [$fyRange['start_date'] . ' 00:00:00', $fyRange['end_date'] . ' 23:59:59']);
        }
        $returns = $returnsQuery
            ->orderByDesc('created_at')
            ->get();

        // 5. Payments
        $invoiceIds = $invoices->pluck('id')->all();
        $hasCustomerCol = Schema::hasColumn('payments', 'customer_id');
        $hasInvoiceIdCol = Schema::hasColumn('payments', 'invoice_id');
        $hasPayableCol = Schema::hasColumn('payments', 'payable_id');
        $hasPaymentDateCol = Schema::hasColumn('payments', 'payment_date');
        $hasTransactionDateCol = Schema::hasColumn('payments', 'transaction_date');
        $dateCol = $hasTransactionDateCol ? 'transaction_date' : ($hasPaymentDateCol ? 'payment_date' : 'created_at');

        $paymentsQuery = DB::table('payments');
        $paymentsQuery->where(function ($q) use ($customerId, $invoiceIds, $hasCustomerCol, $hasInvoiceIdCol, $hasPayableCol) {
            $hasAny = false;
            if ($hasCustomerCol) {
                $q->where('customer_id', $customerId);
                $hasAny = true;
            }
            if ($hasInvoiceIdCol && !empty($invoiceIds)) {
                if ($hasAny) {
                    $q->orWhereIn('invoice_id', $invoiceIds);
                } else {
                    $q->whereIn('invoice_id', $invoiceIds);
                    $hasAny = true;
                }
            }
            if ($hasPayableCol) {
                if ($hasAny) {
                    $q->orWhere(function ($q2) use ($customerId) {
                        $q2->where('payable_id', $customerId);
                        if (Schema::hasColumn('payments', 'payable_type')) {
                            $q2->whereIn('payable_type', ['customer', 'App\\Models\\Customer']);
                        }
                    });
                } else {
                    $q->where('payable_id', $customerId);
                    $hasAny = true;
                }
            }
            if (!$hasAny) {
                $q->whereRaw('1 = 0');
            }
        });

        if (Schema::hasColumn('payments', 'deleted_at')) {
            $paymentsQuery->whereNull('deleted_at');
        }

        if (!$fyRange['is_all']) {
            $paymentsQuery->whereBetween($dateCol, [$fyRange['start_date'] . ' 00:00:00', $fyRange['end_date'] . ' 23:59:59']);
        }

        $payments = $paymentsQuery
            ->orderByDesc($dateCol)
            ->orderByDesc('id')
            ->get();

        // 6. Contacts
        $contacts = DB::table('contacts')
            ->where('customer_id', $customerId)
            ->whereNull('deleted_at')
            ->get();

        // 7. Purchased Products Summary (joined with products table to show real names)
        $productsPurchased = [];
        if (!empty($invoiceIds)) {
            $isSqlite = DB::connection()->getDriverName() === 'sqlite';
            $fallback = $isSqlite ? "('Product #' || invoice_items.product_id)" : 'CONCAT("Product #", invoice_items.product_id)';
            $productsPurchased = DB::table('invoice_items')
                ->whereIn('invoice_items.invoice_id', $invoiceIds)
                ->leftJoin('products', 'invoice_items.product_id', '=', 'products.id')
                ->select(
                    'invoice_items.product_id',
                    DB::raw("COALESCE(NULLIF(invoice_items.product_name, ''), products.name, {$fallback}) as product_name"),
                    DB::raw("COALESCE(NULLIF(invoice_items.hsn_sac_code, ''), products.sku, '—') as hsn_sac_code"),
                    DB::raw("COALESCE(NULLIF(invoice_items.uom, ''), products.unit, 'units') as uom"),
                    DB::raw('SUM(invoice_items.quantity) as total_quantity'),
                    DB::raw('SUM(COALESCE(invoice_items.total, invoice_items.subtotal, 0)) as total_spend'),
                    DB::raw('MAX(invoice_items.created_at) as last_purchased_at')
                )
                ->groupBy('invoice_items.product_id', 'invoice_items.product_name', 'products.name', 'invoice_items.hsn_sac_code', 'products.sku', 'invoice_items.uom', 'products.unit')
                ->orderByDesc('total_spend')
                ->limit(50)
                ->get()
                ->map(function ($p) {
                    if (empty($p->product_name)) {
                        $p->product_name = 'Product #' . $p->product_id;
                    }
                    return $p;
                });
        }

        // Map inward payments per invoice from payments query
        $inwardPaymentsByInvoice = [];
        foreach ($payments as $p) {
            $dir = strtolower(trim((string) ($p->payment_direction ?? 'inward')));
            $pStatus = strtolower(trim((string) ($p->status ?? '')));
            if ($p->invoice_id && ($dir === 'inward' || empty($dir)) && $pStatus !== 'cancelled') {
                $invId = (int) $p->invoice_id;
                $inwardPaymentsByInvoice[$invId] = ($inwardPaymentsByInvoice[$invId] ?? 0.0) + (float) ($p->amount ?? 0);
            }
        }

        // Map and fix invoice payment statuses, bill amounts, paid amounts, due dates, balance
        $now = now();
        $invoices = $invoices->map(function ($inv) use ($inwardPaymentsByInvoice, $c, $now) {
            $totAmt = (float) ($inv->total_amount ?? 0);
            $grandTot = (float) ($inv->grand_total ?? 0);
            $billAmount = max($totAmt, $grandTot);

            $recordedPaid = (float) ($inv->paid_amount ?? 0);
            $linkedPaid = (float) ($inwardPaymentsByInvoice[(int) $inv->id] ?? 0.0);
            $actualPaid = max($recordedPaid, $linkedPaid);

            $statusLower = strtolower(trim((string) ($inv->status ?? '')));
            if ($statusLower === 'paid' && $actualPaid <= 0.001 && $billAmount > 0) {
                $actualPaid = $billAmount;
            }
            $actualPaid = round($actualPaid, 2);

            if ($statusLower === 'paid') {
                $balance = 0.0;
            } else {
                $balance = max(0.0, round($billAmount - $actualPaid, 2));
            }

            // Real Due Date fallback
            $rawDueDate = $inv->due_date;
            if (empty($rawDueDate) || $rawDueDate === '0000-00-00') {
                $baseDate = $inv->invoice_date ?: ($inv->created_at ? substr((string) $inv->created_at, 0, 10) : null);
                if ($baseDate) {
                    $dueDays = (int) ($c->due_days ?: 30);
                    $rawDueDate = \Carbon\Carbon::parse($baseDate)->addDays($dueDays)->toDateString();
                } else {
                    $rawDueDate = $now->toDateString();
                }
            } else {
                $rawDueDate = substr((string) $rawDueDate, 0, 10);
            }

            // Accurate payment status
            if ($statusLower === 'paid' || ($balance <= 0.01 && $billAmount > 0)) {
                $paymentStatus = 'paid';
            } elseif ($actualPaid > 0.01 && $balance > 0.01) {
                $paymentStatus = 'partial';
            } elseif (in_array($statusLower, ['cancelled', 'void', 'draft'])) {
                $paymentStatus = $statusLower;
            } else {
                $dueCarbon = \Carbon\Carbon::parse($rawDueDate);
                if ($dueCarbon->isPast() && !$dueCarbon->isToday()) {
                    $paymentStatus = 'overdue';
                } else {
                    $paymentStatus = 'unpaid';
                }
            }

            $daysOverdue = 0;
            if ($balance > 0.01 && \Carbon\Carbon::parse($rawDueDate)->isPast()) {
                $daysOverdue = (int) \Carbon\Carbon::parse($rawDueDate)->diffInDays($now);
            }

            $inv->total_amount = $billAmount;
            $inv->grand_total = $billAmount;
            $inv->paid_amount = $actualPaid;
            $inv->balance_amount = $balance;
            $inv->due_date = $rawDueDate;
            $inv->payment_status = $paymentStatus;
            $inv->days_overdue = $daysOverdue;

            return $inv;
        });

        // 8. Calculations for KPIs
        $validInvoices = $invoices->filter(fn ($inv) => !in_array(strtolower((string) ($inv->status ?? '')), ['draft', 'cancelled', 'void']));
        $totalSales = (float) $validInvoices->sum('grand_total');
        $totalInvoicesCount = $invoices->count();

        // Real inward paid amount across payments table and paid invoices
        $paidFromPayments = (float) $payments->where('payment_direction', 'inward')->where('status', '!=', 'cancelled')->sum('amount');
        if ($paidFromPayments == 0 && $payments->isNotEmpty()) {
            $paidFromPayments = (float) $payments->where('status', '!=', 'cancelled')->sum('amount');
        }
        $sumPaidFromInvoices = (float) $invoices->sum('paid_amount');
        $paidAmount = max($paidFromPayments, $sumPaidFromInvoices);

        $outstandingMap = $this->computeOutstandingMapForCustomers([$c]);
        $outstandingReceivables = (float) ($outstandingMap[$customerId] ?? 0.0);
        $totalInvoiceBalance = (float) $validInvoices->sum('balance_amount');
        if ($outstandingReceivables == 0 && $totalInvoiceBalance > 0) {
            $outstandingReceivables = $totalInvoiceBalance;
        }

        // Aging breakdown
        $aging = ['current' => 0.0, 'days_30' => 0.0, 'days_60' => 0.0, 'days_90_plus' => 0.0];
        $overdueAmount = 0.0;
        foreach ($validInvoices as $inv) {
            $balance = (float) ($inv->balance_amount ?? 0);
            if ($balance <= 0.01) continue;

            $dueDate = \Carbon\Carbon::parse($inv->due_date);
            if ($dueDate->isPast() && !$dueDate->isToday()) {
                $overdueAmount += $balance;
            }

            $invDate = $inv->invoice_date ? \Carbon\Carbon::parse($inv->invoice_date) : \Carbon\Carbon::parse($inv->created_at);
            $days = $invDate->diffInDays($now);

            if ($days <= 30) {
                $aging['current'] += $balance;
            } elseif ($days <= 60) {
                $aging['days_30'] += $balance;
            } elseif ($days <= 90) {
                $aging['days_60'] += $balance;
            } else {
                $aging['days_90_plus'] += $balance;
            }
        }

        // Last payment & purchase
        $lastPaymentRow = $payments->where('payment_direction', 'inward')->first() ?: $payments->first();
        $lastInvoiceRow = $invoices->first();

        // Sales trend (last 6 months) — fallback to created_at if invoice_date is null
        $salesTrend = [];
        for ($i = 5; $i >= 0; $i--) {
            $month = now()->subMonths($i);
            $monthKey = $month->format('M Y');
            $monthPrefix = $month->format('Y-m');
            $monthTotal = $validInvoices
                ->filter(function ($inv) use ($monthPrefix) {
                    $dateStr = $inv->invoice_date ?: substr((string) ($inv->created_at ?? ''), 0, 10);
                    return $dateStr && str_starts_with($dateStr, $monthPrefix);
                })
                ->sum('grand_total');
            $salesTrend[] = [
                'month' => $monthKey,
                'total' => round((float) $monthTotal, 2),
            ];
        }

        // 9. Customer Activities / Notes
        $activities = [];
        if (Schema::hasTable('lead_activities')) {
            $actDateCol = Schema::hasColumn('lead_activities', 'activity_date')
                ? 'activity_date'
                : (Schema::hasColumn('lead_activities', 'activity_at') ? 'activity_at' : 'created_at');

            $activities = DB::table('lead_activities')
                ->where('title', 'like', "%Customer #{$customerId}%")
                ->orderByDesc($actDateCol)
                ->limit(20)
                ->get();
        }

        // 10. Audit History for Customer
        $auditHistory = DB::table('audit_logs')
            ->where(function ($q) use ($customerId) {
                $q->where('resource_type', 'Customer')
                  ->where('resource_id', (string) $customerId);
            })
            ->orWhere('message', 'like', "%customer #{$customerId}%")
            ->orderByDesc('created_at')
            ->limit(30)
            ->get();

        $lastVisitDate = $activities->first()?->activity_date
            ?? $activities->first()?->created_at
            ?? $auditHistory->first()?->created_at
            ?? $lastInvoiceRow?->invoice_date
            ?? $c->updated_at
            ?? $c->created_at;

        $user = $request->user();
        $isSuper = $user ? ($user->hasRole('Admin') || $user->hasRole('Super Admin') || !empty($user->is_super_admin)) : true;
        $canViewAudit = $isSuper || ($user && ($user->can('audit_logs.view') || $user->can('wms.audit.view') || $user->can('view admin login activity')));
        $canViewQuotations = $isSuper || ($user && ($user->can('quotations.view') || $user->can('view quotations')));
        $canViewInvoices = $isSuper || ($user && ($user->can('invoices.view') || $user->can('view invoices')));
        $canViewPayments = $isSuper || ($user && ($user->can('banking.transactions.view') || $user->can('income_expenses.view') || $user->can('payments.view')));
        $canEditCustomer = $isSuper || ($user && ($user->can('customers.update') || $user->can('edit customers')));

        if (!$canViewAudit) {
            $auditHistory = collect([]);
        }
        if (!$canViewQuotations) {
            $quotations = collect([]);
        }
        if (!$canViewInvoices) {
            $invoices = collect([]);
        }
        if (!$canViewPayments) {
            $payments = collect([]);
        }

        return response()->json([
            'success' => true,
            'data'    => [
                'customer' => $c->load(['company', 'branch', 'group']),
                'kpis' => [
                    'financial_year'            => $fyRange['label'],
                    'financial_year_start'      => $fyRange['start_date'],
                    'financial_year_end'        => $fyRange['end_date'],
                    'is_all_time'               => $fyRange['is_all'],
                    'available_financial_years' => $availableFys,
                    'total_sales'             => round($totalSales, 2),
                    'total_invoices'          => $totalInvoicesCount,
                    'paid_amount'             => round($paidAmount, 2),
                    'outstanding_receivables' => round($outstandingReceivables, 2),
                    'overdue_amount'          => round($overdueAmount, 2),
                    'advance_balance'         => (float) ($c->wallet_balance ?? 0),
                    'average_order_value'     => $totalInvoicesCount > 0 ? round($totalSales / $totalInvoicesCount, 2) : 0,
                    'lifetime_value'          => round($totalSales, 2),
                    'last_payment_date'       => $lastPaymentRow?->payment_date ?? $lastPaymentRow?->transaction_date ?? $lastPaymentRow?->created_at,
                    'last_payment_amount'     => (float) ($lastPaymentRow?->amount ?? 0),
                    'last_purchase_date'      => $lastInvoiceRow?->invoice_date ?? $lastInvoiceRow?->created_at,
                    'last_purchase_amount'    => (float) ($lastInvoiceRow ? max((float) ($lastInvoiceRow->grand_total ?? 0), (float) ($lastInvoiceRow->total_amount ?? 0)) : 0),
                    'last_visit_date'         => $lastVisitDate,
                    'aging'                   => $aging,
                    'sales_trend'             => $salesTrend,
                ],
                'permissions' => [
                    'can_view_invoices'   => $canViewInvoices,
                    'can_view_quotations' => $canViewQuotations,
                    'can_view_payments'   => $canViewPayments,
                    'can_view_audit'      => $canViewAudit,
                    'can_edit_customer'   => $canEditCustomer,
                ],
                'quotations' => $quotations,
                'invoices'   => $invoices,
                'orders'     => $orders,
                'returns'    => $returns,
                'payments'   => $payments,
                'products'   => $productsPurchased,
                'contacts'   => $contacts,
                'activities' => $activities,
                'audit_logs' => $auditHistory,
            ],
        ]);
    }

    public function toggleArchive(Request $request, $customer)
    {
        $c = $this->findActiveCustomer((int) $customer);
        if (!$c) {
            return response()->json(['message' => 'Customer not found.'], 404);
        }

        $c->is_active = !$c->is_active;
        $c->save();

        \App\Services\AuditLogger::log(
            'Customer Management',
            $c->is_active ? 'Customer Restored' : 'Customer Archived',
            'info',
            "Customer {$c->name} ({$c->id}) active state set to " . ($c->is_active ? 'true' : 'false'),
            'Customer',
            $c->id,
            null,
            ['is_active' => $c->is_active],
            null,
            $request->user(),
            $request
        );

        return response()->json([
            'success'   => true,
            'message'   => $c->is_active ? 'Customer activated successfully.' : 'Customer archived successfully.',
            'is_active' => $c->is_active,
        ]);
    }

    /* ======================================================================
     |  LEDGER
     ====================================================================== */

    public function ledger(Request $request, $customer)
    {
        return $this->respondWithLedger((int) $customer);
    }

    public function ledgerEntries(Request $request, $customer)
    {
        return $this->respondWithLedger((int) $customer);
    }

    public function ledgerByCustomer(Request $request)
    {
        $customerId = (int) $request->query('customer_id', 0);
        if ($customerId <= 0) {
            return response()->json(['data' => [], 'summary' => $this->emptyLedgerSummary()]);
        }
        return $this->respondWithLedger($customerId);
    }

    private function respondWithLedger(int $customerId)
    {
        try {
            $customer = $this->findActiveCustomer($customerId);
            if (!$customer) {
                return response()->json(['data' => [], 'summary' => $this->emptyLedgerSummary()], 404);
            }

            $entries = [];
            $this->appendInvoiceEntries($entries, $customer);
            $this->appendOrderEntries($entries, $customer);
            $this->appendPaymentEntries($entries, $customer);
            $this->appendCreditNoteEntries($entries, $customer);
            $this->appendReturnEntries($entries, $customer);

            $entries = $this->deduplicateLedgerEntries($entries);

            usort($entries, function ($a, $b) {
                $c = strcmp((string) ($a['date'] ?? ''), (string) ($b['date'] ?? ''));
                return $c !== 0 ? $c : strcmp((string) ($a['id'] ?? ''), (string) ($b['id'] ?? ''));
            });

            $balance = 0.0; $totalDebit = 0.0; $totalCredit = 0.0;
            foreach ($entries as &$entry) {
                $debit  = (float) ($entry['debit'] ?? 0);
                $credit = (float) ($entry['credit'] ?? 0);
                $totalDebit  += $debit;
                $totalCredit += $credit;
                $balance += $debit - $credit;
                $entry['balance'] = round($balance, 2);
                $entry['amount']  = round(max($debit, $credit), 2);
            }
            unset($entry);

            // Include opening balance so the closing balance matches the customer card.
            $opening = (float) ($customer->opening_balance ?? 0);
            $closing = round($opening + $balance, 2);

            $summary = [
                'opening_balance'  => round($opening, 2),
                'total_debit'      => round($totalDebit, 2),
                'total_credit'     => round($totalCredit, 2),
                'balance'          => $closing,
                'invoice_count'    => collect($entries)->where('type', 'invoice')->count(),
                'order_count'      => collect($entries)->where('type', 'order')->count(),
                'payment_count'    => collect($entries)->where('type', 'payment')->count(),
                'credit_note_count'=> collect($entries)->where('type', 'credit_note')->count(),
                'return_count'     => collect($entries)->where('type', 'sales_return')->count(),
            ];

            return response()->json([
                'data'    => $entries,
                'entries' => $entries,
                'customer' => [
                    'id'         => $customer->id,
                    'name'       => $customer->name,
                    'type'       => $customer->type ?? null,
                    'company_id' => $customer->company_id ?? null,
                    'branch_id'  => $customer->branch_id ?? null,
                ],
                'summary' => $summary,
            ]);
        } catch (Throwable $e) {
            Log::error('Customer ledger failed', ['customer_id' => $customerId, 'error' => $e->getMessage()]);
            return response()->json([
                'data' => [], 'entries' => [],
                'summary' => $this->emptyLedgerSummary(),
                'message' => 'Unable to load customer ledger.',
            ], 500);
        }
    }

    private function appendInvoiceEntries(array &$entries, Customer $customer): void
    {
        $table = $this->firstExistingTable(['invoices', 'sales_invoices']);
        if (!$table) return;

        try {
            $columns = $this->tableColumns($table);
            $candidateColumns = ['customer_id','dealer_id','distributor_id','party_id','client_id','contact_id','bill_to_id','sold_to_id','buyer_id','billed_to','billed_to_id'];
            $contactIds = $this->resolveCustomerContactIds((int) $customer->id);

            $query = DB::table($table);
            $this->applyNotDeletedQuery($query, $table);
            if (!$this->applyPartyFilter($query, $columns, $candidateColumns, (int) $customer->id, $contactIds)) return;

            $dateCol = $this->firstExistingColumn($table, ['invoice_date', 'date', 'bill_date', 'created_at']);
            if ($dateCol) $query->orderBy($dateCol);

            $amountCandidates = ['total_amount','grand_total','net_amount','invoice_total','invoice_amount','bill_amount','payable_amount','net_total','gross_amount','gross_total','amount','total'];

            foreach ($query->get() as $invoice) {
                if (isset($columns['deleted_at']) && !empty($invoice->deleted_at)) continue;

                // Skip drafts/cancelled — they aren't billed yet.
                if (isset($columns['status'])) {
                    $st = strtolower(trim((string) ($invoice->status ?? '')));
                    if ($st === 'draft' || $st === 'cancelled') continue;
                }

                $ref = $this->firstValue($invoice, ['invoice_no', 'invoice_number', 'number', 'reference_no']) ?? ('#' . $invoice->id);
                $date = $dateCol ? ($invoice->{$dateCol} ?? null) : ($invoice->created_at ?? null);
                $amount = $this->firstNumericValue($invoice, $amountCandidates);

                $entries[] = [
                    'id'            => 'invoice-' . $invoice->id,
                    'source_id'     => (int) $invoice->id,
                    'source_table'  => $table,
                    'date'          => $this->normalizeDate($date),
                    'type'          => 'invoice',
                    'reference_no'  => (string) $ref,
                    'particulars'   => 'Sales Invoice ' . $ref,
                    'debit'         => round($amount, 2),
                    'credit'        => 0.00,
                    'status'        => $invoice->status ?? null,
                    'payment_state' => $invoice->payment_state ?? null,
                ];
            }
        } catch (Throwable $e) {
            Log::warning('Ledger invoice query failed', ['customer_id' => $customer->id, 'error' => $e->getMessage()]);
        }
    }

    private function appendOrderEntries(array &$entries, Customer $customer): void
    {
        $table = $this->firstExistingTable(['orders', 'sales_orders', 'customer_orders']);
        if (!$table) return;

        try {
            $columns = $this->tableColumns($table);
            $candidateColumns = ['customer_id','dealer_id','distributor_id','party_id','client_id','contact_id','bill_to_id','sold_to_id','buyer_id'];
            $contactIds = $this->resolveCustomerContactIds((int) $customer->id);

            $query = DB::table($table);
            $this->applyNotDeletedQuery($query, $table);
            if (!$this->applyPartyFilter($query, $columns, $candidateColumns, (int) $customer->id, $contactIds)) return;

            $dateCol = $this->firstExistingColumn($table, ['order_date', 'date', 'ordered_at', 'created_at']);
            if ($dateCol) $query->orderBy($dateCol);

            foreach ($query->get() as $order) {
                if (array_key_exists('deleted_at', $columns) && !empty($order->deleted_at)) continue;
                $ref = $this->firstValue($order, ['order_no', 'order_number', 'number', 'reference_no']) ?? ('#' . $order->id);
                $date = $dateCol ? ($order->{$dateCol} ?? null) : ($order->created_at ?? null);
                $orderAmount = $this->firstNumericValue($order, ['total_amount','grand_total','net_amount','order_total','order_amount','amount','total']);

                $entries[] = [
                    'id'           => 'order-' . $order->id,
                    'source_id'    => (int) $order->id,
                    'source_table' => $table,
                    'date'         => $this->normalizeDate($date),
                    'type'         => 'order',
                    'reference_no' => (string) $ref,
                    'particulars'  => 'Sales Order ' . $ref,
                    'debit'        => 0.00,
                    'credit'       => 0.00,
                    'order_amount' => round($orderAmount, 2),
                    'status'       => $order->status ?? null,
                ];
            }
        } catch (Throwable $e) {
            Log::warning('Ledger order query failed', ['customer_id' => $customer->id, 'error' => $e->getMessage()]);
        }
    }

    private function appendPaymentEntries(array &$entries, Customer $customer): void
    {
        $table = $this->firstExistingTable(['payments','payment_transactions','receipts','customer_payments','payment_entries','transactions']);
        if (!$table) return;

        try {
            $columns = $this->tableColumns($table);
            $candidateColumns = ['customer_id','dealer_id','distributor_id','party_id','client_id','contact_id','bill_to_id','sold_to_id'];
            $contactIds = $this->resolveCustomerContactIds((int) $customer->id);
            $customerInvoiceIds = $this->resolveCustomerInvoiceIds($customer);
            $invoiceNumberMap = $this->buildInvoiceNumberMap($customerInvoiceIds);

            $hasInvoiceId   = isset($columns['invoice_id']) && !empty($customerInvoiceIds);
            $hasPaymentable = isset($columns['paymentable_id']) && isset($columns['paymentable_type']) && !empty($customerInvoiceIds);
            $hasAnyDirect   = false;
            foreach ($candidateColumns as $col) if (isset($columns[$col])) { $hasAnyDirect = true; break; }

            if (!$hasAnyDirect && !$hasInvoiceId && !$hasPaymentable && empty($contactIds)) return;

            $query = DB::table($table);
            $this->applyNotDeletedQuery($query, $table);

            $query->where(function ($q) use ($columns, $candidateColumns, $customer, $contactIds, $customerInvoiceIds, $hasInvoiceId, $hasPaymentable) {
                $added = false;
                foreach ($candidateColumns as $column) {
                    if (!isset($columns[$column])) continue;
                    if ($column === 'contact_id') {
                        if (!empty($contactIds)) { $q->orWhereIn($column, $contactIds); $added = true; }
                        continue;
                    }
                    $q->orWhere($column, (int) $customer->id);
                    $added = true;
                }
                if ($hasInvoiceId) { $q->orWhereIn('invoice_id', $customerInvoiceIds); $added = true; }
                if ($hasPaymentable) {
                    $q->orWhere(function ($q2) use ($customerInvoiceIds) {
                        $q2->whereIn('paymentable_type', ['App\\Models\\Invoice','App\\Models\\SalesInvoice','App\\Models\\Invoices','invoice','invoices','Invoice','sales_invoice'])
                           ->whereIn('paymentable_id', $customerInvoiceIds);
                    });
                    $added = true;
                }
                if (!$added) $q->whereRaw('1 = 0');
            });

            $dateCol = $this->firstExistingColumn($table, ['transaction_date', 'payment_date', 'date', 'paid_at', 'created_at']);
            if ($dateCol) $query->orderBy($dateCol);

            $amountCandidates = ['amount','total_amount','paid_amount','payment_amount','value'];

            foreach ($query->get() as $payment) {
                if (array_key_exists('deleted_at', $columns) && !empty($payment->deleted_at)) continue;

                if ($this->hasColumn($columns, 'party_type')) {
                    $pt = strtolower(trim((string) ($payment->party_type ?? '')));
                    if ($pt !== '' && !$this->isAllowedPartyType($pt)) continue;
                }
                if ($this->hasColumn($columns, 'paymentable_type')) {
                    $pt = strtolower(trim((string) ($payment->paymentable_type ?? '')));
                    $isInvoice = str_contains($pt, 'invoice');
                    if (!$isInvoice && $pt !== '' && !$this->isAllowedPartyType($pt)) continue;
                }

                $ref = $this->firstValue($payment, ['reference_no','payment_no','voucher_no','receipt_no','transaction_no']) ?? ('#' . $payment->id);
                $date = $dateCol ? ($payment->{$dateCol} ?? null) : ($payment->created_at ?? null);

                $direction = $this->resolvePaymentDirection($payment, $columns);
                $outward = in_array($direction, ['outward','payment','debit','paid','payout','sent','expense'], true);

                $amount = $this->firstNumericValue($payment, $amountCandidates);
                $method = $this->firstValue($payment, ['payment_method','method','mode']);

                $linkedInvoiceId = null;
                if (isset($columns['invoice_id']) && !empty($payment->invoice_id)) $linkedInvoiceId = (int) $payment->invoice_id;
                elseif (isset($columns['paymentable_id'], $columns['paymentable_type']) && !empty($payment->paymentable_id)) {
                    $pt = strtolower((string) ($payment->paymentable_type ?? ''));
                    if (str_contains($pt, 'invoice')) $linkedInvoiceId = (int) $payment->paymentable_id;
                }
                $invoiceRef = ($linkedInvoiceId && isset($invoiceNumberMap[$linkedInvoiceId])) ? $invoiceNumberMap[$linkedInvoiceId] : null;

                $label = $outward ? 'Payment' : 'Receipt';
                $particulars = $label . ' ' . $ref;
                if ($invoiceRef) $particulars .= ' against ' . $invoiceRef;
                if ($method)     $particulars .= ' (' . $method . ')';

                $entries[] = [
                    'id'             => 'payment-' . $payment->id,
                    'source_id'      => (int) $payment->id,
                    'source_table'   => $table,
                    'date'           => $this->normalizeDate($date),
                    'type'           => 'payment',
                    'reference_no'   => (string) $ref,
                    'particulars'    => $particulars,
                    'debit'          => $outward ? round($amount, 2) : 0.00,
                    'credit'         => $outward ? 0.00 : round($amount, 2),
                    'status'         => $payment->status ?? null,
                    'payment_method' => $method,
                    'direction'      => $outward ? 'outward' : 'inward',
                    'invoice_id'     => $linkedInvoiceId,
                    'invoice_no'     => $invoiceRef,
                ];
            }
        } catch (Throwable $e) {
            Log::warning('Ledger payment query failed', ['customer_id' => $customer->id, 'error' => $e->getMessage()]);
        }
    }

    private function appendCreditNoteEntries(array &$entries, Customer $customer): void
    {
        $table = $this->firstExistingTable(['credit_notes', 'sales_credit_notes', 'credit_memos']);
        if (!$table) return;

        try {
            $columns = $this->tableColumns($table);
            $candidateColumns = ['customer_id','dealer_id','distributor_id','party_id','client_id','contact_id'];
            $contactIds = $this->resolveCustomerContactIds((int) $customer->id);

            $query = DB::table($table);
            $this->applyNotDeletedQuery($query, $table);
            if (!$this->applyPartyFilter($query, $columns, $candidateColumns, (int) $customer->id, $contactIds)) return;

            $dateCol = $this->firstExistingColumn($table, ['credit_note_date', 'date', 'created_at']);
            if ($dateCol) $query->orderBy($dateCol);

            foreach ($query->get() as $creditNote) {
                if (array_key_exists('deleted_at', $columns) && !empty($creditNote->deleted_at)) continue;

                if (isset($columns['status'])) {
                    $st = strtolower(trim((string) ($creditNote->status ?? '')));
                    if ($st === 'draft' || $st === 'cancelled') continue;
                }

                $ref = $this->firstValue($creditNote, ['credit_note_no','credit_note_number','reference_no','number']) ?? ('#' . $creditNote->id);
                $date = $dateCol ? ($creditNote->{$dateCol} ?? null) : ($creditNote->created_at ?? null);
                $amount = $this->firstNumericValue($creditNote, ['total_amount','grand_total','amount','total']);

                $entries[] = [
                    'id'           => 'credit-note-' . $creditNote->id,
                    'source_id'    => (int) $creditNote->id,
                    'source_table' => $table,
                    'date'         => $this->normalizeDate($date),
                    'type'         => 'credit_note',
                    'reference_no' => (string) $ref,
                    'particulars'  => 'Credit Note ' . $ref,
                    'debit'        => 0.00,
                    'credit'       => round($amount, 2),
                    'status'       => $creditNote->status ?? null,
                ];
            }
        } catch (Throwable $e) {
            Log::warning('Ledger credit-note query failed', ['customer_id' => $customer->id, 'error' => $e->getMessage()]);
        }
    }

    private function appendReturnEntries(array &$entries, Customer $customer): void
    {
        $table = $this->firstExistingTable(['sales_returns', 'returns', 'sales_return']);
        if (!$table) return;

        try {
            $columns = $this->tableColumns($table);
            $candidateColumns = ['customer_id','dealer_id','distributor_id','party_id','client_id','contact_id'];
            $contactIds = $this->resolveCustomerContactIds((int) $customer->id);

            $query = DB::table($table);
            $this->applyNotDeletedQuery($query, $table);
            if (!$this->applyPartyFilter($query, $columns, $candidateColumns, (int) $customer->id, $contactIds)) return;

            $dateCol = $this->firstExistingColumn($table, ['return_date', 'date', 'created_at']);
            if ($dateCol) $query->orderBy($dateCol);

            foreach ($query->get() as $return) {
                if (array_key_exists('deleted_at', $columns) && !empty($return->deleted_at)) continue;
                $ref = $this->firstValue($return, ['return_no','return_number','reference_no','number']) ?? ('#' . $return->id);
                $date = $dateCol ? ($return->{$dateCol} ?? null) : ($return->created_at ?? null);
                $amount = $this->firstNumericValue($return, ['total_amount','grand_total','amount','total']);

                $entries[] = [
                    'id'           => 'return-' . $return->id,
                    'source_id'    => (int) $return->id,
                    'source_table' => $table,
                    'date'         => $this->normalizeDate($date),
                    'type'         => 'sales_return',
                    'reference_no' => (string) $ref,
                    'particulars'  => 'Sales Return ' . $ref,
                    'debit'        => 0.00,
                    'credit'       => round($amount, 2),
                    'status'       => $return->status ?? null,
                ];
            }
        } catch (Throwable $e) {
            Log::warning('Ledger sales-return query failed', ['customer_id' => $customer->id, 'error' => $e->getMessage()]);
        }
    }

    /* ======================================================================
     |  PARTY MATCHING / HELPERS
     ====================================================================== */

    private function applyPartyFilter($query, array $columns, array $candidateColumns, int $customerId, array $contactIds = []): bool
    {
        $available = [];
        foreach ($candidateColumns as $column) {
            if (isset($columns[$column])) $available[] = $column;
        }
        if (empty($available) && empty($contactIds)) return false;

        $query->where(function ($q) use ($available, $contactIds, $customerId) {
            foreach ($available as $column) {
                if ($column === 'contact_id' && !empty($contactIds)) {
                    $q->orWhereIn($column, $contactIds);
                    continue;
                }
                $q->orWhere($column, $customerId);
            }
        });
        return true;
    }

    private function resolveCustomerContactIds(int $customerId): array
    {
        try {
            if (!Schema::hasTable('contacts')) return [];
            $columns = $this->tableColumns('contacts');
            $query = DB::table('contacts');
            $this->applyNotDeletedQuery($query, 'contacts');

            if (isset($columns['contactable_id'], $columns['contactable_type'])) {
                $types = [Customer::class, Customer::class . 's', 'customer', 'customers', 'Customer', 'Customers', 'dealer', 'dealers', 'Dealer', 'Dealers'];
                $ids = $query->where('contactable_id', $customerId)->whereIn('contactable_type', $types)
                    ->pluck('id')->map(fn ($id) => (int) $id)->all();
                if (!empty($ids)) return $ids;
            }
            if (isset($columns['customer_id'])) return $query->where('customer_id', $customerId)->pluck('id')->map(fn ($id) => (int) $id)->all();
            if (isset($columns['party_id']))    return $query->where('party_id', $customerId)->pluck('id')->map(fn ($id) => (int) $id)->all();
            return [];
        } catch (Throwable $e) {
            Log::debug('Contact resolution failed', ['customer_id' => $customerId, 'error' => $e->getMessage()]);
            return [];
        }
    }

    private function resolveCustomerInvoiceIds(Customer $customer): array
    {
        $table = $this->firstExistingTable(['invoices', 'sales_invoices']);
        if (!$table) return [];

        try {
            $columns = $this->tableColumns($table);
            $candidateColumns = ['customer_id','dealer_id','distributor_id','party_id','client_id','contact_id','bill_to_id','sold_to_id','buyer_id','billed_to','billed_to_id'];
            $available = [];
            foreach ($candidateColumns as $col) if (isset($columns[$col])) $available[] = $col;

            $contactIds = $this->resolveCustomerContactIds((int) $customer->id);
            if (empty($available) && empty($contactIds)) return [];

            $query = DB::table($table);
            $this->applyNotDeletedQuery($query, $table);
            $query->where(function ($q) use ($available, $contactIds, $customer) {
                foreach ($available as $column) {
                    if ($column === 'contact_id') {
                        if (!empty($contactIds)) $q->orWhereIn($column, $contactIds);
                        continue;
                    }
                    $q->orWhere($column, (int) $customer->id);
                }
            });

            return $query->pluck('id')->map(fn ($id) => (int) $id)->all();
        } catch (Throwable $e) {
            Log::warning('resolveCustomerInvoiceIds failed', ['customer_id' => $customer->id, 'error' => $e->getMessage()]);
            return [];
        }
    }

    private function buildInvoiceNumberMap(array $invoiceIds): array
    {
        if (empty($invoiceIds)) return [];
        $table = $this->firstExistingTable(['invoices', 'sales_invoices']);
        if (!$table) return [];

        try {
            $invNoCol = $this->firstExistingColumn($table, ['invoice_no','invoice_number','number','reference_no']);
            if (!$invNoCol) return [];

            $map = [];
            foreach (DB::table($table)->whereIn('id', $invoiceIds)->get(['id', $invNoCol]) as $row) {
                $map[(int) $row->id] = (string) $row->{$invNoCol};
            }
            return $map;
        } catch (Throwable $e) {
            Log::debug('buildInvoiceNumberMap failed', ['error' => $e->getMessage()]);
            return [];
        }
    }

    private function findActiveCustomer(int $customerId): ?Customer
    {
        if ($customerId <= 0) return null;
        $query = Customer::query()->whereKey($customerId);
        if (Schema::hasColumn('customers', 'deleted_at')) $query->whereNull('deleted_at');
        return $query->first();
    }

    private function applyNotDeletedEloquent($query): void
    {
        try {
            $table = $query->getModel()->getTable();
            if (Schema::hasColumn($table, 'deleted_at')) {
                $query->whereNull($table . '.deleted_at');
            }
        } catch (Throwable $e) {
            // ignore
        }
    }

    private function applyNotDeletedQuery($query, string $table): void
    {
        if ($this->hasColumn($this->tableColumns($table), 'deleted_at')) {
            $query->whereNull($table . '.deleted_at');
        }
    }

    private function tableColumns(string $table): array
    {
        if (isset(self::$tableColumnsCache[$table])) return self::$tableColumnsCache[$table];
        try {
            $columns = [];
            foreach (Schema::getColumnListing($table) as $column) $columns[$column] = true;
            return self::$tableColumnsCache[$table] = $columns;
        } catch (Throwable $e) {
            return self::$tableColumnsCache[$table] = [];
        }
    }

    private function hasColumn(array $columns, string $column): bool
    {
        return isset($columns[$column]);
    }

    private function firstExistingTable(array $candidates): ?string
    {
        foreach ($candidates as $table) {
            if (!array_key_exists($table, self::$existingTableCache)) {
                try {
                    self::$existingTableCache[$table] = Schema::hasTable($table);
                } catch (Throwable $e) {
                    self::$existingTableCache[$table] = false;
                }
            }
            if (self::$existingTableCache[$table]) {
                return $table;
            }
        }
        return null;
    }

    private function firstExistingColumn(string $table, array $candidates): ?string
    {
        $columns = $this->tableColumns($table);
        foreach ($candidates as $column) {
            if (isset($columns[$column])) return $column;
        }
        return null;
    }

    private function firstValue(object $row, array $columns): ?string
    {
        foreach ($columns as $column) {
            if (property_exists($row, $column) && $row->{$column} !== null && $row->{$column} !== '') {
                return (string) $row->{$column};
            }
        }
        return null;
    }

    private function firstNumericValue(object $row, array $columns): float
    {
        $first = null;
        foreach ($columns as $column) {
            if (!property_exists($row, $column)) continue;
            $value = $row->{$column};
            if ($value === null || $value === '') continue;

            $numeric = null;
            if (is_numeric($value)) $numeric = (float) $value;
            elseif (is_string($value)) {
                $cleaned = preg_replace('/[^0-9.\-]/', '', $value);
                if ($cleaned !== '' && $cleaned !== '-' && $cleaned !== '.' && is_numeric($cleaned)) {
                    $numeric = (float) $cleaned;
                }
            }
            if ($numeric === null) continue;
            if ($first === null) $first = $numeric;
            if ($numeric > 0) return $numeric;
        }
        return $first ?? 0.0;
    }

    private function resolvePaymentDirection(object $payment, array $columns): string
    {
        foreach (['payment_direction','direction','transaction_type','type'] as $column) {
            if (isset($columns[$column]) && property_exists($payment, $column)
                && $payment->{$column} !== null && $payment->{$column} !== '') {
                return strtolower(trim((string) $payment->{$column}));
            }
        }
        return 'inward';
    }

    private function isAllowedPartyType(string $value): bool
    {
        $n = strtolower(trim($value));
        return str_contains($n, 'customer') || str_contains($n, 'dealer')
            || str_contains($n, 'distributor')
            || str_ends_with($n, '\\customer') || str_ends_with($n, '\\dealer');
    }

    private function normalizeDate($value): ?string
    {
        if (empty($value)) return null;
        if ($value instanceof \DateTimeInterface) return $value->format('Y-m-d');
        $ts = strtotime((string) $value);
        return $ts ? date('Y-m-d', $ts) : null;
    }

    private function deduplicateLedgerEntries(array $entries): array
    {
        $seen = [];
        $result = [];
        foreach ($entries as $entry) {
            $key = (string) ($entry['id'] ?? '');
            if ($key === '') $key = sha1(json_encode($entry));
            if (isset($seen[$key])) continue;
            $seen[$key] = true;
            $result[] = $entry;
        }
        return $result;
    }

    private function emptyLedgerSummary(): array
    {
        return [
            'opening_balance' => 0.00,
            'total_debit' => 0.00, 'total_credit' => 0.00, 'balance' => 0.00,
            'invoice_count' => 0, 'order_count' => 0, 'payment_count' => 0,
            'credit_note_count' => 0, 'return_count' => 0,
        ];
    }

    /* ======================================================================
     |  IMPORT HELPERS
     ====================================================================== */

    private function findImportDuplicate(array $row): ?Customer
    {
        $companyId = (int) ($row['company_id'] ?? 0);
        if ($companyId <= 0) return null;

        $base = Customer::query()->where('company_id', $companyId);
        if (Schema::hasColumn('customers', 'deleted_at')) $base->whereNull('customers.deleted_at');

        if (!empty($row['gst_number'])) {
            $d = (clone $base)->where('gst_number', trim((string) $row['gst_number']))->first();
            if ($d) return $d;
        }
        if (!empty($row['email'])) {
            $d = (clone $base)->where('email', trim((string) $row['email']))->first();
            if ($d) return $d;
        }
        if (!empty($row['contact_no'])) {
            $d = (clone $base)->where('contact_no', trim((string) $row['contact_no']))->first();
            if ($d) return $d;
        }
        if (!empty($row['name'])) {
            return (clone $base)->whereRaw('LOWER(name) = ?', [mb_strtolower(trim((string) $row['name']))])->first();
        }
        return null;
    }

    private function normalizeCustomerImportData(array $row): array
    {
        foreach (['eway_bill_distance','opening_balance','credit_limit','due_days'] as $field) {
            if (isset($row[$field]) && $row[$field] !== '' && is_numeric($row[$field])) {
                $row[$field] = in_array($field, ['eway_bill_distance','due_days'], true)
                    ? (int) $row[$field] : (float) $row[$field];
            } else {
                $row[$field] = null;
            }
        }

        $row['company_id'] = (int) ($row['company_id'] ?? 0);
        $row['branch_id']  = !empty($row['branch_id']) ? (int) $row['branch_id'] : null;
        $row['group_id']   = !empty($row['group_id'])  ? (int) $row['group_id']  : null;
        $row['is_active']  = $this->parseBoolean($row['is_active'] ?? true);

        unset($row['_duplicate'], $row['_existing_id']);
        return $row;
    }

    private function parseBoolean($value): bool
    {
        if (is_bool($value)) return $value;
        $n = strtolower(trim((string) $value));
        return !in_array($n, ['0','false','no','n','off'], true);
    }

    private function cleanCsvRow(array $row): array
    {
        foreach ($row as $key => $value) {
            if (is_string($value)) {
                $row[$key] = trim(preg_replace('/^\xEF\xBB\xBF/', '', $value));
            }
        }
        return $row;
    }

    private function parseCsv($file): array
    {
        $rows = [];
        $handle = fopen($file->getRealPath(), 'r');
        if (!$handle) return [];

        $headers = fgetcsv($handle);
        if (!$headers) { fclose($handle); return []; }

        $headers = array_values(array_unique(array_map(
            fn ($h) => preg_replace('/^\xEF\xBB\xBF/', '', trim((string) $h)),
            $headers
        )));

        while (($row = fgetcsv($handle)) !== false) {
            if (count($row) < count($headers)) $row = array_pad($row, count($headers), '');
            elseif (count($row) > count($headers)) $row = array_slice($row, 0, count($headers));

            $assoc = array_combine($headers, $row);
            if (!$assoc) continue;

            $allEmpty = true;
            foreach ($assoc as $value) {
                if ($value !== null && trim((string) $value) !== '') { $allEmpty = false; break; }
            }
            if ($allEmpty) continue;

            $rows[] = $this->cleanCsvRow($assoc);
        }
        fclose($handle);
        return $rows;
    }

    private function customerCsvHeaders(): array
    {
        return [
            'company_id','branch_id','name','type','company_type','email',
            'contact_person','contact_no','gst_number','registration_type','pan',
            'billing_street','billing_landmark','billing_city','billing_state',
            'billing_country','billing_pincode',
            'shipping_street','shipping_landmark','shipping_city','shipping_state',
            'shipping_country','shipping_pincode',
            'eway_bill_distance','group_id','opening_balance','credit_limit','due_days',
            'fax','website','note','license_no','custom_field_1','custom_field_2','is_active',
        ];
    }

    /* ======================================================================
     |  VALIDATION
     ====================================================================== */

    private function validateCompanyBranchRelation($companyId, $branchId): ?string
    {
        $companyId = (int) $companyId;
        if (!$branchId) return null;

        $q = Branch::query()->whereKey((int) $branchId)->where('company_id', $companyId);
        if (Schema::hasColumn('branches', 'deleted_at')) $q->whereNull('branches.deleted_at');

        return $q->exists() ? null : 'Selected branch does not belong to the selected company.';
    }

    private function rules(): array
    {
        return [
            'company_id' => [
                'required',
                Rule::exists('companies', 'id')->where(function ($query) {
                    if (Schema::hasColumn('companies', 'deleted_at')) $query->whereNull('deleted_at');
                }),
            ],
            'branch_id' => [
                'nullable',
                Rule::exists('branches', 'id')->where(function ($query) {
                    if (Schema::hasColumn('branches', 'deleted_at')) $query->whereNull('deleted_at');
                }),
            ],
            'name'         => 'required|string|max:255',
            'type'         => 'nullable|string|max:255',
            'company_type' => 'nullable|string|max:255',
            'email'        => 'nullable|email|max:255',
            'phone'        => 'nullable|string|max:50',
            'contact_person' => 'nullable|string|max:255',
            'contact_no'   => 'nullable|string|max:50',
            'gst_number'   => 'nullable|string|max:50',
            'registration_type' => 'nullable|string|max:50',
            'pan'          => 'nullable|string|max:20',
            'billing_street'   => 'nullable|string|max:255',
            'billing_landmark' => 'nullable|string|max:255',
            'billing_city'     => 'required|string|max:255',
            'billing_state'    => 'nullable|string|max:255',
            'billing_country'  => 'nullable|string|max:255',
            'billing_pincode'  => 'nullable|string|max:20',
            'shipping_street'   => 'nullable|string|max:255',
            'shipping_landmark' => 'nullable|string|max:255',
            'shipping_city'     => 'nullable|string|max:255',
            'shipping_state'    => 'nullable|string|max:255',
            'shipping_country'  => 'nullable|string|max:255',
            'shipping_pincode'  => 'nullable|string|max:20',
            'eway_bill_distance'=> 'nullable|integer|min:0',
            'group_id' => [
                'nullable',
                Rule::exists('customer_groups', 'id')->where(function ($query) {
                    if (Schema::hasColumn('customer_groups', 'deleted_at')) $query->whereNull('deleted_at');
                }),
            ],
            'opening_balance'   => 'nullable|numeric',
            'credit_limit'      => 'nullable|numeric|min:0',
            'due_days'          => 'nullable|integer|min:0',
            'outstanding_amount'=> 'nullable|numeric',
            'fax'               => 'nullable|string|max:255',
            'website'           => 'nullable|string|max:255',
            'note'              => 'nullable|string',
            'license_no'        => 'nullable|string|max:255',
            'custom_field_1'    => 'nullable|string|max:255',
            'custom_field_2'    => 'nullable|string|max:255',
            'status'            => 'nullable|string|max:50',
            'is_active'         => 'nullable|boolean',
            'parent_id' => [
                'nullable',
                Rule::exists('customers', 'id')->where(function ($query) {
                    if (Schema::hasColumn('customers', 'deleted_at')) $query->whereNull('deleted_at');
                }),
            ],
            'territory'      => 'nullable|string|max:255',
            'zone'           => 'nullable|string|max:255',
            'wallet_balance' => 'nullable|numeric',
            'commission_rate'=> 'nullable|numeric',
            'kyc_status'     => 'nullable|string|max:50',
            'approved_at'    => 'nullable|date',
        ];
    }
}