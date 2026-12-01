<?php

namespace App\Services\Wuapi;

use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Setting;
use App\Models\WhatsAppMessage;
use Exception;

class WuapiLedgerNotificationService
{
    public function __construct(protected WuapiMessageService $messageService)
    {
    }

    /**
     * Send Customer Ledger / Statement of Account via WhatsApp (PDF + summary).
     */
    public function sendLedgerStatement(
        Customer $customer,
        ?string $startDate = null,
        ?string $endDate = null,
        ?string $targetNumber = null
    ): WhatsAppMessage {
        $phone = $targetNumber ?: ($customer->effective_whats_app_number ?: $customer->phone ?: $customer->contact_no);
        if (empty($phone)) {
            throw new Exception("Recipient phone number is missing for customer {$customer->name}.");
        }

        if (!$customer->hasWhatsAppConsent()) {
            throw new Exception("Customer has opted out of WhatsApp messages.");
        }

        $startDate = $startDate ?: now()->startOfMonth()->format('Y-m-d');
        $endDate = $endDate ?: now()->format('Y-m-d');

        // Compile ledger entries
        $ledgerEntries = $this->compileLedgerEntries($customer, $startDate, $endDate);

        $companyName = Setting::where('key', 'company_name')->value('value') ?? 'NixaERP';
        $caption = "Dear *{$customer->name}*,\n\n"
            . "Please find attached your official *Statement of Account* for the period *{$startDate}* to *{$endDate}*.\n\n"
            . "• Current Outstanding Balance: *INR " . number_format((float)($customer->outstanding_amount ?? 0), 2) . "*\n\n"
            . "For any discrepancies or clarifications, please feel free to reach out to our accounts department.\n"
            . "Thank you for your continued partnership!\n— *{$companyName}*";

        $pdfBinary = SimplePdfBuilder::generateLedgerPdf($customer, $ledgerEntries, $startDate, $endDate);
        $filename = "Statement_" . preg_replace('/[^A-Za-z0-9_-]/', '_', $customer->name) . "_{$startDate}_{$endDate}.pdf";

        return $this->messageService->sendDocument(
            $phone,
            $pdfBinary,
            $filename,
            $caption,
            [
                'customer'       => $customer,
                'company_id'     => $customer->company_id,
                'branch_id'      => $customer->branch_id,
                'category'       => 'ledger',
                'reference_type' => 'customer',
                'reference_id'   => $customer->id,
                'idempotency_key'=> 'wuapi-ldg-' . $customer->id . '-' . md5($startDate . $endDate . time()),
            ]
        );
    }

    /**
     * Compile running ledger entries from invoices and payments
     */
    protected function compileLedgerEntries(Customer $customer, string $startDate, string $endDate): array
    {
        $entries = [];
        $runningBalance = (float) ($customer->opening_balance ?? 0);

        // Opening balance row
        $entries[] = [
            'date'            => $startDate,
            'reference_no'    => 'OP-BAL',
            'type'            => 'Opening Balance',
            'description'     => 'Account opening balance',
            'debit'           => $runningBalance > 0 ? $runningBalance : 0,
            'credit'          => $runningBalance < 0 ? abs($runningBalance) : 0,
            'running_balance' => $runningBalance,
        ];

        // Invoices
        $invoices = Invoice::where('customer_id', $customer->id)
            ->whereBetween('invoice_date', [$startDate, $endDate])
            ->whereNotIn('status', ['cancelled', 'draft'])
            ->orderBy('invoice_date', 'asc')
            ->get();

        foreach ($invoices as $inv) {
            $amount = (float) $inv->total_amount;
            $runningBalance += $amount;
            $entries[] = [
                'date'            => $inv->invoice_date ?? $inv->created_at->format('Y-m-d'),
                'reference_no'    => $inv->invoice_no,
                'type'            => 'Invoice',
                'description'     => 'Sales Invoice #' . $inv->invoice_no,
                'debit'           => $amount,
                'credit'          => 0,
                'running_balance' => $runningBalance,
            ];
        }

        // Payments (real column in payments table is transaction_date)
        $payments = Payment::where('customer_id', $customer->id)
            ->where('payment_direction', 'inward')
            ->where(function ($q) use ($startDate, $endDate) {
                $q->whereBetween('transaction_date', [$startDate, $endDate])
                  ->orWhere(function ($q2) use ($startDate, $endDate) {
                      $q2->whereNull('transaction_date')
                         ->whereBetween('created_at', [$startDate . ' 00:00:00', $endDate . ' 23:59:59']);
                  });
            })
            ->orderBy('transaction_date', 'asc')
            ->get();

        foreach ($payments as $pay) {
            $amount = (float) $pay->amount;
            $runningBalance -= $amount;
            $entries[] = [
                'date'            => $pay->transaction_date ?? $pay->payment_date ?? $pay->created_at->format('Y-m-d'),
                'reference_no'    => $pay->reference_no ?? ('REC-' . $pay->id),
                'type'            => 'Receipt',
                'description'     => 'Payment Received (' . ($pay->payment_method ?? 'Bank') . ')',
                'debit'           => 0,
                'credit'          => $amount,
                'running_balance' => $runningBalance,
            ];
        }

        // Sort by date
        usort($entries, fn($a, $b) => strcmp($a['date'], $b['date']));

        return $entries;
    }
}
