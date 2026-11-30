<?php

namespace App\Services\Wuapi;

use App\Models\Invoice;
use App\Models\Setting;
use App\Models\WhatsAppMessage;
use Exception;

class WuapiInvoiceNotificationService
{
    public function __construct(protected WuapiMessageService $messageService)
    {
    }

    /**
     * Send Sales Invoice via WhatsApp (PDF + summary text).
     */
    public function sendInvoice(Invoice $invoice, bool $isManual = false, ?string $targetNumber = null): WhatsAppMessage
    {
        if (!$isManual) {
            $autoSend = (bool) Setting::where('key', 'whatsapp_auto_send_invoices')->value('value');
            if (!$autoSend) {
                throw new Exception("Automatic invoice sending via WhatsApp is disabled.");
            }
        }

        // Skip draft or cancelled invoices unless explicitly manual
        if (!$isManual && in_array(strtolower($invoice->status), ['draft', 'cancelled'])) {
            throw new Exception("Invoices in '{$invoice->status}' status cannot be dispatched.");
        }

        $customer = $invoice->customer;
        $recipientNumber = $targetNumber
            ?: ($invoice->phone_no ?: ($invoice->contact_no ?: ($customer?->effective_whats_app_number ?: $customer?->phone)));

        if (empty($recipientNumber)) {
            throw new Exception("Recipient phone number is missing for Invoice #{$invoice->invoice_no}.");
        }

        if ($customer && !$customer->hasWhatsAppConsent()) {
            throw new Exception("Customer has opted out of WhatsApp messages.");
        }

        // Format message
        $companyName = $invoice->company->name ?? Setting::where('key', 'company_name')->value('value') ?? 'NixaERP';
        $customerName = $invoice->customer_name ?: ($customer->name ?? 'Valued Customer');
        $invoiceUrl = $invoice->public_token ? url("/public/invoices/{$invoice->public_token}") : url("/invoices/{$invoice->id}");

        $caption = "Dear {$customerName},\n\n"
            . "Your Tax Invoice *#{$invoice->invoice_no}* for *INR " . number_format((float)$invoice->total_amount, 2) . "* has been generated.\n\n"
            . "• Date: " . ($invoice->invoice_date ?? now()->format('Y-m-d')) . "\n"
            . "• Due Date: " . ($invoice->due_date ?? 'Immediate') . "\n"
            . "• Status: " . strtoupper($invoice->status ?? 'UNPAID') . "\n"
            . "• View & Pay Online: {$invoiceUrl}\n\n"
            . "Please find your official tax invoice PDF attached.\n"
            . "Thank you for your business!\n— *{$companyName}*";

        // Generate PDF
        $invoice->loadMissing(['items', 'customer', 'company']);
        $pdfBinary = SimplePdfBuilder::generateInvoicePdf($invoice);
        $filename = "Invoice-" . preg_replace('/[^A-Za-z0-9_-]/', '_', $invoice->invoice_no) . ".pdf";

        return $this->messageService->sendDocument(
            $recipientNumber,
            $pdfBinary,
            $filename,
            $caption,
            [
                'customer'       => $customer,
                'company_id'     => $invoice->company_id,
                'branch_id'      => $invoice->branch_id,
                'category'       => 'invoice',
                'reference_type' => 'invoice',
                'reference_id'   => $invoice->id,
                'idempotency_key'=> 'wuapi-inv-' . $invoice->id . '-' . ($isManual ? time() : date('Ymd')),
            ]
        );
    }
}
