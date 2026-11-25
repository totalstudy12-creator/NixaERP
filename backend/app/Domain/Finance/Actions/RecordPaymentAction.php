<?php

namespace App\Domain\Finance\Actions;

use App\Models\BankAccount;
use App\Models\BankAccountTransaction;
use App\Models\Invoice;
use App\Models\Payment;
use App\Services\CashDrawerService;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

class RecordPaymentAction
{
    /**
     * Atomically record a payment, update invoice status, sync bank ledger, and sync physical cash drawer.
     *
     * @param array $data Validated and tenant-scoped payment data
     * @param int|null $cashDrawerId Optional cash drawer ID
     * @return Payment Newly created payment with relations loaded
     */
    public function execute(array $data, ?int $cashDrawerId = null): Payment
    {
        return DB::transaction(function () use ($data, $cashDrawerId) {
            // Auto-resolve default bank or cash account if not explicitly specified
            if (empty($data['bank_account_id']) && Schema::hasTable('bank_accounts')) {
                $targetType = ($data['payment_method'] ?? '') === 'cash' ? 'cash_drawer' : 'bank';
                $defaultAcc = BankAccount::where('company_id', $data['company_id'] ?? 1)
                    ->where('account_type', $targetType)
                    ->where('is_active', true)
                    ->orderByDesc('is_default')
                    ->first();
                if ($defaultAcc) {
                    $data['bank_account_id'] = $defaultAcc->id;
                }
            }

            $payment = Payment::create($data);

            if ($payment->invoice_id) {
                $this->updateInvoiceStatus((int) $payment->invoice_id);
            }

            // Sync with Bank Account & Ledger with row-level locking
            if (!empty($payment->bank_account_id) && Schema::hasTable('bank_accounts')) {
                $account = BankAccount::lockForUpdate()->find($payment->bank_account_id);
                if ($account) {
                    $amount = (float) $payment->amount;
                    if ($payment->payment_direction === 'inward') {
                        $account->current_balance += $amount;
                    } else {
                        $account->current_balance -= $amount;
                    }
                    $account->save();

                    BankAccountTransaction::create([
                        'company_id'       => $account->company_id,
                        'branch_id'        => $payment->branch_id ?: $account->branch_id,
                        'bank_account_id'  => $account->id,
                        'transaction_type' => $payment->payment_direction === 'inward' ? 'payment_in' : 'payment_out',
                        'amount'           => $amount,
                        'running_balance'  => $account->current_balance,
                        'transaction_date' => $payment->transaction_date ?: now()->toDateString(),
                        'reference_no'     => $payment->reference_no,
                        'description'      => "Payment #{$payment->id} ({$payment->payment_method}): " . ($payment->remarks ?: 'Invoice payment'),
                        'payment_id'       => $payment->id,
                        'counterparty'     => $payment->bank_name ?: 'Customer/Supplier',
                        'status'           => $payment->status === 'reconciled' ? 'reconciled' : 'cleared',
                        'created_by'       => Auth::id(),
                    ]);
                }
            }

            // Automatic integration: Sync with physical Cash Drawer if cash payment
            try {
                if (strtolower((string) $payment->payment_method) === 'cash') {
                    app(CashDrawerService::class)->syncPayment($payment, $cashDrawerId);
                }
            } catch (\Throwable $e) {
                Log::warning('CashDrawer sync warning: ' . $e->getMessage());
            }

            return $payment->load(['company', 'invoice', 'branch', 'bankAccount']);
        });
    }

    private function updateInvoiceStatus(int $invoiceId): void
    {
        $invoice = Invoice::with('payments')->find($invoiceId);
        if (! $invoice) {
            return;
        }

        $paidAmount = (float) $invoice->payments()
            ->where('payment_direction', 'inward')
            ->sum('amount');

        $totalAmount = (float) $invoice->total_amount;

        if ($paidAmount >= $totalAmount && $totalAmount > 0) {
            $invoice->status = 'paid';
        } elseif ($paidAmount > 0) {
            $invoice->status = 'partial';
        } else {
            $invoice->status = 'pending';
        }

        $invoice->save();
    }
}
