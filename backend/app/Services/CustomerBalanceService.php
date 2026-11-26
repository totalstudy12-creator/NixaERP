<?php

namespace App\Services;

use App\Models\Customer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Throwable;

class CustomerBalanceService
{
    private static array $pickedAmountColumnCache = [];
    private static array $tableColumnsCache = [];
    private static array $existingTableCache = [];

    /**
     * Compute canonical, real outstanding balance for a collection/array of customers.
     *
     * outstanding = opening_balance
     *             + Σ invoices.unpaid_balance   (excluding paid, cancelled, draft, void)
     *             − Σ unallocated_payments      (inward payments where invoice_id is null)
     *             − Σ credit_notes.total_amount (excluding draft, cancelled, void)
     *             − Σ sales_returns.total_amount
     *
     * @param  iterable|array  $customers
     * @return array<int, float>  [customer_id => outstanding_amount]
     */
    public static function computeOutstandingMap(iterable $customers): array
    {
        $ids = [];
        $map = [];
        foreach ($customers as $c) {
            $cid = (int) $c->id;
            $ids[] = $cid;
            $map[$cid] = (float) ($c->opening_balance ?? 0);
        }

        if (empty($ids)) {
            return [];
        }

        $invoiceTable = self::firstExistingTable(['invoices', 'sales_invoices']);
        $paymentTable = self::firstExistingTable([
            'payments', 'payment_transactions', 'receipts',
            'customer_payments', 'payment_entries',
        ]);
        $creditTable  = self::firstExistingTable(['credit_notes', 'sales_credit_notes', 'credit_memos']);
        $returnTable  = self::firstExistingTable(['sales_returns', 'returns', 'sales_return']);

        // ── 1. Unpaid Invoices (+) ──
        if ($invoiceTable) {
            try {
                $invCols = self::tableColumns($invoiceTable);
                $fk = self::pickColumn($invCols, ['customer_id', 'dealer_id', 'distributor_id', 'party_id', 'client_id']);
                $totalCol = self::pickColumn($invCols, ['total_amount', 'grand_total', 'net_amount', 'amount', 'total']);
                $paidCol = self::pickColumn($invCols, ['paid_amount', 'payment_received', 'payment_amount']);
                $balanceCol = self::pickColumn($invCols, ['balance_amount']);

                if ($fk && $totalCol) {
                    $q = DB::table($invoiceTable)
                        ->whereIn($fk, $ids);

                    if (isset($invCols['deleted_at'])) {
                        $q->whereNull('deleted_at');
                    }
                    if (isset($invCols['status'])) {
                        $q->whereNotIn('status', ['paid', 'draft', 'cancelled', 'void']);
                    }

                    $invoiceRows = $q->get();
                    $unpaidInvIds = $invoiceRows->pluck('id')->filter()->all();

                    // Pre-aggregate payments linked to these invoices
                    $invPayments = [];
                    if ($paymentTable && !empty($unpaidInvIds) && self::hasTableColumn($paymentTable, 'invoice_id')) {
                        $payQ = DB::table($paymentTable)->whereIn('invoice_id', $unpaidInvIds);
                        if (self::hasTableColumn($paymentTable, 'deleted_at')) {
                            $payQ->whereNull('deleted_at');
                        }
                        if (self::hasTableColumn($paymentTable, 'payment_direction')) {
                            $payQ->where(function ($w) {
                                $w->where('payment_direction', 'inward')
                                  ->orWhereNull('payment_direction');
                            });
                        }
                        if (self::hasTableColumn($paymentTable, 'status')) {
                            $payQ->where('status', '!=', 'cancelled');
                        }
                        $invPayments = $payQ->groupBy('invoice_id')
                            ->select('invoice_id', DB::raw('SUM(amount) as paid_sum'))
                            ->pluck('paid_sum', 'invoice_id')
                            ->all();
                    }

                    foreach ($invoiceRows as $row) {
                        $cid = (int) $row->{$fk};
                        if (!isset($map[$cid])) continue;

                        $tot = max(
                            (float) ($row->total_amount ?? 0),
                            (float) ($row->grand_total ?? 0),
                            (float) ($row->{$totalCol} ?? 0)
                        );
                        $recPaid = (float) ($paidCol ? ($row->{$paidCol} ?? 0) : 0);
                        $lnkPaid = (float) ($invPayments[$row->id] ?? 0);
                        $paid = max($recPaid, $lnkPaid);

                        $bal = 0.0;
                        if ($balanceCol && (float) ($row->{$balanceCol} ?? 0) > 0 && $lnkPaid == 0) {
                            $bal = (float) $row->{$balanceCol};
                        } else {
                            $bal = max(0.0, $tot - $paid);
                        }

                        $map[$cid] += $bal;
                    }
                }
            } catch (Throwable $e) {
                Log::debug('CustomerBalanceService invoices calculation skipped', ['error' => $e->getMessage()]);
            }
        }

        // ── 2. Unallocated Payments (−) ──
        // Payments not linked to a specific invoice (e.g. advance receipts or on-account payments)
        if ($paymentTable) {
            try {
                $payCols = self::tableColumns($paymentTable);
                $payFk = self::pickColumn($payCols, ['customer_id', 'dealer_id', 'distributor_id', 'party_id', 'client_id']);
                $payAmountCol = self::pickColumn($payCols, ['amount', 'total_amount', 'paid_amount', 'value']);

                if ($payFk && $payAmountCol) {
                    $q = DB::table($paymentTable)
                        ->whereIn($payFk, $ids);

                    if (isset($payCols['deleted_at'])) {
                        $q->whereNull('deleted_at');
                    }
                    // Only inward payments
                    foreach (['payment_direction', 'direction'] as $dirCol) {
                        if (isset($payCols[$dirCol])) {
                            $q->where(function ($w) use ($dirCol) {
                                $w->where($dirCol, 'inward')
                                  ->orWhereNull($dirCol)
                                  ->orWhere($dirCol, '');
                            });
                            break;
                        }
                    }
                    // Only count payments where invoice_id is null/0 (unallocated)
                    // (because invoice payments are already accounted for in invoice unpaid balance above)
                    if (isset($payCols['invoice_id'])) {
                        $q->where(function ($w) {
                            $w->whereNull('invoice_id')->orWhere('invoice_id', 0);
                        });
                    }

                    $q->select($payFk, DB::raw("SUM(`{$payAmountCol}`) as total_unallocated"))
                      ->groupBy($payFk);

                    foreach ($q->get() as $row) {
                        $cid = (int) $row->{$payFk};
                        if (isset($map[$cid])) {
                            $map[$cid] -= (float) $row->total_unallocated;
                        }
                    }
                }
            } catch (Throwable $e) {
                Log::debug('CustomerBalanceService payments calculation skipped', ['error' => $e->getMessage()]);
            }
        }

        // ── 3. Credit Notes (−) ──
        if ($creditTable) {
            self::applyGroupedSum(
                $map, $ids, $creditTable,
                ['customer_id', 'dealer_id', 'distributor_id', 'party_id'],
                ['total_amount', 'grand_total', 'amount', 'total'],
                -1,
                function ($query, array $cols) {
                    if (isset($cols['status'])) {
                        $query->whereNotIn('status', ['draft', 'cancelled', 'void']);
                    }
                }
            );
        }

        // ── 4. Sales Returns (−) ──
        if ($returnTable) {
            self::applyGroupedSum(
                $map, $ids, $returnTable,
                ['customer_id', 'dealer_id', 'distributor_id', 'party_id'],
                ['total_amount', 'grand_total', 'amount', 'total'],
                -1
            );
        }

        foreach ($map as $cid => $value) {
            $map[$cid] = round($value, 2);
        }

        return $map;
    }

    private static function applyGroupedSum(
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
            $columns = self::tableColumns($table);
            $fk = self::pickColumn($columns, $fkCandidates);
            if (!$fk) return;

            $amountCol = self::pickAmountColumn($table, $amountCandidates);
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

    private static function pickColumn(array $columns, array $candidates): ?string
    {
        foreach ($candidates as $col) {
            if (isset($columns[$col])) return $col;
        }
        return null;
    }

    private static function pickAmountColumn(string $table, array $candidates): ?string
    {
        $cacheKey = $table . ':' . implode(',', $candidates);
        if (array_key_exists($cacheKey, self::$pickedAmountColumnCache)) {
            return self::$pickedAmountColumnCache[$cacheKey];
        }

        $columns = self::tableColumns($table);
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
            }
        }
        return self::$pickedAmountColumnCache[$cacheKey] = $existing[0];
    }

    private static function hasTableColumn(string $table, string $column): bool
    {
        return isset(self::tableColumns($table)[$column]);
    }

    private static function tableColumns(string $table): array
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

    private static function firstExistingTable(array $candidates): ?string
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
}
