<?php

namespace App\Services\Wuapi;

use App\Models\Payment;
use App\Models\Setting;
use App\Models\WhatsAppMessage;
use Exception;

class WuapiPaymentReceiptService
{
    public function __construct(protected WuapiMessageService $messageService)
    {
    }

    /**
     * Send payment receipt acknowledgment via WhatsApp (PDF + summary).
     */
    public function sendReceipt(Payment $payment, bool $isManual = false, ?string $targetNumber = null): WhatsAppMessage
    {
        if (!$isManual) {
            $autoReceipts = (bool) Setting::where('key', 'whatsapp_auto_send_receipts')->value('value');
            if (!$autoReceipts) {
                throw new Exception("Automatic payment receipt sending via WhatsApp is disabled.");
            }
        }

        $customer = $payment->customer;
        $recipientNumber = $targetNumber
            ?: ($customer?->effective_whats_app_number ?: $customer?->phone ?: $customer?->contact_no);

        if (empty($recipientNumber)) {
            throw new Exception("Recipient phone number is missing for Payment #{$payment->id}.");
        }

        if ($customer && !$customer->hasWhatsAppConsent()) {
            throw new Exception("Customer has opted out of WhatsApp messages.");
        }

        $companyName = Setting::where('key', 'company_name')->value('value') ?? 'NixaERP';
        $customerName = $customer?->name ?? 'Valued Customer';
        $receiptNo = $payment->payment_number ?? $payment->reference_no ?? ('REC-' . $payment->id);
        $amountFormatted = number_format((float)$payment->amount, 2);
        $remainingBalance = number_format((float)($customer?->outstanding_amount ?? 0), 2);

        $caption = "Dear *{$customerName}*,\n\n"
            . "We gratefully acknowledge receipt of your payment of *INR {$amountFormatted}*.\n\n"
            . "• Receipt No: *#{$receiptNo}*\n"
            . "• Date: " . ($payment->payment_date ?? now()->format('Y-m-d')) . "\n"
            . "• Mode: " . strtoupper($payment->payment_method ?? 'Bank Transfer') . "\n"
            . "• Updated Outstanding Balance: *INR {$remainingBalance}*\n\n"
            . "Please find your official payment acknowledgment PDF attached.\n"
            . "Thank you for your business and timely settlement!\n— *{$companyName}*";

        $payment->loadMissing(['customer', 'company']);
        $pdfBinary = SimplePdfBuilder::generatePaymentReceiptPdf($payment);
        $filename = "Receipt_" . preg_replace('/[^A-Za-z0-9_-]/', '_', $receiptNo) . ".pdf";

        return $this->messageService->sendDocument(
            $recipientNumber,
            $pdfBinary,
            $filename,
            $caption,
            [
                'customer'       => $customer,
                'company_id'     => $payment->company_id,
                'branch_id'      => $payment->branch_id,
                'category'       => 'receipt',
                'reference_type' => 'payment',
                'reference_id'   => $payment->id,
                'idempotency_key'=> 'wuapi-rec-' . $payment->id . '-' . ($isManual ? time() : date('Ymd')),
            ]
        );
    }
}
