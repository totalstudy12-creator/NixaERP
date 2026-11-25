<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Product;
use App\Models\PurchaseInvoice;
use App\Services\TenantContext;
use App\Services\CustomerBalanceService;
use App\Models\Payment;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Validator;

class DashboardController extends Controller
{
    /*
    |--------------------------------------------------------------------------
    | Helpers — Validation / Soft-Delete / Filters
    |--------------------------------------------------------------------------
    */

    /**
     * Validate the common dashboard filters.
     * Returns the validated payload, or ['error' => 'msg'] on failure.
     */
    private function validateCommonFilters(Request $request): array
    {
        $validator = Validator::make($request->all(), [
            'date_from'  => 'nullable|date',
            'date_to'    => 'nullable|date',
            'company_id' => 'nullable|integer|min:1',
            'branch_id'  => 'nullable|integer|min:1',
        ]);

        if ($validator->fails()) {
            return ['error' => $validator->errors()->first()];
        }

        $data = $validator->validated();

        if (!empty($data['date_from']) && !empty($data['date_to'])) {
            $from = strtotime($data['date_from']);
            $to   = strtotime($data['date_to']);
            if ($from !== false && $to !== false && $from > $to) {
                return ['error' => '"date_from" must be less than or equal to "date_to".'];
            }
        }

        return $data;
    }

    /**
     * Safely clamp a `limit` query parameter.
     */
    private function validatedLimit(Request $request, int $default = 5, int $max = 25): int
    {
        $raw = $request->query('limit', $default);
        if (!is_numeric($raw)) {
            return $default;
        }
        return (int) min(max((int) $raw, 1), $max);
    }

    /**
     * Apply `whereNull('deleted_at')` only if the column exists.
     */
    private function excludeDeleted($query, string $table)
    {
        if (Schema::hasColumn($table, 'deleted_at')) {
            $query->whereNull("{$table}.deleted_at");
        }
        return $query;
    }

    /**
     * Apply company / branch filters if the columns exist.
     */
    private function applyCompanyBranch($query, Request $request, string $table): void
    {
        $companyId = $request->query('company_id');
        $branchId  = $request->query('branch_id');

        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            $companyId ? (int) $companyId : null,
            $branchId ? (int) $branchId : null
        );

        if ($scopedCompanyId && Schema::hasColumn($table, 'company_id')) {
            $query->where("{$table}.company_id", $scopedCompanyId);
        }
        if ($scopedBranchId && Schema::hasColumn($table, 'branch_id')) {
            $query->where("{$table}.branch_id", $scopedBranchId);
        }
    }

    /**
     * Apply a date range to the given column.
     */
    private function applyDateRange($query, Request $request, string $table, ?string $column = null): void
    {
        $from = $request->query('date_from') ?: $request->query('from');
        $to   = $request->query('date_to') ?: $request->query('to');

        if (!$from && !$to && !$request->filled('period')) {
            $fyParam = $request->query('financial_year') ?: ($request->query('fy') ?: $request->header('X-Financial-Year'));
            if ($fyParam && strtolower(trim((string) $fyParam)) !== 'all' && strtolower(trim((string) $fyParam)) !== 'all time') {
                $fyRange = \App\Services\FinancialYearService::getFinancialYearRange($fyParam);
                if (!$fyRange['is_all']) {
                    $from = $fyRange['start_date'];
                    $to   = $fyRange['end_date'];
                }
            }
        }

        if (!$from && !$to && $request->filled('period')) {
            $period = $request->query('period');
            $now = now();
            switch ($period) {
                case 'today':
                    $from = $now->toDateString();
                    $to   = $now->toDateString();
                    break;
                case 'yesterday':
                    $from = $now->copy()->subDay()->toDateString();
                    $to   = $now->copy()->subDay()->toDateString();
                    break;
                case 'this_week':
                    $from = $now->copy()->startOfWeek()->toDateString();
                    $to   = $now->copy()->endOfWeek()->toDateString();
                    break;
                case '7d':
                    $from = $now->copy()->subDays(6)->toDateString();
                    $to   = $now->toDateString();
                    break;
                case '30d':
                    $from = $now->copy()->subDays(29)->toDateString();
                    $to   = $now->toDateString();
                    break;
                case '90d':
                    $from = $now->copy()->subDays(89)->toDateString();
                    $to   = $now->toDateString();
                    break;
                case 'this_month':
                    $from = $now->copy()->startOfMonth()->toDateString();
                    $to   = $now->copy()->endOfMonth()->toDateString();
                    break;
                case 'last_month':
                    $from = $now->copy()->subMonth()->startOfMonth()->toDateString();
                    $to   = $now->copy()->subMonth()->endOfMonth()->toDateString();
                    break;
                case 'this_quarter':
                    $from = $now->copy()->startOfQuarter()->toDateString();
                    $to   = $now->copy()->endOfQuarter()->toDateString();
                    break;
                case 'this_financial_year':
                case 'this_year':
                    $year = $now->month >= 4 ? $now->year : $now->year - 1;
                    $from = "{$year}-04-01";
                    $to   = ($year + 1) . "-03-31";
                    break;
                case 'last_financial_year':
                case 'last_year':
                    $year = ($now->month >= 4 ? $now->year : $now->year - 1) - 1;
                    $from = "{$year}-04-01";
                    $to   = ($year + 1) . "-03-31";
                    break;
                case 'all':
                    return;
            }
        }

        if (!$from && !$to) {
            return;
        }

        $col = $column;
        if ($col === null) {
            $col = Schema::hasColumn($table, 'invoice_date') ? 'invoice_date' : (Schema::hasColumn($table, 'purchase_date') ? 'purchase_date' : 'created_at');
        }

        if ($from) {
            $query->whereDate("{$table}.{$col}", '>=', $from);
        }
        if ($to) {
            $query->whereDate("{$table}.{$col}", '<=', $to);
        }
    }

    /*
    |--------------------------------------------------------------------------
    | Analytics (aggregate dashboard)
    |--------------------------------------------------------------------------
    */

    public function analytics(Request $request)
    {
        $validation = $this->validateCommonFilters($request);
        if (isset($validation['error'])) {
            return response()->json(['success' => false, 'message' => $validation['error']], 422);
        }

        $companyId = $request->filled('company_id') ? (int) $request->query('company_id') : null;
        $branchId  = $request->filled('branch_id') ? (int) $request->query('branch_id') : null;

        $salesQuery = Invoice::query();
        $this->excludeDeleted($salesQuery, 'invoices');
        $this->applyDateRange($salesQuery, $request, 'invoices');
        $this->applyCompanyBranch($salesQuery, $request, 'invoices');

        $purchaseQuery = null;
        if (Schema::hasTable('purchase_invoices')) {
            $purchaseQuery = PurchaseInvoice::query();
            $this->excludeDeleted($purchaseQuery, 'purchase_invoices');
            $this->applyDateRange($purchaseQuery, $request, 'purchase_invoices');
            $this->applyCompanyBranch($purchaseQuery, $request, 'purchase_invoices');
        }

        $totalSales    = (float) $salesQuery->sum('total_amount');
        $totalPurchase = $purchaseQuery ? (float) $purchaseQuery->sum('grand_total') : 0.0;
        $totalOrders   = (int) $salesQuery->count();

        // 1. Cost of Goods Sold from invoice line items
        $cogs = 0.0;
        if (Schema::hasTable('invoice_items') && Schema::hasTable('products')) {
            $cogsQuery = DB::table('invoice_items as ii')
                ->join('invoices as i', 'i.id', '=', 'ii.invoice_id')
                ->join('products as p', 'p.id', '=', 'ii.product_id')
                ->whereNull('i.deleted_at')
                ->whereNull('p.deleted_at')
                ->where('i.status', '!=', 'draft');
            $this->applyCompanyBranch($cogsQuery, $request, 'i');
            $this->applyDateRange($cogsQuery, $request, 'i');
            $cogs = (float) $cogsQuery->sum(DB::raw('COALESCE(p.purchase_price, 0) * ii.quantity'));
        }
        $grossProfit = $cogs > 0 ? max(0, $totalSales - $cogs) : max(0, $totalSales - $totalPurchase);

        // 2. Operating Expenses & Other Income
        $totalExpenses = 0.0;
        $expenseByCategory = [];
        $otherIncome = 0.0;
        if (Schema::hasTable('financial_entries')) {
            $expenseQ = DB::table('financial_entries')
                ->where('direction', 'expense')
                ->whereNull('deleted_at');
            $this->applyCompanyBranch($expenseQ, $request, 'financial_entries');
            $this->applyDateRange($expenseQ, $request, 'financial_entries', 'entry_date');
            $totalExpenses = (float) (clone $expenseQ)->sum('amount');
            $expenseByCategory = (clone $expenseQ)
                ->select('category', DB::raw('SUM(amount) as total'))
                ->groupBy('category')
                ->orderByDesc('total')
                ->get()
                ->map(fn ($r) => ['category' => $r->category ?: 'Uncategorized', 'amount' => (float) $r->total])
                ->values()
                ->all();

            $incomeQ = DB::table('financial_entries')
                ->where('direction', 'income')
                ->whereNull('deleted_at');
            $this->applyCompanyBranch($incomeQ, $request, 'financial_entries');
            $this->applyDateRange($incomeQ, $request, 'financial_entries', 'entry_date');
            $otherIncome = (float) $incomeQ->sum('amount');
        }

        $netProfit = max(0, $grossProfit + $otherIncome - $totalExpenses);
        $profitMargin = $totalSales > 0 ? ($grossProfit / $totalSales) * 100 : 0.0;
        $netMargin = $totalSales > 0 ? ($netProfit / $totalSales) * 100 : 0.0;

        // 3. Receivables (Customer Outstanding)
        $paidCols = array_values(array_intersect(['paid_amount', 'payment_amount', 'payment_received'], Schema::getColumnListing('invoices')));
        $paidExpr = match (count($paidCols)) {
            3 => 'COALESCE(' . $paidCols[0] . ', ' . $paidCols[1] . ', ' . $paidCols[2] . ', 0)',
            2 => 'COALESCE(' . $paidCols[0] . ', ' . $paidCols[1] . ', 0)',
            1 => 'COALESCE(' . $paidCols[0] . ', 0)',
            default => '0',
        };
        $recQ = Invoice::query()
            ->whereNull('deleted_at')
            ->whereNotIn('status', ['paid', 'cancelled', 'draft']);
        $this->applyCompanyBranch($recQ, $request, 'invoices');
        $this->applyDateRange($recQ, $request, 'invoices');
        $receivable = (float) (clone $recQ)
            ->whereRaw("COALESCE(total_amount, 0) > {$paidExpr}")
            ->sum(DB::raw("COALESCE(total_amount, 0) - {$paidExpr}"));

        $overdueReceivable = (float) (clone $recQ)
            ->whereNotNull('due_date')
            ->whereDate('due_date', '<', now()->toDateString())
            ->whereRaw("COALESCE(total_amount, 0) > {$paidExpr}")
            ->sum(DB::raw("COALESCE(total_amount, 0) - {$paidExpr}"));

        // 4. Payables (Supplier Outstanding)
        $payable = 0.0;
        $overduePayable = 0.0;
        if (Schema::hasTable('purchase_invoices')) {
            $purDueQ = PurchaseInvoice::query()
                ->whereNull('deleted_at')
                ->whereNotIn('status', ['paid', 'cancelled', 'draft']);
            $this->applyCompanyBranch($purDueQ, $request, 'purchase_invoices');
            $this->applyDateRange($purDueQ, $request, 'purchase_invoices');
            $payable = (float) (clone $purDueQ)
                ->whereRaw('COALESCE(grand_total, 0) > COALESCE(paid_amount, 0)')
                ->sum(DB::raw('COALESCE(grand_total, 0) - COALESCE(paid_amount, 0)'));

            $overduePayable = (float) (clone $purDueQ)
                ->whereNotNull('due_date')
                ->whereDate('due_date', '<', now()->toDateString())
                ->whereRaw('COALESCE(grand_total, 0) > COALESCE(paid_amount, 0)')
                ->sum(DB::raw('COALESCE(grand_total, 0) - COALESCE(paid_amount, 0)'));
        }

        // 5. Cash & Bank Movements
        $cashInflow = 0.0;
        $cashOutflow = 0.0;
        $cashBalance = 0.0;
        $bankBalance = 0.0;
        if (Schema::hasTable('payments')) {
            $payRangeQ = Payment::query()->whereNull('deleted_at');
            $this->applyCompanyBranch($payRangeQ, $request, 'payments');
            $this->applyDateRange($payRangeQ, $request, 'payments', 'transaction_date');

            $cashInflow = (float) (clone $payRangeQ)->where('payment_direction', 'inward')->sum('amount');
            $cashOutflow = (float) (clone $payRangeQ)->where('payment_direction', 'outward')->sum('amount');

            $allPayQ = Payment::query()->whereNull('deleted_at');
            $this->applyCompanyBranch($allPayQ, $request, 'payments');
            $inCash = (float) (clone $allPayQ)->where('payment_direction', 'inward')->whereRaw("LOWER(payment_method) IN ('cash', 'cash_payment')")->sum('amount');
            $outCash = (float) (clone $allPayQ)->where('payment_direction', 'outward')->whereRaw("LOWER(payment_method) IN ('cash', 'cash_payment')")->sum('amount');
            $cashBalance = max(0, $inCash - $outCash);

            $inBank = (float) (clone $allPayQ)->where('payment_direction', 'inward')->whereRaw("LOWER(payment_method) NOT IN ('cash', 'cash_payment')")->sum('amount');
            $outBank = (float) (clone $allPayQ)->where('payment_direction', 'outward')->whereRaw("LOWER(payment_method) NOT IN ('cash', 'cash_payment')")->sum('amount');
            $bankBalance = max(0, $inBank - $outBank);
        }
        $netCashFlow = $cashInflow - $cashOutflow;

        // 6. Customers, Products & Stock
        $customerQuery = Customer::query();
        $this->excludeDeleted($customerQuery, 'customers');
        $this->applyCompanyBranch($customerQuery, $request, 'customers');
        $totalCustomers = (int) $customerQuery->count();

        $productQuery = Product::query();
        $this->excludeDeleted($productQuery, 'products');
        $this->applyCompanyBranch($productQuery, $request, 'products');
        $totalProducts = (int) $productQuery->count();

        $stockQ = Product::query();
        $this->excludeDeleted($stockQ, 'products');
        $this->applyCompanyBranch($stockQ, $request, 'products');
        $stockQuantity = (int) (clone $stockQ)->sum('stock_quantity');
        $stockValue    = (float) (clone $stockQ)->sum(DB::raw('COALESCE(stock_quantity, 0) * COALESCE(purchase_price, 0)'));

        $lowStock = (int) (clone $stockQ)
            ->where('stock_quantity', '<=', DB::raw('COALESCE(reorder_level, 0)'))
            ->count();
        $outOfStock = (int) (clone $stockQ)
            ->where('stock_quantity', '<=', 0)
            ->count();

        // 7. Operational Alerts
        $alerts = [];
        if ($overdueReceivable > 0) {
            $alerts[] = [
                'type' => 'warning',
                'title' => 'Overdue Customer Receivables',
                'message' => '₹' . number_format($overdueReceivable, 2) . ' in customer payments are past due date.',
                'link' => '/reports/outstanding-sales',
            ];
        }
        if ($overduePayable > 0) {
            $alerts[] = [
                'type' => 'warning',
                'title' => 'Overdue Supplier Payables',
                'message' => '₹' . number_format($overduePayable, 2) . ' in supplier bills are past due date.',
                'link' => '/reports/outstanding-purchases',
            ];
        }
        if ($lowStock > 0) {
            $alerts[] = [
                'type' => 'danger',
                'title' => 'Low Stock Alert',
                'message' => "{$lowStock} product(s) at or below reorder level.",
                'link' => '/products',
            ];
        }

        return response()->json([
            'success' => true,
            'data' => [
                'overview' => [
                    'totalSales'        => $totalSales,
                    'totalPurchase'     => $totalPurchase,
                    'grossProfit'       => $grossProfit,
                    'netProfit'         => $netProfit,
                    'profitMargin'      => $profitMargin,
                    'netMargin'         => $netMargin,
                    'totalExpenses'     => $totalExpenses,
                    'otherIncome'       => $otherIncome,
                    'cashBalance'       => $cashBalance,
                    'bankBalance'       => $bankBalance,
                    'receivable'        => $receivable,
                    'payable'           => $payable,
                    'overdueReceivable' => $overdueReceivable,
                    'overduePayable'    => $overduePayable,
                    'stockValue'        => $stockValue,
                    'totalOrders'       => $totalOrders,
                    'totalCustomers'    => $totalCustomers,
                    'totalEmployees'    => (int) (Schema::hasTable('employees') ? DB::table('employees')->whereNull('deleted_at')->count() : 0),
                    'businessGrowth'    => 0,
                ],
                'sales' => [
                    'today'             => (float) (clone $salesQuery)->whereDate('created_at', now()->toDateString())->sum('total_amount'),
                    'monthly'           => $totalSales,
                    'growth'            => 0,
                    'target'            => 0,
                    'achievement'       => 0,
                    'byBranch'          => [],
                    'byEmployee'        => [],
                    'byProduct'         => [],
                    'byCategory'        => [],
                    'topProducts'       => [],
                    'topCustomers'      => [],
                    'averageOrderValue' => $totalOrders > 0 ? ($totalSales / $totalOrders) : 0,
                    'salesReturn'       => 0,
                    'discount'          => 0,
                    'profit'            => $netProfit,
                ],
                'inventory' => [
                    'totalStock'     => $stockQuantity,
                    'stockValue'     => $stockValue,
                    'lowStock'       => $lowStock,
                    'outOfStock'     => $outOfStock,
                    'overstock'      => 0,
                    'reservedStock'  => 0,
                    'damagedStock'   => 0,
                    'fastMovingStock'=> 0,
                    'slowMovingStock'=> 0,
                    'deadStock'      => 0,
                    'stockTurnover'  => 0,
                    'stockAging'     => 0,
                    'warehouseWise'  => [],
                ],
                'finance' => [
                    'cashInflow'        => $cashInflow,
                    'cashOutflow'       => $cashOutflow,
                    'netCashFlow'       => $netCashFlow,
                    'cashBalance'       => $cashBalance,
                    'bankBalance'       => $bankBalance,
                    'receivable'        => $receivable,
                    'payable'           => $payable,
                    'overdueReceivable' => $overdueReceivable,
                    'overduePayable'    => $overduePayable,
                    'expense'           => $totalExpenses,
                    'expenseByCategory' => $expenseByCategory,
                    'profitAndLoss'     => [
                        'revenue'      => $totalSales,
                        'cogs'         => $cogs,
                        'gross_profit' => $grossProfit,
                        'expenses'     => $totalExpenses,
                        'other_income' => $otherIncome,
                        'net'          => $netProfit,
                    ],
                ],
                'customers' => [
                    'totalCustomers'      => $totalCustomers,
                    'newCustomers'        => 0,
                    'activeCustomers'     => $totalCustomers,
                    'inactiveCustomers'   => 0,
                    'returningCustomers'  => 0,
                    'customerGrowth'      => 0,
                    'purchaseTrend'       => [],
                    'topCustomers'        => [],
                    'outstanding'         => $receivable,
                    'lifetimeValue'       => 'Calculated from ledger',
                ],
                'products' => [
                    'totalProducts'         => $totalProducts,
                    'bestSellingProducts'   => [],
                    'slowMovingProducts'    => [],
                    'nonMovingProducts'     => [],
                    'highestProfitProducts' => [],
                    'lowestProfitProducts'  => [],
                    'productSales'          => [],
                    'productProfit'         => [],
                    'productMargin'         => [],
                    'productReturnRate'     => [],
                ],
                'alerts' => $alerts,
                'ai' => [
                    'status'   => 'AI insights active',
                    'insights' => [],
                ],
            ],
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | Profit Summary
    |--------------------------------------------------------------------------
    */

    public function profitSummary(Request $request)
    {
        $validation = $this->validateCommonFilters($request);
        if (isset($validation['error'])) {
            return response()->json(['success' => false, 'message' => $validation['error']], 422);
        }

        $base = DB::table('invoice_items as ii')
            ->join('products as p', 'p.id', '=', 'ii.product_id')
            ->join('invoices as i', 'i.id', '=', 'ii.invoice_id')
            ->whereNull('i.deleted_at')
            ->whereNull('p.deleted_at')
            ->where('i.status', '!=', 'draft');

        if ($cid = $request->query('company_id')) {
            if (Schema::hasColumn('invoices', 'company_id')) {
                $base->where('i.company_id', (int) $cid);
            }
        }
        if ($bid = $request->query('branch_id')) {
            if (Schema::hasColumn('invoices', 'branch_id')) {
                $base->where('i.branch_id', (int) $bid);
            }
        }
        if ($from = $request->query('date_from')) {
            $base->whereDate('i.invoice_date', '>=', $from);
        }
        if ($to = $request->query('date_to')) {
            $base->whereDate('i.invoice_date', '<=', $to);
        }

        $totalProfit = (clone $base)
            ->sum(DB::raw('(ii.unit_price - COALESCE(p.purchase_price, 0)) * ii.quantity'));

        $monthlyRaw = (clone $base)
            ->whereYear('i.invoice_date', now()->year)
            ->select(
                DB::raw("DATE_FORMAT(i.invoice_date, '%b') as month"),
                DB::raw('SUM((ii.unit_price - COALESCE(p.purchase_price, 0)) * ii.quantity) as profit')
            )
            ->groupBy(DB::raw("YEAR(i.invoice_date), MONTH(i.invoice_date), DATE_FORMAT(i.invoice_date, '%b')"))
            ->orderBy(DB::raw("YEAR(i.invoice_date), MONTH(i.invoice_date)"))
            ->get();

        $monthlyProfitMap = $monthlyRaw->pluck('profit', 'month')->toArray();
        $allMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        $monthlyProfit = collect($allMonths)->map(fn ($month) => [
            'month'  => $month,
            'profit' => (float) ($monthlyProfitMap[$month] ?? 0),
        ])->values()->all();

        return response()->json([
            'success' => true,
            'data' => [
                'total_profit'   => (float) $totalProfit,
                'monthly_profit' => $monthlyProfit,
            ],
        ]);
    }

    public function profit(Request $request)
    {
        return $this->profitSummary($request);
    }

    /*
    |--------------------------------------------------------------------------
    | New vs Existing Customers
    |--------------------------------------------------------------------------
    */

    public function newVsExistingCustomers(Request $request)
    {
        $validation = $this->validateCommonFilters($request);
        if (isset($validation['error'])) {
            return response()->json(['success' => false, 'message' => $validation['error']], 422);
        }

        try {
            $newCustomerThreshold = now()->subDays(30);

            $base = DB::table('invoices as i')
                ->join('customers as c', 'i.customer_id', '=', 'c.id')
                ->whereNull('i.deleted_at')
                ->whereNull('c.deleted_at')
                ->where('i.status', '!=', 'draft');

            if ($cid = $request->query('company_id')) {
                if (Schema::hasColumn('invoices', 'company_id')) {
                    $base->where('i.company_id', (int) $cid);
                }
            }
            if ($bid = $request->query('branch_id')) {
                if (Schema::hasColumn('invoices', 'branch_id')) {
                    $base->where('i.branch_id', (int) $bid);
                }
            }

            // Aggregate per customer in DB
            $rows = (clone $base)
                ->select(
                    'c.id as customer_id',
                    'c.name as customer_name',
                    'c.created_at as customer_created_at',
                    DB::raw('SUM(i.total_amount) as total_sales'),
                    DB::raw('COUNT(i.id) as invoice_count')
                )
                ->groupBy('c.id', 'c.name', 'c.created_at')
                ->get();

            $newCustomers      = [];
            $existingCustomers = [];

            foreach ($rows as $row) {
                $isNew = $row->customer_created_at && strtotime($row->customer_created_at) >= $newCustomerThreshold->timestamp;
                $item  = [
                    'customer_id'   => (int) $row->customer_id,
                    'customer_name' => $row->customer_name,
                    'total_sales'   => (float) $row->total_sales,
                    'invoice_count' => (int) $row->invoice_count,
                ];
                if ($isNew) $newCustomers[] = $item;
                else        $existingCustomers[] = $item;
            }

            $newTotal      = array_sum(array_column($newCustomers, 'total_sales'));
            $existingTotal = array_sum(array_column($existingCustomers, 'total_sales'));
            $totalSales    = $newTotal + $existingTotal;

            $newCount      = count($newCustomers);
            $existingCount = count($existingCustomers);
            $totalCount    = $newCount + $existingCount;

            usort($newCustomers,      fn ($a, $b) => $b['total_sales'] <=> $a['total_sales']);
            usort($existingCustomers, fn ($a, $b) => $b['total_sales'] <=> $a['total_sales']);

            return response()->json([
                'success' => true,
                'data' => [
                    'new_customers' => [
                        'count'            => $newCount,
                        'total_sales'      => $newTotal,
                        'percentage'       => $totalCount > 0 ? round(($newCount / $totalCount) * 100, 2) : 0,
                        'sales_percentage' => $totalSales > 0 ? round(($newTotal / $totalSales) * 100, 2) : 0,
                        'customers'        => $newCustomers,
                    ],
                    'existing_customers' => [
                        'count'            => $existingCount,
                        'total_sales'      => $existingTotal,
                        'percentage'       => $totalCount > 0 ? round(($existingCount / $totalCount) * 100, 2) : 0,
                        'sales_percentage' => $totalSales > 0 ? round(($existingTotal / $totalSales) * 100, 2) : 0,
                        'customers'        => $existingCustomers,
                    ],
                    'summary' => [
                        'total_customers'        => $totalCount,
                        'total_sales'            => $totalSales,
                        'new_customer_sales'     => $newTotal,
                        'existing_customer_sales'=> $existingTotal,
                    ],
                ],
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to fetch new vs existing customer data',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    /*
    |--------------------------------------------------------------------------
    | Payment Summary — FIXED: outward now uses payments table
    |--------------------------------------------------------------------------
    */

    public function paymentSummary(Request $request)
    {
        $validation = $this->validateCommonFilters($request);
        if (isset($validation['error'])) {
            return response()->json(['success' => false, 'message' => $validation['error']], 422);
        }

        try {
            if (!Schema::hasTable('payments')) {
                return response()->json([
                    'success' => true,
                    'data' => [
                        'inward'  => ['total' => 0, 'online' => 0, 'cash' => 0],
                        'outward' => ['total' => 0, 'online' => 0, 'cash' => 0],
                    ],
                ]);
            }

            $hasDirection = Schema::hasColumn('payments', 'payment_direction');
            $hasMethod    = Schema::hasColumn('payments', 'payment_method');

            $build = function (string $direction) use ($request, $hasDirection, $hasMethod) {
                if (!$hasDirection && $direction === 'outward') {
                    // Without a direction column we cannot reliably classify outward
                    return ['total' => 0.0, 'online' => 0.0, 'cash' => 0.0];
                }

                $q = Payment::query();
                $this->excludeDeleted($q, 'payments');

                if ($hasDirection) {
                    $q->where('payment_direction', $direction);
                }

                if (Schema::hasColumn('payments', 'transaction_date')) {
                    if ($from = $request->query('date_from')) {
                        $q->whereDate('transaction_date', '>=', $from);
                    }
                    if ($to = $request->query('date_to')) {
                        $q->whereDate('transaction_date', '<=', $to);
                    }
                }

                $this->applyCompanyBranch($q, $request, 'payments');

                $cashExpr = $hasMethod
                    ? "COALESCE(SUM(CASE WHEN LOWER(payment_method) IN ('cash','cash_payment') THEN amount ELSE 0 END),0)"
                    : "0";
                $onlineExpr = $hasMethod
                    ? "COALESCE(SUM(CASE WHEN LOWER(payment_method) NOT IN ('cash','cash_payment') THEN amount ELSE 0 END),0)"
                    : "COALESCE(SUM(amount),0)";

                $row = $q->selectRaw(
                    "COALESCE(SUM(amount),0) as total, {$cashExpr} as cash, {$onlineExpr} as online"
                )->first();

                return [
                    'total'  => (float) ($row->total ?? 0),
                    'online' => (float) ($row->online ?? 0),
                    'cash'   => (float) ($row->cash ?? 0),
                ];
            };

            return response()->json([
                'success' => true,
                'data' => [
                    'inward'  => $build('inward'),
                    'outward' => $build('outward'),
                ],
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to fetch payment summary',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    /*
    |--------------------------------------------------------------------------
    | Inventory Summary — FIXED: query-builder mutation bug
    |--------------------------------------------------------------------------
    */

    public function inventorySummary(Request $request)
    {
        $validation = $this->validateCommonFilters($request);
        if (isset($validation['error'])) {
            return response()->json(['success' => false, 'message' => $validation['error']], 422);
        }

        try {
            $base = Product::query();
            $this->excludeDeleted($base, 'products');
            $this->applyCompanyBranch($base, $request, 'products');

            $totalProducts = (int) (clone $base)->count();
            $totalQuantity = (int) (clone $base)->sum('stock_quantity');
            $inStock       = (int) (clone $base)->where('stock_quantity', '>', 0)->count();
            $lowStock      = (int) (clone $base)
                ->where('stock_quantity', '>', 0)
                ->where('stock_quantity', '<=', DB::raw('COALESCE(reorder_level, 0)'))
                ->count();
            $zeroStock     = (int) (clone $base)->where('stock_quantity', 0)->count();
            $negativeStock = (int) (clone $base)->where('stock_quantity', '<', 0)->count();

            return response()->json([
                'success' => true,
                'data' => [
                    'totalProducts' => $totalProducts,
                    'totalQuantity' => $totalQuantity,
                    'inStock'       => $inStock,
                    'lowStock'      => $lowStock,
                    'zeroStock'     => $zeroStock,
                    'negativeStock' => $negativeStock,
                ],
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to fetch inventory summary',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    /*
    |--------------------------------------------------------------------------
    | Invoice Count / Amount Summary
    |--------------------------------------------------------------------------
    */

    public function invoiceCountSummary(Request $request)
    {
        $validation = $this->validateCommonFilters($request);
        if (isset($validation['error'])) {
            return response()->json(['success' => false, 'message' => $validation['error']], 422);
        }

        try {
            $q = Invoice::query();
            $this->excludeDeleted($q, 'invoices');
            $this->applyCompanyBranch($q, $request, 'invoices');

            $sale = (int) $q->count();

            $purchase = 0;
            if (Schema::hasTable('purchase_invoices')) {
                $p = PurchaseInvoice::query();
                $this->excludeDeleted($p, 'purchase_invoices');
                $this->applyCompanyBranch($p, $request, 'purchase_invoices');
                $purchase = (int) $p->count();
            }

            return response()->json([
                'success' => true,
                'data' => ['sale' => $sale, 'purchase' => $purchase],
            ]);
        } catch (\Exception $e) {
            return response()->json(['success' => false, 'message' => 'Failed to fetch invoice count summary'], 500);
        }
    }

    public function invoiceAmountSummary(Request $request)
    {
        $validation = $this->validateCommonFilters($request);
        if (isset($validation['error'])) {
            return response()->json(['success' => false, 'message' => $validation['error']], 422);
        }

        try {
            $q = Invoice::query();
            $this->excludeDeleted($q, 'invoices');
            $this->applyCompanyBranch($q, $request, 'invoices');
            $sale = (float) $q->sum('total_amount');

            $purchase = 0.0;
            if (Schema::hasTable('purchase_invoices')) {
                $p = PurchaseInvoice::query();
                $this->excludeDeleted($p, 'purchase_invoices');
                $this->applyCompanyBranch($p, $request, 'purchase_invoices');
                $purchase = (float) $p->sum('grand_total');
            }

            return response()->json([
                'success' => true,
                'data' => ['sale' => $sale, 'purchase' => $purchase],
            ]);
        } catch (\Exception $e) {
            return response()->json(['success' => false, 'message' => 'Failed to fetch invoice amount summary'], 500);
        }
    }

    /*
    |--------------------------------------------------------------------------
    | Products
    |--------------------------------------------------------------------------
    */

    public function topSellingProducts(Request $request)
    {
        $validation = $this->validateCommonFilters($request);
        if (isset($validation['error'])) {
            return response()->json(['success' => false, 'message' => $validation['error']], 422);
        }

        $limit = $this->validatedLimit($request, 5, 25);

        $q = InvoiceItem::query()
            ->join('products', 'invoice_items.product_id', '=', 'products.id')
            ->join('invoices', 'invoice_items.invoice_id', '=', 'invoices.id')
            ->whereNull('products.deleted_at')
            ->whereNull('invoices.deleted_at')
            ->whereNotIn('invoices.status', ['draft', 'cancelled', 'void'])
            ->select('products.name as product_name', DB::raw('SUM(invoice_items.quantity) as total_qty'))
            ->groupBy('products.id', 'products.name')
            ->orderByDesc('total_qty')
            ->limit($limit);

        $this->applyCompanyBranch($q, $request, 'invoices');
        $this->applyDateRange($q, $request, 'invoices');

        $items = $q->get();

        return response()->json([
            'success' => true,
            'data' => $items->map(fn ($item) => [
                'product_name' => $item->product_name,
                'total_qty'    => (int) ($item->total_qty ?? 0),
            ]),
        ]);
    }

    public function leastSellingProducts(Request $request)
    {
        $validation = $this->validateCommonFilters($request);
        if (isset($validation['error'])) {
            return response()->json(['success' => false, 'message' => $validation['error']], 422);
        }

        $limit = $this->validatedLimit($request, 5, 25);

        $q = InvoiceItem::query()
            ->join('products', 'invoice_items.product_id', '=', 'products.id')
            ->join('invoices', 'invoice_items.invoice_id', '=', 'invoices.id')
            ->whereNull('products.deleted_at')
            ->whereNull('invoices.deleted_at')
            ->whereNotIn('invoices.status', ['draft', 'cancelled', 'void'])
            ->select('products.name as product_name', DB::raw('SUM(invoice_items.quantity) as total_qty'))
            ->groupBy('products.id', 'products.name')
            ->orderBy('total_qty', 'asc')
            ->limit($limit);

        $this->applyCompanyBranch($q, $request, 'invoices');

        $items = $q->get();

        return response()->json([
            'success' => true,
            'data' => $items->map(fn ($item) => [
                'product_name' => $item->product_name,
                'total_qty'    => (int) ($item->total_qty ?? 0),
            ]),
        ]);
    }

    public function lowStockProducts(Request $request)
    {
        $validation = $this->validateCommonFilters($request);
        if (isset($validation['error'])) {
            return response()->json(['success' => false, 'message' => $validation['error']], 422);
        }

        $limit = $this->validatedLimit($request, 10, 50);

        $q = Product::query();
        $this->excludeDeleted($q, 'products');
        $this->applyCompanyBranch($q, $request, 'products');

        $items = $q
            ->select('name as product_name', 'stock_quantity as qty')
            ->where(function ($query) {
                $query->where('stock_quantity', '<=', DB::raw('COALESCE(reorder_level, 0)'))
                      ->orWhere('stock_quantity', '<=', 10);
            })
            ->orderBy('stock_quantity', 'asc')
            ->limit($limit)
            ->get();

        return response()->json([
            'success' => true,
            'data' => $items->map(fn ($item) => [
                'product_name' => $item->product_name,
                'qty'          => (int) ($item->qty ?? 0),
            ]),
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | Top Customers / Vendors
    |--------------------------------------------------------------------------
    */

    public function topCustomers(Request $request)
    {
        $validation = $this->validateCommonFilters($request);
        if (isset($validation['error'])) {
            return response()->json(['success' => false, 'message' => $validation['error']], 422);
        }

        $limit = $this->validatedLimit($request, 5, 25);

        $hasPaidAmount = Schema::hasColumn('invoices', 'paid_amount');
        $hasPaymentReceived = Schema::hasColumn('invoices', 'payment_received');
        $paidExpr = $hasPaidAmount && $hasPaymentReceived
            ? 'SUM(COALESCE(invoices.paid_amount, invoices.payment_received, 0))'
            : ($hasPaidAmount ? 'SUM(COALESCE(invoices.paid_amount, 0))' : ($hasPaymentReceived ? 'SUM(COALESCE(invoices.payment_received, 0))' : '0'));

        $q = Invoice::query()
            ->leftJoin('customers', 'invoices.customer_id', '=', 'customers.id')
            ->whereNull('invoices.deleted_at')
            ->where(function ($w) {
                $w->whereNull('customers.deleted_at')
                  ->orWhereNull('invoices.customer_id');
            })
            ->whereNotIn('invoices.status', ['draft', 'cancelled', 'void'])
            ->select(
                DB::raw('COALESCE(customers.id, 0) as id'),
                DB::raw("COALESCE(customers.name, invoices.customer_name, 'Walk-in Customer') as name"),
                DB::raw("COALESCE(customers.type, 'customer') as type"),
                DB::raw("COALESCE(customers.email, '') as email"),
                DB::raw("COALESCE(customers.contact_no, '') as contact_no"),
                DB::raw('COUNT(invoices.id) as invoice_count'),
                DB::raw('SUM(invoices.total_amount) as amount'),
                DB::raw("{$paidExpr} as total_paid")
            )
            ->groupBy(
                DB::raw('COALESCE(customers.id, 0)'),
                DB::raw("COALESCE(customers.name, invoices.customer_name, 'Walk-in Customer')"),
                DB::raw("COALESCE(customers.type, 'customer')"),
                DB::raw("COALESCE(customers.email, '')"),
                DB::raw("COALESCE(customers.contact_no, '')")
            )
            ->orderByDesc('amount')
            ->limit($limit);

        $this->applyCompanyBranch($q, $request, 'invoices');
        $this->applyDateRange($q, $request, 'invoices');

        $items = $q->get();
        $totalTopAmount = (float) $items->sum('amount');

        $customerIds = $items->pluck('id')->filter(fn ($id) => (int) $id > 0)->all();
        $outstandingMap = [];
        if (!empty($customerIds)) {
            $customerRecords = Customer::whereIn('id', $customerIds)->get();
            $outstandingMap = CustomerBalanceService::computeOutstandingMap($customerRecords);
        }

        return response()->json([
            'success' => true,
            'data' => $items->map(function ($item, $idx) use ($totalTopAmount, $outstandingMap) {
                $cid = (int) $item->id;
                // If customer is registered in system, use their exact real ledger outstanding balance.
                // For walk-in customer (cid = 0), use uncollected invoice balance.
                $outstanding = $cid > 0
                    ? max(0.0, (float) ($outstandingMap[$cid] ?? 0.0))
                    : max(0.0, (float) (($item->amount ?? 0) - ($item->total_paid ?? 0)));

                return [
                    'id'            => $cid,
                    'rank'          => $idx + 1,
                    'name'          => $item->name,
                    'type'          => $item->type,
                    'email'         => $item->email,
                    'contact_no'    => $item->contact_no,
                    'invoice_count' => (int) $item->invoice_count,
                    'amount'        => (float) ($item->amount ?? 0),
                    'total_paid'    => (float) ($item->total_paid ?? 0),
                    'outstanding'   => $outstanding,
                    'percentage'    => $totalTopAmount > 0 ? round(((float) ($item->amount ?? 0) / $totalTopAmount) * 100, 1) : 0,
                ];
            }),
        ]);
    }

    public function topVendors(Request $request)
    {
        $validation = $this->validateCommonFilters($request);
        if (isset($validation['error'])) {
            return response()->json(['success' => false, 'message' => $validation['error']], 422);
        }

        if (!Schema::hasTable('purchase_invoices') || !Schema::hasTable('suppliers')) {
            return response()->json(['success' => true, 'data' => []]);
        }

        $limit = $this->validatedLimit($request, 5, 25);

        $q = PurchaseInvoice::query()
            ->leftJoin('suppliers', 'purchase_invoices.supplier_id', '=', 'suppliers.id')
            ->whereNull('purchase_invoices.deleted_at')
            ->where(function ($w) {
                $w->whereNull('suppliers.deleted_at')
                  ->orWhereNull('purchase_invoices.supplier_id');
            })
            ->whereNotIn('purchase_invoices.status', ['draft', 'cancelled', 'void'])
            ->select(
                DB::raw('COALESCE(suppliers.id, 0) as id'),
                DB::raw("COALESCE(suppliers.name, 'General Supplier') as name"),
                DB::raw('COUNT(purchase_invoices.id) as invoice_count'),
                DB::raw('SUM(purchase_invoices.grand_total) as amount')
            )
            ->groupBy(
                DB::raw('COALESCE(suppliers.id, 0)'),
                DB::raw("COALESCE(suppliers.name, 'General Supplier')")
            )
            ->orderByDesc('amount')
            ->limit($limit);

        $this->applyCompanyBranch($q, $request, 'purchase_invoices');
        $this->applyDateRange($q, $request, 'purchase_invoices');

        $items = $q->get();
        $totalTopAmount = (float) $items->sum('amount');

        return response()->json([
            'success' => true,
            'data' => $items->map(fn ($item, $idx) => [
                'id'            => (int) $item->id,
                'rank'          => $idx + 1,
                'name'          => $item->name,
                'invoice_count' => (int) $item->invoice_count,
                'amount'        => (float) ($item->amount ?? 0),
                'percentage'    => $totalTopAmount > 0 ? round(((float) ($item->amount ?? 0) / $totalTopAmount) * 100, 1) : 0,
            ]),
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | Purchase Due Invoices
    |--------------------------------------------------------------------------
    */

    public function purchaseDueInvoices(Request $request)
    {
        $validation = $this->validateCommonFilters($request);
        if (isset($validation['error'])) {
            return response()->json(['success' => false, 'message' => $validation['error']], 422);
        }

        if (!Schema::hasTable('purchase_invoices')) {
            return response()->json(['success' => true, 'data' => []]);
        }

        $q = PurchaseInvoice::query()
            ->with(['supplier', 'company'])
            ->whereNull('deleted_at')
            ->where('status', '!=', 'paid')
            ->orderBy('due_date');

        $this->applyCompanyBranch($q, $request, 'purchase_invoices');

        $items = $q->get();

        return response()->json([
            'success' => true,
            'data' => $items->map(function ($invoice) {
                return [
                    'invoice_no'        => $invoice->invoice_number ?? $invoice->purchase_number ?? $invoice->bill_number ?? 'N/A',
                    'company_name'      => $invoice->company?->name ?? 'N/A',
                    'name'              => $invoice->supplier?->name ?? 'N/A',
                    'phone'             => $invoice->supplier?->phone ?? '',
                    'due_date'          => $invoice->due_date ? $invoice->due_date->toDateTimeString() : null,
                    'due_from'          => 'Supplier',
                    'remaining_payment' => max(0, (float) ($invoice->grand_total ?? 0) - (float) ($invoice->paid_amount ?? 0)),
                ];
            }),
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | Login Activity (stub)
    |--------------------------------------------------------------------------
    */

    public function loginActivity()
    {
        $logs = [];
        if (Schema::hasTable('audit_logs')) {
            $logs = DB::table('audit_logs')
                ->where(function ($q) {
                    $q->where('module', 'auth')
                      ->orWhere('action', 'like', '%login%');
                })
                ->orderByDesc('created_at')
                ->limit(10)
                ->get()
                ->map(fn ($l) => [
                    'id'         => $l->id,
                    'user_name'  => $l->user_name ?? 'User',
                    'user_email' => $l->user_email ?? '',
                    'action'     => $l->action ?? 'login',
                    'status'     => $l->status ?? 'success',
                    'ip_address' => $l->ip_address ?? '',
                    'created_at' => $l->created_at,
                ]);
        }
        return response()->json(['success' => true, 'data' => $logs]);
    }

    /*
    |--------------------------------------------------------------------------
    | Business Health
    |--------------------------------------------------------------------------
    */

    public function businessHealth(Request $request)
    {
        $now = now();
        $periodEnd   = $now->copy();
        $periodStart = $now->copy()->subDays(30);
        $prevStart   = $now->copy()->subDays(60);
        $prevEnd     = $now->copy()->subDays(31);

        $currentSales = (float) Invoice::query()
            ->whereNull('deleted_at')
            ->whereBetween('created_at', [$periodStart, $periodEnd])
            ->sum('total_amount');

        $previousSales = (float) Invoice::query()
            ->whereNull('deleted_at')
            ->whereBetween('created_at', [$prevStart, $prevEnd])
            ->sum('total_amount');

        $salesGrowth = null;
        if ($previousSales > 0) {
            $salesGrowth = (($currentSales - $previousSales) / $previousSales) * 100;
        } elseif ($currentSales > 0) {
            $salesGrowth = 100.0;
        }

        $lowStockCount = (int) Product::query()
            ->whereNull('deleted_at')
            ->where('stock_quantity', '<=', DB::raw('COALESCE(reorder_level, 0)'))
            ->count();

        $totalProducts = (int) Product::query()->whereNull('deleted_at')->count();

        $receivable = (float) Invoice::query()
            ->whereNull('deleted_at')
            ->where('status', '!=', 'paid')
            ->sum('total_amount');

        $paymentsIn30 = 0.0;
        if (Schema::hasTable('payments') && Schema::hasColumn('payments', 'transaction_date')) {
            $payQ = Payment::query()->whereBetween('transaction_date', [$periodStart, $periodEnd]);
            $this->excludeDeleted($payQ, 'payments');
            $paymentsIn30 = (float) $payQ->sum('amount');
        }

        $breakdown = [];

        if ($salesGrowth === null) {
            $breakdown[] = ['label' => 'Sales Health', 'score' => 0];
        } else {
            $breakdown[] = ['label' => 'Sales Health', 'score' => (int) max(0, min(100, round(50 + ($salesGrowth / 2))))];
        }

        $purchaseSum = 0.0;
        if (Schema::hasTable('purchase_invoices')) {
            $pq = PurchaseInvoice::query()
                ->whereNull('deleted_at')
                ->whereBetween('created_at', [$periodStart, $periodEnd]);
            $purchaseSum = (float) $pq->sum('grand_total');
        }

        $profit = max(0, $currentSales - $purchaseSum);
        $profitScore = $currentSales > 0
            ? (int) max(0, min(100, round(($profit / max(1, $currentSales)) * 100)))
            : 0;
        $breakdown[] = ['label' => 'Profit Health', 'score' => $profitScore];

        $breakdown[] = ['label' => 'Cash Flow', 'score' => $paymentsIn30 > 0 ? 80 : 20];

        $inventoryScore = $totalProducts > 0
            ? (int) max(0, min(100, round((1 - ($lowStockCount / max(1, $totalProducts))) * 100)))
            : 0;
        $breakdown[] = ['label' => 'Inventory', 'score' => $inventoryScore];

        $newCustomersCurrent = (int) Customer::query()
            ->whereNull('deleted_at')
            ->whereBetween('created_at', [$periodStart, $periodEnd])
            ->count();
        $newCustomersPrev = (int) Customer::query()
            ->whereNull('deleted_at')
            ->whereBetween('created_at', [$prevStart, $prevEnd])
            ->count();

        $custGrowth = $newCustomersPrev > 0
            ? (($newCustomersCurrent - $newCustomersPrev) / $newCustomersPrev) * 100
            : ($newCustomersCurrent > 0 ? 100 : 0);
        $breakdown[] = ['label' => 'Customer Health', 'score' => (int) max(0, min(100, round(50 + ($custGrowth / 2))))];

        $receivableScore = $receivable > 0
            ? (int) max(0, min(100, round(100 - ($receivable / max(1, $currentSales + $receivable)) * 100)))
            : 100;
        $breakdown[] = ['label' => 'Receivables', 'score' => $receivableScore];

        $employees = 0;
        if (Schema::hasTable('employees')) {
            $eq = DB::table('employees');
            if (Schema::hasColumn('employees', 'deleted_at')) {
                $eq->whereNull('deleted_at');
            }
            $employees = (int) $eq->count();
        }
        $breakdown[] = ['label' => 'Operations', 'score' => $employees > 0 ? 100 : 0];

        $scores  = array_filter(array_map(fn ($b) => is_numeric($b['score']) ? $b['score'] : null, $breakdown));
        $overall = count($scores) ? round(array_sum($scores) / count($scores)) : 0;

        return response()->json([
            'success' => true,
            'data' => ['overall' => (int) $overall, 'breakdown' => $breakdown],
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | Forecast
    |--------------------------------------------------------------------------
    */

    public function forecast(Request $request)
    {
        $now = now();
        $ranges = [
            'today'      => [$now->copy()->startOfDay(), $now->copy()->endOfDay()],
            'sevenDays'  => [$now->copy()->subDays(6)->startOfDay(), $now->copy()->endOfDay()],
            'thirtyDays' => [$now->copy()->subDays(29)->startOfDay(), $now->copy()->endOfDay()],
            'ninetyDays' => [$now->copy()->subDays(89)->startOfDay(), $now->copy()->endOfDay()],
        ];

        $build = function (string $model, string $field, string $table) use ($ranges) {
            $out = [];
            foreach ($ranges as $key => $range) {
                $q = $model::query()->whereBetween('created_at', $range);
                $this->excludeDeleted($q, $table);
                $out[$key] = (float) $q->sum($field);
            }
            return $out;
        };

        $sales = $build(Invoice::class, 'total_amount', 'invoices');
        $purchase = Schema::hasTable('purchase_invoices')
            ? $build(PurchaseInvoice::class, 'grand_total', 'purchase_invoices')
            : ['today' => 0, 'sevenDays' => 0, 'thirtyDays' => 0, 'ninetyDays' => 0];

        $profit = [
            'today'      => $sales['today'] - ($purchase['today'] ?? 0),
            'sevenDays'  => $sales['sevenDays'] - ($purchase['sevenDays'] ?? 0),
            'thirtyDays' => $sales['thirtyDays'] - ($purchase['thirtyDays'] ?? 0),
            'ninetyDays' => $sales['ninetyDays'] - ($purchase['ninetyDays'] ?? 0),
        ];

        $cashFlow = [];
        foreach ($ranges as $k => $rng) {
            $q = Payment::query()->whereBetween('transaction_date', $rng);
            $this->excludeDeleted($q, 'payments');
            $cashFlow[$k] = (float) $q->sum('amount');
        }

        $stockDemand = [];
        foreach ($ranges as $k => $rng) {
            $q = InvoiceItem::query()->whereBetween('created_at', $rng);
            $stockDemand[$k] = (int) $q->sum('quantity');
        }

        return response()->json([
            'success' => true,
            'data' => [
                'sales'       => ['label' => 'Sales', 'today' => $sales['today'], 'sevenDays' => $sales['sevenDays'], 'thirtyDays' => $sales['thirtyDays'], 'ninetyDays' => $sales['ninetyDays']],
                'purchase'    => ['label' => 'Purchase', 'today' => $purchase['today'] ?? 0, 'sevenDays' => $purchase['sevenDays'] ?? 0, 'thirtyDays' => $purchase['thirtyDays'] ?? 0, 'ninetyDays' => $purchase['ninetyDays'] ?? 0],
                'profit'      => ['label' => 'Profit', 'today' => $profit['today'], 'sevenDays' => $profit['sevenDays'], 'thirtyDays' => $profit['thirtyDays'], 'ninetyDays' => $profit['ninetyDays']],
                'cashFlow'    => ['label' => 'Cash Flow', 'today' => $cashFlow['today'], 'sevenDays' => $cashFlow['sevenDays'], 'thirtyDays' => $cashFlow['thirtyDays'], 'ninetyDays' => $cashFlow['ninetyDays']],
                'stockDemand' => ['label' => 'Stock Demand', 'today' => $stockDemand['today'], 'sevenDays' => $stockDemand['sevenDays'], 'thirtyDays' => $stockDemand['thirtyDays'], 'ninetyDays' => $stockDemand['ninetyDays']],
            ],
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | Risks
    |--------------------------------------------------------------------------
    */

    public function risks()
    {
        $risks = [];

        $lowStock = (int) Product::query()
            ->whereNull('deleted_at')
            ->where('stock_quantity', '<=', DB::raw('COALESCE(reorder_level, 0)'))
            ->count();

        if ($lowStock > 0) {
            $risks[] = [
                'id'                => 1,
                'riskLevel'         => 'High',
                'title'             => 'Low stock items',
                'impact'            => 'Potential stockouts and lost sales',
                'reason'            => "{$lowStock} products at or below reorder level",
                'affectedModule'    => 'Inventory',
                'recommendedAction' => 'Reorder affected SKUs',
            ];
        }

        $overdue = (float) Invoice::query()
            ->whereNull('deleted_at')
            ->where('status', '!=', 'paid')
            ->whereDate('created_at', '<=', now()->subDays(30))
            ->sum('total_amount');

        if ($overdue > 0) {
            $risks[] = [
                'id'                => 2,
                'riskLevel'         => 'Medium',
                'title'             => 'Overdue receivables',
                'impact'            => 'Cash flow pressure',
                'reason'            => "Receivables overdue more than 30 days: {$overdue}",
                'affectedModule'    => 'Finance',
                'recommendedAction' => 'Follow up with customers / send reminders',
            ];
        }

        return response()->json(['success' => true, 'data' => $risks]);
    }

    /*
    |--------------------------------------------------------------------------
    | Anomalies
    |--------------------------------------------------------------------------
    */

    public function anomalies()
    {
        $start = now()->subDays(90);

        $q = DB::table('invoices');
        if (Schema::hasColumn('invoices', 'deleted_at')) {
            $q->whereNull('deleted_at');
        }

        $daily = $q
            ->selectRaw("date(created_at) as day, COALESCE(SUM(total_amount),0) as total")
            ->where('created_at', '>=', $start)
            ->groupByRaw('date(created_at)')
            ->orderBy('day')
            ->get();

        $values = $daily->pluck('total')->toArray();
        $avg = count($values) ? array_sum($values) / count($values) : 0;

        $anomalies = [];
        foreach ($daily as $d) {
            if ($avg > 0 && $d->total > $avg * 3) {
                $anomalies[] = [
                    'id'          => strtotime($d->day),
                    'type'        => 'sales_spike',
                    'description' => "High sales on {$d->day}",
                    'severity'    => 'Medium',
                    'detectedAt'  => $d->day,
                ];
            }
        }

        return response()->json(['success' => true, 'data' => $anomalies]);
    }

    /*
    |--------------------------------------------------------------------------
    | Rankings
    |--------------------------------------------------------------------------
    */

    public function rankings()
    {
        $topProduct = InvoiceItem::query()
            ->join('products', 'invoice_items.product_id', '=', 'products.id')
            ->whereNull('products.deleted_at')
            ->select('products.name as name', DB::raw('SUM(invoice_items.quantity) as total_qty'))
            ->groupBy('products.id', 'products.name')
            ->orderByDesc('total_qty')
            ->first();

        $topCustomer = Invoice::query()
            ->join('customers', 'invoices.customer_id', '=', 'customers.id')
            ->whereNull('invoices.deleted_at')
            ->whereNull('customers.deleted_at')
            ->select('customers.name as name', DB::raw('SUM(invoices.total_amount) as amount'))
            ->groupBy('customers.id', 'customers.name')
            ->orderByDesc('amount')
            ->first();

        $rankings = [];
        if ($topProduct) {
            $rankings[] = [
                'id'       => 1,
                'category' => 'Product',
                'name'     => $topProduct->name,
                'value'    => (int) $topProduct->total_qty,
                'metric'   => 'units_sold',
            ];
        }
        if ($topCustomer) {
            $rankings[] = [
                'id'       => 2,
                'category' => 'Customer',
                'name'     => $topCustomer->name,
                'value'    => (float) $topCustomer->amount,
                'metric'   => 'amount',
            ];
        }

        return response()->json(['success' => true, 'data' => $rankings]);
    }

    /*
    |--------------------------------------------------------------------------
    | Hero Product / Customer
    |--------------------------------------------------------------------------
    */

    public function heroProduct()
    {
        $item = InvoiceItem::query()
            ->join('products', 'invoice_items.product_id', '=', 'products.id')
            ->whereNull('products.deleted_at')
            ->select(
                'products.name as name',
                DB::raw('SUM(invoice_items.subtotal) as sales'),
                DB::raw('SUM(invoice_items.quantity) as qty'),
                DB::raw('AVG(products.purchase_price) as avg_purchase')
            )
            ->groupBy('products.id', 'products.name')
            ->orderByDesc('sales')
            ->first();

        if (!$item) {
            return response()->json(['success' => true, 'data' => null]);
        }

        $totalSales     = (float) $item->sales;
        $estimatedCost  = (float) $item->avg_purchase * (float) $item->qty;
        $totalProfit    = $totalSales - $estimatedCost;

        return response()->json([
            'success' => true,
            'data' => [
                'name'          => $item->name,
                'total_sales'   => $totalSales,
                'total_profit'  => $totalProfit,
                'trend'         => 0,
            ],
        ]);
    }

    /**
     * FIXED: no more raw SQL interpolation.
     */
    public function heroCustomer()
    {
        $cust = Invoice::query()
            ->join('customers', 'invoices.customer_id', '=', 'customers.id')
            ->whereNull('invoices.deleted_at')
            ->whereNull('customers.deleted_at')
            ->select(
                'customers.id as id',
                'customers.name as name',
                DB::raw('SUM(invoices.total_amount) as total')
            )
            ->groupBy('customers.id', 'customers.name')
            ->orderByDesc('total')
            ->first();

        if (!$cust) {
            return response()->json(['success' => true, 'data' => null]);
        }

        $last = Invoice::query()
            ->where('customer_id', $cust->id)
            ->whereNull('deleted_at')
            ->orderByDesc('created_at')
            ->first();

        return response()->json([
            'success' => true,
            'data' => [
                'name'            => $cust->name,
                'total_purchases' => (float) $cust->total,
                'total_amount'    => (float) $cust->total,
                'last_purchase'   => $last?->created_at?->toDateTimeString() ?? null,
            ],
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | District Sales
    |--------------------------------------------------------------------------
    */

    public function districtSales(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'state'      => 'nullable|string|max:100',
            'company_id' => 'nullable|integer|min:1',
            'branch_id'  => 'nullable|integer|min:1',
            'date_from'  => 'nullable|date',
            'date_to'    => 'nullable|date',
        ]);
        if ($validator->fails()) {
            return response()->json(['success' => false, 'message' => $validator->errors()->first()], 422);
        }

        $state = $request->query('state');

        $q = Invoice::query()
            ->join('customers', 'invoices.customer_id', '=', 'customers.id')
            ->whereNull('invoices.deleted_at')
            ->whereNull('customers.deleted_at')
            ->whereNotIn('invoices.status', ['draft', 'cancelled', 'void'])
            ->select(
                DB::raw("COALESCE(customers.billing_city, customers.shipping_city, '') as district"),
                DB::raw('SUM(invoices.total_amount) as sales'),
                DB::raw('COUNT(invoices.id) as orders')
            )
            ->groupBy('district')
            ->havingRaw("district != ''")
            ->orderByDesc('sales')
            ->limit(50);

        if ($state) {
            $q->where(function ($sub) use ($state) {
                $sub->where('customers.billing_state', $state)
                    ->orWhere('customers.shipping_state', $state);
            });
        }

        $this->applyCompanyBranch($q, $request, 'invoices');
        $this->applyDateRange($q, $request, 'invoices');

        $items = $q->get();

        return response()->json([
            'success' => true,
            'data' => $items->map(fn ($it) => [
                'district' => $it->district,
                'sales'    => (float) $it->sales,
                'orders'   => (int) $it->orders,
            ]),
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | All Reports
    |--------------------------------------------------------------------------
    */

    public function allReports(Request $request)
    {
        $validation = $this->validateCommonFilters($request);
        if (isset($validation['error'])) {
            return response()->json(['success' => false, 'message' => $validation['error']], 422);
        }

        try {
            $dateFrom  = $request->query('date_from');
            $dateTo    = $request->query('date_to');
            $companyId = $request->query('company_id');
            $branchId  = $request->query('branch_id');

            // ─── Sales Report ───
            $salesQuery = Invoice::query()->whereNull('deleted_at')->where('status', '!=', 'draft');
            if ($dateFrom) $salesQuery->whereDate('invoice_date', '>=', $dateFrom);
            if ($dateTo)   $salesQuery->whereDate('invoice_date', '<=', $dateTo);
            if ($companyId) $salesQuery->where('company_id', $companyId);
            if ($branchId)  $salesQuery->where('branch_id', $branchId);

            $totalSales        = (float) (clone $salesQuery)->sum('total_amount');
            $totalSaleInvoices = (int)   (clone $salesQuery)->count();

            $paidInvoices    = (int) Invoice::whereNull('deleted_at')->where('status', 'paid')->count();
            $unpaidInvoices  = (int) Invoice::whereNull('deleted_at')->whereNotIn('status', ['paid', 'draft'])->count();
            $overdueInvoices = (int) Invoice::whereNull('deleted_at')->where('status', 'overdue')->count();

            // ─── Purchase Report ───
            $totalPurchases        = 0.0;
            $totalPurchaseInvoices = 0;
            $paidPurchases         = 0;
            $unpaidPurchases       = 0;
            $monthlyPurchases      = collect();

            if (Schema::hasTable('purchase_invoices')) {
                $pq = PurchaseInvoice::query()->whereNull('deleted_at');
                if ($dateFrom) $pq->whereDate('purchase_date', '>=', $dateFrom);
                if ($dateTo)   $pq->whereDate('purchase_date', '<=', $dateTo);
                if ($companyId) $pq->where('company_id', $companyId);

                $totalPurchases        = (float) (clone $pq)->sum('grand_total');
                $totalPurchaseInvoices = (int)   (clone $pq)->count();

                $paidPurchases   = (int) PurchaseInvoice::whereNull('deleted_at')->where('status', 'paid')->count();
                $unpaidPurchases = (int) PurchaseInvoice::whereNull('deleted_at')->where('status', '!=', 'paid')->count();

                $monthlyPurchases = DB::table('purchase_invoices')
                    ->whereNull('deleted_at')
                    ->select(DB::raw("DATE_FORMAT(purchase_date, '%Y-%m') as month"), DB::raw('SUM(grand_total) as total'))
                    ->whereYear('purchase_date', now()->year)
                    ->groupBy('month')
                    ->orderBy('month')
                    ->get();
            }

            // ─── Customer Report ───
            $cq = Customer::query()->whereNull('deleted_at');
            if ($dateFrom) $cq->whereDate('created_at', '>=', $dateFrom);
            if ($dateTo)   $cq->whereDate('created_at', '<=', $dateTo);

            $totalCustomers    = (int) (clone $cq)->count();
            $activeCustomers   = (int) Customer::whereNull('deleted_at')->where('is_active', true)->count();
            $inactiveCustomers = (int) Customer::whereNull('deleted_at')->where('is_active', false)->count();
            $newCustomers30Days= (int) Customer::whereNull('deleted_at')->where('created_at', '>=', now()->subDays(30))->count();
            $newCustomers7Days = (int) Customer::whereNull('deleted_at')->where('created_at', '>=', now()->subDays(7))->count();

            // ─── Product / Inventory Report ───
            $totalProducts       = (int) Product::whereNull('deleted_at')->count();
            $totalStockQty       = (int) Product::whereNull('deleted_at')->sum('stock_quantity');
            $lowStockProducts    = (int) Product::whereNull('deleted_at')->where('stock_quantity', '<=', DB::raw('COALESCE(reorder_level, 0)'))->count();
            $outOfStockProducts  = (int) Product::whereNull('deleted_at')->where('stock_quantity', 0)->count();
            $inStockProducts     = (int) Product::whereNull('deleted_at')->where('stock_quantity', '>', 0)->count();
            $stockValue          = (float) Product::whereNull('deleted_at')
                ->sum(DB::raw('COALESCE(purchase_price, 0) * COALESCE(stock_quantity, 0)'));

            // ─── Payment Report ───
            $totalInwardPayments = 0.0;
            $totalOutwardPayments= 0.0;
            $inwardCash          = 0.0;
            $inwardOnline        = 0.0;

            if (Schema::hasTable('payments')) {
                $baseP = Payment::query()->whereNull('deleted_at');
                if ($dateFrom && Schema::hasColumn('payments', 'transaction_date')) {
                    $baseP->whereDate('transaction_date', '>=', $dateFrom);
                }
                if ($dateTo && Schema::hasColumn('payments', 'transaction_date')) {
                    $baseP->whereDate('transaction_date', '<=', $dateTo);
                }

                if (Schema::hasColumn('payments', 'payment_direction')) {
                    $totalInwardPayments  = (float) (clone $baseP)->where('payment_direction', 'inward')->sum('amount');
                    $totalOutwardPayments = (float) (clone $baseP)->where('payment_direction', 'outward')->sum('amount');

                    if (Schema::hasColumn('payments', 'payment_method')) {
                        $inwardCash   = (float) (clone $baseP)->where('payment_direction', 'inward')->where('payment_method', 'cash')->sum('amount');
                        $inwardOnline = (float) (clone $baseP)->where('payment_direction', 'inward')->where('payment_method', '!=', 'cash')->sum('amount');
                    }
                } else {
                    $totalInwardPayments = (float) (clone $baseP)->sum('amount');
                }
            }

            // ─── Monthly Sales ───
            $monthlySales = DB::table('invoices')
                ->whereNull('deleted_at')
                ->where('status', '!=', 'draft')
                ->select(DB::raw("DATE_FORMAT(invoice_date, '%Y-%m') as month"), DB::raw('SUM(total_amount) as total'))
                ->whereYear('invoice_date', now()->year)
                ->groupBy('month')
                ->orderBy('month')
                ->get();

            // ─── Top Products ───
            $topProducts = InvoiceItem::query()
                ->join('products', 'invoice_items.product_id', '=', 'products.id')
                ->whereNull('products.deleted_at')
                ->select('products.name', 'products.sku', DB::raw('SUM(invoice_items.quantity) as total_qty'), DB::raw('SUM(invoice_items.total) as total_amount'))
                ->groupBy('products.id', 'products.name', 'products.sku')
                ->orderByDesc('total_qty')
                ->limit(10)
                ->get();

            // ─── Top Customers ───
            $topCustomers = Invoice::query()
                ->join('customers', 'invoices.customer_id', '=', 'customers.id')
                ->whereNull('invoices.deleted_at')
                ->whereNull('customers.deleted_at')
                ->whereNotIn('invoices.status', ['draft', 'cancelled', 'void'])
                ->select('customers.name', 'customers.email', DB::raw('SUM(invoices.total_amount) as total_amount'), DB::raw('COUNT(invoices.id) as invoice_count'))
                ->groupBy('customers.id', 'customers.name', 'customers.email')
                ->orderByDesc('total_amount')
                ->limit(10)
                ->get();

            // ─── Employee Report ───
            $totalEmployees    = Schema::hasTable('employees') ? (int) DB::table('employees')->count() : 0;
            $activeEmployees   = Schema::hasTable('employees') ? (int) DB::table('employees')->where('status', 'active')->count() : 0;
            $inactiveEmployees = Schema::hasTable('employees') ? (int) DB::table('employees')->where('status', '!=', 'active')->count() : 0;

            // ─── Attendance Report ───
            $todayAttendance = 0;
            $presentToday    = 0;
            $absentToday     = 0;
            if (Schema::hasTable('attendance')) {
                $todayAttendance = (int) DB::table('attendance')->whereDate('created_at', now()->toDateString())->count();
                $presentToday    = (int) DB::table('attendance')->whereDate('created_at', now()->toDateString())->where('status', 'present')->count();
                $absentToday     = (int) DB::table('attendance')->whereDate('created_at', now()->toDateString())->where('status', 'absent')->count();
            }

            // ─── Profit Report ───
            $totalProfit = DB::table('invoice_items as ii')
                ->join('products as p', 'p.id', '=', 'ii.product_id')
                ->join('invoices as i', 'i.id', '=', 'ii.invoice_id')
                ->whereNull('i.deleted_at')
                ->whereNull('p.deleted_at')
                ->where('i.status', '!=', 'draft')
                ->sum(DB::raw('(ii.unit_price - COALESCE(p.purchase_price, 0)) * ii.quantity'));

            $grossProfit  = $totalSales - $totalPurchases;
            $netProfit    = $totalProfit;
            $profitMargin = $totalSales > 0 ? ($netProfit / $totalSales) * 100 : 0;

            // ─── Branch Report ───
            $branchSales = Invoice::query()
                ->join('branches', 'invoices.branch_id', '=', 'branches.id')
                ->whereNull('invoices.deleted_at')
                ->whereNotIn('invoices.status', ['draft', 'cancelled', 'void'])
                ->select('branches.name', DB::raw('SUM(invoices.total_amount) as total_amount'), DB::raw('COUNT(invoices.id) as invoice_count'))
                ->groupBy('branches.id', 'branches.name')
                ->orderByDesc('total_amount')
                ->get();

            // ─── Company Report ───
            $companySales = Invoice::query()
                ->join('companies', 'invoices.company_id', '=', 'companies.id')
                ->whereNull('invoices.deleted_at')
                ->whereNotIn('invoices.status', ['draft', 'cancelled', 'void'])
                ->select('companies.name', DB::raw('SUM(invoices.total_amount) as total_amount'), DB::raw('COUNT(invoices.id) as invoice_count'))
                ->groupBy('companies.id', 'companies.name')
                ->orderByDesc('total_amount')
                ->get();

            // ─── District Sales ───
            $districtSales = Invoice::query()
                ->join('customers', 'invoices.customer_id', '=', 'customers.id')
                ->whereNull('invoices.deleted_at')
                ->whereNull('customers.deleted_at')
                ->select(DB::raw("COALESCE(customers.billing_city, customers.shipping_city, '') as district"), DB::raw('SUM(invoices.total_amount) as sales'), DB::raw('COUNT(invoices.id) as orders'))
                ->groupBy('district')
                ->havingRaw("district != ''")
                ->orderByDesc('sales')
                ->limit(50)
                ->get();

            return response()->json([
                'success' => true,
                'data' => [
                    'generated_at' => now()->toDateTimeString(),
                    'filters' => [
                        'date_from'  => $dateFrom,
                        'date_to'    => $dateTo,
                        'company_id' => $companyId,
                        'branch_id'  => $branchId,
                    ],
                    'sales_report' => [
                        'total_sales'      => $totalSales,
                        'total_invoices'   => $totalSaleInvoices,
                        'paid_invoices'    => $paidInvoices,
                        'unpaid_invoices'  => $unpaidInvoices,
                        'overdue_invoices' => $overdueInvoices,
                        'monthly'          => $monthlySales->map(fn ($m) => ['month' => $m->month, 'total' => (float) $m->total]),
                        'by_branch'        => $branchSales->map(fn ($b) => ['branch' => $b->name, 'total_amount' => (float) $b->total_amount, 'invoice_count' => (int) $b->invoice_count]),
                        'by_company'       => $companySales->map(fn ($c) => ['company' => $c->name, 'total_amount' => (float) $c->total_amount, 'invoice_count' => (int) $c->invoice_count]),
                        'by_district'      => $districtSales->map(fn ($d) => ['district' => $d->district, 'sales' => (float) $d->sales, 'orders' => (int) $d->orders]),
                    ],
                    'purchase_report' => [
                        'total_purchases' => $totalPurchases,
                        'total_invoices'  => $totalPurchaseInvoices,
                        'paid_invoices'   => $paidPurchases,
                        'unpaid_invoices' => $unpaidPurchases,
                        'monthly'         => $monthlyPurchases->map(fn ($m) => ['month' => $m->month, 'total' => (float) $m->total]),
                    ],
                    'customer_report' => [
                        'total_customers'       => $totalCustomers,
                        'active_customers'      => $activeCustomers,
                        'inactive_customers'    => $inactiveCustomers,
                        'new_customers_30_days' => $newCustomers30Days,
                        'new_customers_7_days'  => $newCustomers7Days,
                        'top_customers'         => $topCustomers->map(fn ($c) => [
                            'name'          => $c->name,
                            'email'         => $c->email,
                            'total_amount'  => (float) $c->total_amount,
                            'invoice_count' => (int) $c->invoice_count,
                        ]),
                    ],
                    'product_report' => [
                        'total_products'        => $totalProducts,
                        'total_stock_qty'       => $totalStockQty,
                        'stock_value'           => $stockValue,
                        'low_stock_products'    => $lowStockProducts,
                        'out_of_stock_products' => $outOfStockProducts,
                        'in_stock_products'     => $inStockProducts,
                        'top_products'          => $topProducts->map(fn ($p) => [
                            'name'         => $p->name,
                            'sku'          => $p->sku,
                            'total_qty'    => (int) $p->total_qty,
                            'total_amount' => (float) $p->total_amount,
                        ]),
                    ],
                    'payment_report' => [
                        'total_inward'   => $totalInwardPayments,
                        'total_outward'  => $totalOutwardPayments,
                        'inward_cash'    => $inwardCash,
                        'inward_online'  => $inwardOnline,
                        'net_cash_flow'  => $totalInwardPayments - $totalOutwardPayments,
                    ],
                    'profit_report' => [
                        'total_sales'     => $totalSales,
                        'total_purchases' => $totalPurchases,
                        'gross_profit'    => $grossProfit,
                        'net_profit'      => $netProfit,
                        'profit_margin'   => round($profitMargin, 2),
                    ],
                    'employee_report' => [
                        'total_employees'    => $totalEmployees,
                        'active_employees'   => $activeEmployees,
                        'inactive_employees' => $inactiveEmployees,
                    ],
                    'attendance_report' => [
                        'today_total'   => $todayAttendance,
                        'today_present' => $presentToday,
                        'today_absent'  => $absentToday,
                    ],
                ],
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to generate all reports',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }
}