<?php

namespace App\Services\Analytics;

use App\Models\User;
use App\Services\CustomerBalanceService;
use App\Services\TenantContext;
use Carbon\Carbon;
use Carbon\CarbonPeriod;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class AnalyticsBaseService
{
    public const EXCLUDED_INVOICE_STATUSES = ['draft', 'cancelled', 'void', 'quotation'];
    public const EXCLUDED_RETURN_STATUSES = ['draft', 'cancelled', 'void'];
    public const WALKIN_PATTERNS = [
        'walk-in',
        'walk in',
        'walkin',
        'cash customer',
        'cash sale',
        'guest customer',
        'guest',
        'counter sale',
        'anonymous',
    ];

    /** @var array<string, bool> */
    protected static array $columnCache = [];

    /** @var array<string, bool> */
    protected static array $tableCache = [];

    public function timezone(): string
    {
        return (string) config('app.timezone', 'Asia/Kolkata');
    }

    public function hasTable(string $table): bool
    {
        if (!array_key_exists($table, self::$tableCache)) {
            self::$tableCache[$table] = Schema::hasTable($table);
        }
        return self::$tableCache[$table];
    }

    public function hasColumn(string $table, string $column): bool
    {
        $key = "{$table}.{$column}";
        if (!array_key_exists($key, self::$columnCache)) {
            self::$columnCache[$key] = $this->hasTable($table) && Schema::hasColumn($table, $column);
        }
        return self::$columnCache[$key];
    }

    /**
     * Resolve tenant-enforced company_id & branch_id.
     *
     * @param array<string, mixed> $filters
     * @return array{0: int|null, 1: int|null}
     */
    public function resolveTenantScope(array $filters, ?User $user = null): array
    {
        $reqCompany = !empty($filters['company_id']) && $filters['company_id'] !== 'all'
            ? (int) $filters['company_id']
            : null;
        $reqBranch = !empty($filters['branch_id']) && $filters['branch_id'] !== 'all'
            ? (int) $filters['branch_id']
            : null;

        return TenantContext::resolveScope($reqCompany, $reqBranch, $user);
    }

    /**
     * Resolve authorization flags for restricting financial / cost / salesperson / branch data.
     *
     * @return array{
     *     can_view_financials: bool,
     *     can_view_salesperson: bool,
     *     can_view_branch: bool,
     *     can_export: bool
     * }
     */
    public function resolveAccessFlags(?User $user): array
    {
        if (!$user) {
            return [
                'can_view_financials'  => true,
                'can_view_salesperson' => true,
                'can_view_branch'      => true,
                'can_export'           => true,
            ];
        }

        return [
            'can_view_financials'  => $user->hasAnyPermission(['analytics.customers.financials.view', 'view dashboard profit', 'reports.accounts.view']),
            'can_view_salesperson' => $user->hasAnyPermission(['analytics.salesperson.performance.view', 'analytics.view']),
            'can_view_branch'      => $user->hasAnyPermission(['analytics.branch.performance.view', 'analytics.view']),
            'can_export'           => $user->hasAnyPermission(['analytics.export', 'reports.export']),
        ];
    }

    /**
     * Resolve current reporting date window and equivalent previous comparison window.
     *
     * @param array<string, mixed> $filters
     * @return array{
     *     from: Carbon,
     *     to: Carbon,
     *     prev_from: Carbon,
     *     prev_to: Carbon,
     *     days: int,
     *     comparison_mode: string
     * }
     */
    public function resolveDateRanges(array $filters): array
    {
        $tz = $this->timezone();
        $now = Carbon::now($tz);

        $fromRaw = $filters['from'] ?? $filters['date_from'] ?? null;
        $toRaw = $filters['to'] ?? $filters['date_to'] ?? null;
        $preset = $filters['period'] ?? null;

        if (!$fromRaw && !$toRaw && $preset) {
            switch ($preset) {
                case '7d':
                    $from = $now->copy()->subDays(6)->startOfDay();
                    $to = $now->copy()->endOfDay();
                    break;
                case '30d':
                    $from = $now->copy()->subDays(29)->startOfDay();
                    $to = $now->copy()->endOfDay();
                    break;
                case '90d':
                    $from = $now->copy()->subDays(89)->startOfDay();
                    $to = $now->copy()->endOfDay();
                    break;
                case '180d':
                    $from = $now->copy()->subDays(179)->startOfDay();
                    $to = $now->copy()->endOfDay();
                    break;
                case '365d':
                    $from = $now->copy()->subDays(364)->startOfDay();
                    $to = $now->copy()->endOfDay();
                    break;
                case 'this_month':
                    $from = $now->copy()->startOfMonth();
                    $to = $now->copy()->endOfDay();
                    break;
                case 'last_month':
                    $from = $now->copy()->subMonthNoOverflow()->startOfMonth();
                    $to = $now->copy()->subMonthNoOverflow()->endOfMonth();
                    break;
                case 'this_quarter':
                    $from = $now->copy()->startOfQuarter();
                    $to = $now->copy()->endOfDay();
                    break;
                case 'last_quarter':
                    $from = $now->copy()->subQuarterNoOverflow()->startOfQuarter();
                    $to = $now->copy()->subQuarterNoOverflow()->endOfQuarter();
                    break;
                case 'this_year':
                case 'this_fy':
                    $fyYear = $now->month >= 4 ? $now->year : $now->year - 1;
                    $from = Carbon::create($fyYear, 4, 1, 0, 0, 0, $tz);
                    $to = $now->copy()->endOfDay();
                    break;
                case 'last_year':
                case 'last_fy':
                    $fyYear = ($now->month >= 4 ? $now->year : $now->year - 1) - 1;
                    $from = Carbon::create($fyYear, 4, 1, 0, 0, 0, $tz);
                    $to = Carbon::create($fyYear + 1, 3, 31, 23, 59, 59, $tz);
                    break;
                default:
                    $from = $now->copy()->subDays(29)->startOfDay();
                    $to = $now->copy()->endOfDay();
                    break;
            }
        } else {
            $from = $fromRaw ? Carbon::parse((string) $fromRaw, $tz)->startOfDay() : $now->copy()->subDays(29)->startOfDay();
            $to = $toRaw ? Carbon::parse((string) $toRaw, $tz)->endOfDay() : $now->copy()->endOfDay();
        }

        if ($from->gt($to)) {
            [$from, $to] = [$to->copy()->startOfDay(), $from->copy()->endOfDay()];
        }

        // Clamp future end date so incomplete future periods are excluded
        if ($to->gt($now->copy()->endOfDay())) {
            $to = $now->copy()->endOfDay();
        }

        $days = max(1, (int) $from->copy()->startOfDay()->diffInDays($to->copy()->startOfDay()) + 1);
        $comparisonMode = (string) ($filters['compare_mode'] ?? 'previous_period');

        if ($comparisonMode === 'previous_month' || $preset === 'this_month') {
            $prevFrom = $from->copy()->subMonthNoOverflow()->startOfMonth();
            $prevTo = $from->copy()->subMonthNoOverflow()->endOfMonth();
            if ($preset === 'this_month') {
                // Compare month-to-date against equivalent days of previous month when mid-month
                $elapsedDays = (int) $from->diffInDays($to);
                $candidateEnd = $prevFrom->copy()->addDays($elapsedDays)->endOfDay();
                $prevTo = $candidateEnd->lt($prevTo) ? $candidateEnd : $prevTo;
            }
        } elseif ($comparisonMode === 'previous_quarter' || $preset === 'this_quarter') {
            $prevFrom = $from->copy()->subQuarterNoOverflow()->startOfQuarter();
            $prevTo = $prevFrom->copy()->addDays($days - 1)->endOfDay();
            $quarterEnd = $prevFrom->copy()->endOfQuarter();
            if ($prevTo->gt($quarterEnd)) {
                $prevTo = $quarterEnd;
            }
        } elseif ($comparisonMode === 'previous_year' || $preset === 'this_year' || $preset === 'this_fy') {
            $prevFrom = $from->copy()->subYearNoOverflow();
            $prevTo = $to->copy()->subYearNoOverflow();
        } else {
            // Equivalent preceding N-day period
            $prevTo = $from->copy()->subDay()->endOfDay();
            $prevFrom = $prevTo->copy()->subDays($days - 1)->startOfDay();
        }

        return [
            'from'            => $from,
            'to'              => $to,
            'prev_from'       => $prevFrom,
            'prev_to'         => $prevTo,
            'days'            => $days,
            'comparison_mode' => $comparisonMode,
        ];
    }

    /**
     * Calculate safe percentage change; returns null when baseline is zero/invalid.
     */
    public function pctChange(float|int $current, float|int $previous): ?float
    {
        if (abs((float) $previous) < 0.0001) {
            return null;
        }
        return round((((float) $current - (float) $previous) / abs((float) $previous)) * 100, 2);
    }

    /**
     * Check whether a customer record is a generic walk-in placeholder rather than an identified customer.
     */
    public function isWalkInCustomer(?int $customerId, ?string $customerName = null): bool
    {
        if (!$customerId || $customerId <= 0) {
            return true;
        }

        $normalized = mb_strtolower(trim((string) $customerName));
        if ($normalized === '') {
            return false;
        }

        foreach (self::WALKIN_PATTERNS as $pattern) {
            if ($normalized === $pattern || str_starts_with($normalized, $pattern . ' ') || str_starts_with($normalized, $pattern . '-')) {
                return true;
            }
        }

        return false;
    }

    /**
     * Canonical SQL expression for invoice business date (prefers invoice_date over created_at).
     */
    public function invoiceDateExpression(string $alias = 'invoices'): string
    {
        if ($this->hasColumn('invoices', 'invoice_date')) {
            return "COALESCE({$alias}.invoice_date, DATE({$alias}.created_at))";
        }
        return "DATE({$alias}.created_at)";
    }

    /**
     * Base query for finalized/posted qualifying sales invoices (excludes drafts, quotations, cancelled, deleted).
     */
    public function qualifyingInvoicesQuery(?int $companyId, ?int $branchId, array $filters = []): Builder
    {
        $q = DB::table('invoices')
            ->whereNull('invoices.deleted_at')
            ->whereRaw("LOWER(COALESCE(invoices.status, 'issued')) NOT IN ('draft', 'cancelled', 'void', 'quotation')");

        if ($companyId !== null) {
            $q->where('invoices.company_id', $companyId);
        }
        if ($branchId !== null) {
            $q->where('invoices.branch_id', $branchId);
        }
        if (!empty($filters['customer_id'])) {
            $q->where('invoices.customer_id', (int) $filters['customer_id']);
        }
        if (!empty($filters['salesperson_id']) && $filters['salesperson_id'] !== 'all') {
            $spId = (int) $filters['salesperson_id'];
            $hasInvSp = $this->hasColumn('invoices', 'salesperson_id');
            $hasInvCreator = $this->hasColumn('invoices', 'created_by');
            if ($hasInvSp || $hasInvCreator) {
                $q->where(function ($w) use ($spId, $hasInvSp, $hasInvCreator) {
                    if ($hasInvSp && $hasInvCreator) {
                        $w->where('invoices.salesperson_id', $spId)
                          ->orWhere(function ($w2) use ($spId) {
                              $w2->whereNull('invoices.salesperson_id')->where('invoices.created_by', $spId);
                          });
                    } elseif ($hasInvSp) {
                        $w->where('invoices.salesperson_id', $spId);
                    } else {
                        $w->where('invoices.created_by', $spId);
                    }
                });
            }
        }
        if (!empty($filters['invoice_status']) && $filters['invoice_status'] !== 'all') {
            $q->whereRaw('LOWER(invoices.status) = ?', [mb_strtolower((string) $filters['invoice_status'])]);
        }
        if (!empty($filters['customer_type']) && $filters['customer_type'] !== 'all') {
            $ct = (string) $filters['customer_type'];
            $q->whereExists(function ($sub) use ($ct) {
                $sub->selectRaw('1')
                    ->from('customers')
                    ->whereColumn('customers.id', 'invoices.customer_id')
                    ->whereNull('customers.deleted_at')
                    ->where('customers.type', $ct);
            });
        }
        if (!empty($filters['product_id']) || !empty($filters['category']) || !empty($filters['brand'])) {
            $prodId = !empty($filters['product_id']) ? (int) $filters['product_id'] : null;
            $category = !empty($filters['category']) && $filters['category'] !== 'all' ? (string) $filters['category'] : null;
            $brand = !empty($filters['brand']) && $filters['brand'] !== 'all' ? (string) $filters['brand'] : null;
            $hasCat = $this->hasColumn('products', 'category');

            $q->whereExists(function ($sub) use ($prodId, $category, $brand, $hasCat) {
                $sub->selectRaw('1')
                    ->from('invoice_items')
                    ->join('products', 'products.id', '=', 'invoice_items.product_id')
                    ->whereColumn('invoice_items.invoice_id', 'invoices.id')
                    ->when($prodId, fn ($sq) => $sq->where('invoice_items.product_id', $prodId))
                    ->when($brand, fn ($sq) => $sq->where('products.brand', $brand))
                    ->when($category && $hasCat, fn ($sq) => $sq->where('products.category', $category));
            });
        }

        return $q;
    }

    /**
     * Load qualifying invoices with linked inward payment allocations & item base fallbacks.
     *
     * @return \Illuminate\Support\Collection<int, object>
     */
    public function fetchInvoicesWithFinancials(
        ?int $companyId,
        ?int $branchId,
        ?Carbon $from = null,
        ?Carbon $to = null,
        array $filters = []
    ) {
        $dateExpr = $this->invoiceDateExpression('invoices');
        $q = $this->qualifyingInvoicesQuery($companyId, $branchId, $filters)
            ->leftJoin('customers', 'customers.id', '=', 'invoices.customer_id')
            ->where(function ($w) {
                $w->whereNull('invoices.customer_id')
                  ->orWhereNull('customers.deleted_at');
            });

        if ($from) {
            $q->whereRaw("{$dateExpr} >= ?", [$from->toDateString()]);
        }
        if ($to) {
            $q->whereRaw("{$dateExpr} <= ?", [$to->toDateString()]);
        }

        $selects = [
            'invoices.id',
            'invoices.company_id',
            'invoices.branch_id',
            'invoices.customer_id',
            'invoices.invoice_no',
            'invoices.status',
            'invoices.due_date',
            'invoices.subtotal',
            'invoices.discount_amount',
            'invoices.tax_amount',
            'invoices.total_amount',
            'invoices.created_at',
            DB::raw("{$dateExpr} as effective_date"),
            'customers.name as customer_ref_name',
            'invoices.customer_name as invoice_customer_name',
            'customers.type as customer_type',
            'customers.phone as customer_phone',
            'customers.contact_no as customer_contact_no',
            'customers.whatsapp_number as customer_whatsapp_number',
            'customers.whatsapp_consent_status as customer_whatsapp_consent_status',
        ];

        if ($this->hasColumn('invoices', 'grand_total')) {
            $selects[] = 'invoices.grand_total';
        }
        if ($this->hasColumn('invoices', 'paid_amount')) {
            $selects[] = 'invoices.paid_amount';
        }
        if ($this->hasColumn('invoices', 'payment_received')) {
            $selects[] = 'invoices.payment_received';
        }
        if ($this->hasColumn('invoices', 'general_discount_amount')) {
            $selects[] = 'invoices.general_discount_amount';
        }
        if ($this->hasColumn('invoices', 'salesperson_id')) {
            $selects[] = 'invoices.salesperson_id';
        }
        if ($this->hasColumn('invoices', 'created_by')) {
            $selects[] = 'invoices.created_by';
        }
        if ($this->hasColumn('customers', 'salesperson_id')) {
            $selects[] = 'customers.salesperson_id as customer_salesperson_id';
        }

        $rows = $q->select($selects)->orderByRaw("{$dateExpr} asc, invoices.id asc")->get();
        if ($rows->isEmpty()) {
            return collect();
        }

        $invoiceIds = $rows->pluck('id')->all();

        // Pre-aggregate linked inward payments per invoice (no N+1, never double-counts)
        $linkedPayments = $this->getLinkedInvoicePaymentsMap($invoiceIds);

        // Pre-aggregate item fallbacks only for invoices where header subtotal/discount is 0
        $zeroSubtotalIds = $rows->filter(fn ($r) => (float) ($r->subtotal ?? 0) <= 0 || (float) ($r->discount_amount ?? 0) <= 0)
            ->pluck('id')
            ->all();
        $itemFallbackMap = $this->getInvoiceItemFallbackMap($zeroSubtotalIds);

        $todayStr = Carbon::now($this->timezone())->toDateString();

        return $rows->map(function ($row) use ($linkedPayments, $itemFallbackMap, $todayStr) {
            $customerName = (string) ($row->customer_ref_name ?: $row->invoice_customer_name ?: 'Walk-in Customer');
            $customerId = $row->customer_id ? (int) $row->customer_id : null;
            $isWalkIn = $this->isWalkInCustomer($customerId, $customerName);

            $grossTotal = max((float) ($row->total_amount ?? 0), (float) ($row->grand_total ?? 0));
            $tax = max(0.0, (float) ($row->tax_amount ?? 0));

            $grossSubtotal = (float) ($row->subtotal ?? 0);
            if ($grossSubtotal <= 0 && $grossTotal > 0) {
                $grossSubtotal = max(0.0, $grossTotal - $tax);
            }
            if ($grossSubtotal <= 0 && isset($itemFallbackMap[$row->id])) {
                $grossSubtotal = $itemFallbackMap[$row->id]['subtotal'];
            }

            $discount = max(0.0, (float) ($row->discount_amount ?? 0));
            if ($discount <= 0) {
                $discount = max(0.0, (float) ($row->general_discount_amount ?? 0));
            }
            if ($discount <= 0 && isset($itemFallbackMap[$row->id])) {
                $discount = $itemFallbackMap[$row->id]['discount'];
            }
            $discount = min($discount, $grossSubtotal);
            $netTaxableSales = max(0.0, $grossSubtotal - $discount);

            $headerPaid = max(
                (float) ($row->paid_amount ?? 0),
                (float) ($row->payment_received ?? 0)
            );
            $allocatedPaid = (float) ($linkedPayments[$row->id] ?? 0.0);
            $paidAmount = min($grossTotal, max($headerPaid, $allocatedPaid));
            if (strtolower((string) ($row->status ?? '')) === 'paid' && $paidAmount <= 0 && $grossTotal > 0) {
                $paidAmount = $grossTotal;
            }
            $dueAmount = max(0.0, $grossTotal - $paidAmount);

            $statusLower = strtolower(trim((string) ($row->status ?? 'issued')));
            $dueDateStr = $row->due_date ? substr((string) $row->due_date, 0, 10) : null;
            $isOverdue = $dueAmount > 0.01 && $dueDateStr !== null && $dueDateStr < $todayStr;

            if ($statusLower === 'paid' || $dueAmount <= 0.01) {
                $paymentBucket = 'paid';
            } elseif ($paidAmount > 0.01) {
                $paymentBucket = 'partial';
            } elseif ($isOverdue || $statusLower === 'overdue') {
                $paymentBucket = 'overdue';
            } else {
                $paymentBucket = 'unpaid';
            }

            $salespersonId = (int) ($row->salesperson_id ?? $row->created_by ?? $row->customer_salesperson_id ?? 0);

            return (object) [
                'id'                      => (int) $row->id,
                'company_id'              => (int) $row->company_id,
                'branch_id'               => $row->branch_id ? (int) $row->branch_id : null,
                'customer_id'             => $customerId,
                'is_walk_in'              => $isWalkIn,
                'customer_name'           => $customerName,
                'customer_type'           => $row->customer_type ?: 'customer',
                'customer_phone'          => $row->customer_phone ?: $row->customer_contact_no ?: null,
                'whatsapp_number'         => $row->customer_whatsapp_number ?: $row->customer_phone ?: $row->customer_contact_no,
                'whatsapp_consent_status' => $row->customer_whatsapp_consent_status ?? 'unconfirmed',
                'invoice_no'              => (string) ($row->invoice_no ?? ('INV-' . $row->id)),
                'effective_date'          => substr((string) $row->effective_date, 0, 10),
                'due_date'                => $dueDateStr,
                'status'                  => $statusLower,
                'payment_bucket'          => $paymentBucket,
                'is_overdue'              => $isOverdue,
                'gross_subtotal'          => round($grossSubtotal, 2),
                'discount_amount'         => round($discount, 2),
                'net_taxable_sales'       => round($netTaxableSales, 2),
                'tax_amount'              => round($tax, 2),
                'gross_total'             => round($grossTotal, 2),
                'paid_amount'             => round($paidAmount, 2),
                'due_amount'              => round($dueAmount, 2),
                'salesperson_id'          => $salespersonId > 0 ? $salespersonId : null,
            ];
        });
    }

    /**
     * Map of invoice_id => summed inward non-cancelled payments.
     *
     * @param array<int, int> $invoiceIds
     * @return array<int, float>
     */
    public function getLinkedInvoicePaymentsMap(array $invoiceIds): array
    {
        if (empty($invoiceIds) || !$this->hasTable('payments') || !$this->hasColumn('payments', 'invoice_id')) {
            return [];
        }

        $q = DB::table('payments')
            ->whereIn('invoice_id', $invoiceIds);

        if ($this->hasColumn('payments', 'deleted_at')) {
            $q->whereNull('deleted_at');
        }
        if ($this->hasColumn('payments', 'payment_direction')) {
            $q->where(function ($w) {
                $w->where('payment_direction', 'inward')
                  ->orWhereNull('payment_direction')
                  ->orWhere('payment_direction', '');
            });
        }
        if ($this->hasColumn('payments', 'status')) {
            $q->whereRaw("LOWER(COALESCE(status, 'completed')) NOT IN ('cancelled', 'failed', 'void')");
        }

        $rows = $q->groupBy('invoice_id')
            ->select('invoice_id', DB::raw('SUM(amount) as paid_sum'))
            ->get();

        $map = [];
        foreach ($rows as $row) {
            $map[(int) $row->invoice_id] = round((float) $row->paid_sum, 2);
        }
        return $map;
    }

    /**
     * Fallback item-level subtotal & discount sums for legacy invoices.
     *
     * @param array<int, int> $invoiceIds
     * @return array<int, array{subtotal: float, discount: float}>
     */
    protected function getInvoiceItemFallbackMap(array $invoiceIds): array
    {
        if (empty($invoiceIds) || !$this->hasTable('invoice_items')) {
            return [];
        }

        $rows = DB::table('invoice_items')
            ->whereIn('invoice_id', $invoiceIds)
            ->groupBy('invoice_id')
            ->select(
                'invoice_id',
                DB::raw('SUM(CASE WHEN COALESCE(subtotal, 0) > 0 THEN subtotal ELSE COALESCE(quantity, 0) * COALESCE(unit_price, 0) END) as item_sub'),
                DB::raw('SUM(COALESCE(discount_amount, 0)) as item_disc')
            )
            ->get();

        $map = [];
        foreach ($rows as $row) {
            $map[(int) $row->invoice_id] = [
                'subtotal' => round((float) ($row->item_sub ?? 0), 2),
                'discount' => round((float) ($row->item_disc ?? 0), 2),
            ];
        }
        return $map;
    }

    /**
     * Get qualifying sales returns & credit notes for the period and scope.
     *
     * @return array{total_taxable: float, total_gross: float, count: int, by_customer: array<int, float>, by_period: array<string, float>, rows: \Illuminate\Support\Collection<int, object>}
     */
    public function getSalesReturnsAndCreditNotesSummary(
        ?int $companyId,
        ?int $branchId,
        Carbon $from,
        Carbon $to,
        ?int $customerId = null,
        string $groupBy = 'monthly'
    ): array {
        $rows = collect();

        if ($this->hasTable('sales_returns')) {
            $hasCompany = $this->hasColumn('sales_returns', 'company_id');
            $hasBranch = $this->hasColumn('sales_returns', 'branch_id');
            $hasTaxable = $this->hasColumn('sales_returns', 'taxable_amount');
            $hasSubtotal = $this->hasColumn('sales_returns', 'subtotal');
            $hasGrand = $this->hasColumn('sales_returns', 'grand_total');
            $hasDeleted = $this->hasColumn('sales_returns', 'deleted_at');

            $q = DB::table('sales_returns')
                ->leftJoin('warehouses', 'warehouses.id', '=', 'sales_returns.warehouse_id')
                ->whereRaw("LOWER(COALESCE(sales_returns.status, 'completed')) NOT IN ('draft', 'cancelled', 'void')")
                ->whereDate('sales_returns.return_date', '>=', $from->toDateString())
                ->whereDate('sales_returns.return_date', '<=', $to->toDateString());

            if ($hasDeleted) {
                $q->whereNull('sales_returns.deleted_at');
            }
            if ($customerId) {
                $q->where('sales_returns.customer_id', $customerId);
            }
            if ($companyId !== null) {
                if ($hasCompany) {
                    $q->where(function ($w) use ($companyId) {
                        $w->where('sales_returns.company_id', $companyId)
                          ->orWhere(function ($w2) use ($companyId) {
                              $w2->whereNull('sales_returns.company_id')
                                 ->where('warehouses.company_id', $companyId);
                          });
                    });
                } else {
                    $q->where('warehouses.company_id', $companyId);
                }
            }
            if ($branchId !== null && $hasBranch) {
                $q->where('sales_returns.branch_id', $branchId);
            }

            $taxableExpr = $hasTaxable
                ? ($hasSubtotal ? 'CASE WHEN COALESCE(sales_returns.taxable_amount, 0) > 0 THEN sales_returns.taxable_amount WHEN COALESCE(sales_returns.subtotal, 0) > 0 THEN sales_returns.subtotal ELSE COALESCE(sales_returns.total_amount, 0) END' : 'CASE WHEN COALESCE(sales_returns.taxable_amount, 0) > 0 THEN sales_returns.taxable_amount ELSE COALESCE(sales_returns.total_amount, 0) END')
                : 'COALESCE(sales_returns.total_amount, 0)';
            $grossExpr = $hasGrand
                ? 'CASE WHEN COALESCE(sales_returns.grand_total, 0) > 0 THEN sales_returns.grand_total ELSE COALESCE(sales_returns.total_amount, 0) END'
                : 'COALESCE(sales_returns.total_amount, 0)';

            $srRows = $q->select(
                'sales_returns.id',
                'sales_returns.customer_id',
                'sales_returns.return_date as effective_date',
                DB::raw("{$taxableExpr} as taxable_val"),
                DB::raw("{$grossExpr} as gross_val")
            )->get();

            foreach ($srRows as $r) {
                $rows->push((object) [
                    'source'         => 'sales_return',
                    'customer_id'    => $r->customer_id ? (int) $r->customer_id : null,
                    'effective_date' => substr((string) $r->effective_date, 0, 10),
                    'taxable_amount' => max(0.0, (float) $r->taxable_val),
                    'gross_amount'   => max(0.0, (float) $r->gross_val),
                ]);
            }
        }

        if ($this->hasTable('credit_notes')) {
            $cnDateCol = $this->hasColumn('credit_notes', 'credit_note_date')
                ? 'credit_note_date'
                : ($this->hasColumn('credit_notes', 'date') ? 'date' : 'created_at');
            $cnAmtCol = $this->hasColumn('credit_notes', 'total_amount') ? 'total_amount' : 'amount';

            $q = DB::table('credit_notes')
                ->whereDate($cnDateCol, '>=', $from->toDateString())
                ->whereDate($cnDateCol, '<=', $to->toDateString());

            if ($this->hasColumn('credit_notes', 'deleted_at')) {
                $q->whereNull('deleted_at');
            }
            if ($this->hasColumn('credit_notes', 'status')) {
                $q->whereRaw("LOWER(COALESCE(status, 'issued')) NOT IN ('draft', 'cancelled', 'void')");
            }
            if ($companyId !== null && $this->hasColumn('credit_notes', 'company_id')) {
                $q->where('company_id', $companyId);
            }
            if ($branchId !== null && $this->hasColumn('credit_notes', 'branch_id')) {
                $q->where('branch_id', $branchId);
            }
            if ($customerId && $this->hasColumn('credit_notes', 'customer_id')) {
                $q->where('customer_id', $customerId);
            }

            $taxableCnCol = $this->hasColumn('credit_notes', 'taxable_amount') ? 'taxable_amount' : $cnAmtCol;
            foreach ($q->select('customer_id', "{$cnDateCol} as effective_date", "{$taxableCnCol} as taxable_val", "{$cnAmtCol} as gross_val")->get() as $r) {
                $rows->push((object) [
                    'source'         => 'credit_note',
                    'customer_id'    => $r->customer_id ? (int) $r->customer_id : null,
                    'effective_date' => substr((string) $r->effective_date, 0, 10),
                    'taxable_amount' => max(0.0, (float) $r->taxable_val),
                    'gross_amount'   => max(0.0, (float) $r->gross_val),
                ]);
            }
        }

        $byCustomer = [];
        $byPeriod = [];
        $totalTaxable = 0.0;
        $totalGross = 0.0;

        foreach ($rows as $row) {
            $totalTaxable += $row->taxable_amount;
            $totalGross += $row->gross_amount;
            if ($row->customer_id) {
                $byCustomer[$row->customer_id] = ($byCustomer[$row->customer_id] ?? 0.0) + $row->taxable_amount;
            }
            $bucket = $this->formatPeriodKey($row->effective_date, $groupBy);
            $byPeriod[$bucket] = ($byPeriod[$bucket] ?? 0.0) + $row->taxable_amount;
        }

        return [
            'total_taxable' => round($totalTaxable, 2),
            'total_gross'   => round($totalGross, 2),
            'count'         => $rows->count(),
            'by_customer'   => array_map(fn ($v) => round($v, 2), $byCustomer),
            'by_period'     => array_map(fn ($v) => round($v, 2), $byPeriod),
            'rows'          => $rows,
        ];
    }

    /**
     * Sum actual inward cash/bank collections (payments) in date window.
     */
    public function getInwardCollections(
        ?int $companyId,
        ?int $branchId,
        Carbon $from,
        Carbon $to,
        string $groupBy = 'monthly',
        ?int $customerId = null
    ): array {
        if (!$this->hasTable('payments')) {
            return ['total' => 0.0, 'by_period' => [], 'by_method' => [], 'by_customer' => []];
        }

        $dateCol = $this->hasColumn('payments', 'transaction_date') ? 'transaction_date' : 'created_at';
        $q = DB::table('payments')
            ->leftJoin('invoices', 'invoices.id', '=', 'payments.invoice_id')
            ->whereDate("payments.{$dateCol}", '>=', $from->toDateString())
            ->whereDate("payments.{$dateCol}", '<=', $to->toDateString());

        if ($this->hasColumn('payments', 'deleted_at')) {
            $q->whereNull('payments.deleted_at');
        }
        if ($this->hasColumn('payments', 'payment_direction')) {
            $q->where(function ($w) {
                $w->where('payments.payment_direction', 'inward')
                  ->orWhereNull('payments.payment_direction')
                  ->orWhere('payments.payment_direction', '');
            });
        }
        if ($this->hasColumn('payments', 'status')) {
            $q->whereRaw("LOWER(COALESCE(payments.status, 'completed')) NOT IN ('cancelled', 'failed', 'void')");
        }
        if ($companyId !== null && $this->hasColumn('payments', 'company_id')) {
            $q->where('payments.company_id', $companyId);
        }
        if ($branchId !== null && $this->hasColumn('payments', 'branch_id')) {
            $q->where('payments.branch_id', $branchId);
        }
        if ($customerId) {
            $q->where(function ($w) use ($customerId) {
                if ($this->hasColumn('payments', 'customer_id')) {
                    $w->where('payments.customer_id', $customerId)
                      ->orWhere('invoices.customer_id', $customerId);
                } else {
                    $w->where('invoices.customer_id', $customerId);
                }
            });
        }

        $selects = [
            "payments.{$dateCol} as tx_date",
            'payments.amount',
            'payments.payment_method',
            'invoices.customer_id as inv_customer_id',
        ];
        if ($this->hasColumn('payments', 'customer_id')) {
            $selects[] = 'payments.customer_id as pay_customer_id';
        }

        $rows = $q->select($selects)->get();

        $total = 0.0;
        $byPeriod = [];
        $byMethod = [];
        $byCustomer = [];

        foreach ($rows as $row) {
            $amt = max(0.0, (float) ($row->amount ?? 0));
            $total += $amt;

            $d = substr((string) $row->tx_date, 0, 10);
            $bucket = $this->formatPeriodKey($d, $groupBy);
            $byPeriod[$bucket] = ($byPeriod[$bucket] ?? 0.0) + $amt;

            $method = strtolower(trim((string) ($row->payment_method ?: 'other')));
            if (!isset($byMethod[$method])) {
                $byMethod[$method] = ['method' => $method, 'amount' => 0.0, 'count' => 0];
            }
            $byMethod[$method]['amount'] += $amt;
            $byMethod[$method]['count']++;

            $cid = (int) ($row->pay_customer_id ?? $row->inv_customer_id ?? 0);
            if ($cid > 0) {
                $byCustomer[$cid] = ($byCustomer[$cid] ?? 0.0) + $amt;
            }
        }

        return [
            'total'       => round($total, 2),
            'by_period'   => array_map(fn ($v) => round($v, 2), $byPeriod),
            'by_method'   => array_values(array_map(fn ($m) => [
                'method' => $m['method'],
                'amount' => round($m['amount'], 2),
                'count'  => $m['count'],
            ], $byMethod)),
            'by_customer' => array_map(fn ($v) => round($v, 2), $byCustomer),
        ];
    }

    /**
     * Build map of all registered (non-walk-in) customers' first-ever qualifying invoice date
     * and lifetime invoice count up to $asOfDate (within company/branch scope).
     *
     * @return array<int, array{first_date: string, last_date: string, count_up_to: int, count_before_from: int, lifetime_count: int, lifetime_net_sales: float, lifetime_gross_total: float}>
     */
    public function getCustomerHistoryIndex(
        ?int $companyId,
        ?int $branchId,
        Carbon $from,
        Carbon $to
    ): array {
        $dateExpr = $this->invoiceDateExpression('invoices');

        $q = $this->qualifyingInvoicesQuery($companyId, $branchId)
            ->join('customers', 'customers.id', '=', 'invoices.customer_id')
            ->whereNull('customers.deleted_at')
            ->whereNotNull('invoices.customer_id')
            ->whereRaw("{$dateExpr} <= ?", [$to->toDateString()])
            ->select(
                'invoices.customer_id',
                'customers.name as customer_name',
                DB::raw("{$dateExpr} as effective_date"),
                'invoices.subtotal',
                'invoices.discount_amount',
                'invoices.tax_amount',
                'invoices.total_amount'
            );

        $fromStr = $from->toDateString();
        $index = [];

        foreach ($q->get() as $row) {
            $cid = (int) $row->customer_id;
            if ($this->isWalkInCustomer($cid, $row->customer_name)) {
                continue;
            }

            $date = substr((string) $row->effective_date, 0, 10);
            $gross = (float) ($row->total_amount ?? 0);
            $sub = (float) ($row->subtotal ?? 0);
            if ($sub <= 0 && $gross > 0) {
                $sub = max(0.0, $gross - (float) ($row->tax_amount ?? 0));
            }
            $disc = min(max(0.0, (float) ($row->discount_amount ?? 0)), $sub);
            $net = max(0.0, $sub - $disc);

            if (!isset($index[$cid])) {
                $index[$cid] = [
                    'first_date'          => $date,
                    'last_date'           => $date,
                    'count_up_to'         => 0,
                    'count_before_from'   => 0,
                    'count_in_period'     => 0,
                    'lifetime_net_sales'  => 0.0,
                    'lifetime_gross_total'=> 0.0,
                ];
            }

            if ($date < $index[$cid]['first_date']) {
                $index[$cid]['first_date'] = $date;
            }
            if ($date > $index[$cid]['last_date']) {
                $index[$cid]['last_date'] = $date;
            }
            $index[$cid]['count_up_to']++;
            if ($date < $fromStr) {
                $index[$cid]['count_before_from']++;
            } else {
                $index[$cid]['count_in_period']++;
            }
            $index[$cid]['lifetime_net_sales'] += $net;
            $index[$cid]['lifetime_gross_total'] += $gross;
        }

        return $index;
    }

    /**
     * Format a YYYY-MM-DD date string into daily/weekly/monthly/quarterly/yearly bucket key.
     */
    public function formatPeriodKey(string $dateStr, string $groupBy = 'monthly'): string
    {
        $c = Carbon::parse($dateStr, $this->timezone());
        return match ($groupBy) {
            'daily'     => $c->format('Y-m-d'),
            'weekly'    => $c->copy()->startOfWeek()->format('Y-m-d'),
            'quarterly' => $c->year . '-Q' . $c->quarter,
            'yearly'    => (string) $c->year,
            default     => $c->format('Y-m'),
        };
    }

    /**
     * Generate continuous time-series bucket keys between $from and $to.
     *
     * @return array<int, string>
     */
    public function generatePeriodBuckets(Carbon $from, Carbon $to, string $groupBy = 'monthly'): array
    {
        $buckets = [];
        $step = match ($groupBy) {
            'daily'     => '1 day',
            'weekly'    => '1 week',
            'quarterly' => '3 months',
            'yearly'    => '1 year',
            default     => '1 month',
        };

        $start = match ($groupBy) {
            'daily'     => $from->copy()->startOfDay(),
            'weekly'    => $from->copy()->startOfWeek(),
            'quarterly' => $from->copy()->startOfQuarter(),
            'yearly'    => $from->copy()->startOfYear(),
            default     => $from->copy()->startOfMonth(),
        };

        $period = CarbonPeriod::create($start, $step, $to);
        foreach ($period as $dt) {
            $key = $this->formatPeriodKey($dt->toDateString(), $groupBy);
            if (!in_array($key, $buckets, true)) {
                $buckets[] = $key;
            }
        }

        $endKey = $this->formatPeriodKey($to->toDateString(), $groupBy);
        if (!in_array($endKey, $buckets, true)) {
            $buckets[] = $endKey;
        }

        return $buckets;
    }

    /**
     * Compute real customer outstanding balances reusing CustomerBalanceService.
     *
     * @param array<int, int> $customerIds
     * @return array<int, float>
     */
    public function computeCustomerOutstandingMap(array $customerIds): array
    {
        if (empty($customerIds)) {
            return [];
        }
        $customers = \App\Models\Customer::whereIn('id', $customerIds)->get();
        return CustomerBalanceService::computeOutstandingMap($customers);
    }
}
