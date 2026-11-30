<?php

namespace App\Services\Fast2Sms;

use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Setting;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use RuntimeException;

class Fast2SmsService
{
    public function __construct(
        protected Fast2SmsClient $client
    ) {}

    /**
     * Get the default customizable SMS templates for the ERP.
     */
    public function getDefaultTemplates(): array
    {
        return [
            'invoice_created' => [
                'name'        => 'Invoice Generated',
                'description' => 'Sent to customer when a new invoice is created or finalized.',
                'route'       => 'q',
                'dlt_id'      => '',
                'dlt_sender'  => 'RAPTOR',
                'body'        => 'Dear {customer_name}, your invoice #{invoice_number} for Rs.{amount} has been generated. Due date: {due_date}. Thank you for your business! - {company_name}',
                'variables'   => ['{customer_name}', '{invoice_number}', '{amount}', '{due_date}', '{company_name}'],
            ],
            'payment_receipt' => [
                'name'        => 'Payment Receipt',
                'description' => 'Sent to customer when a payment is received.',
                'route'       => 'q',
                'dlt_id'      => '',
                'dlt_sender'  => 'RAPTOR',
                'body'        => 'Dear {customer_name}, we have received payment of Rs.{amount} for invoice #{invoice_number}. Current outstanding balance: Rs.{balance}. - {company_name}',
                'variables'   => ['{customer_name}', '{amount}', '{invoice_number}', '{balance}', '{company_name}'],
            ],
            'due_reminder' => [
                'name'        => 'Payment Due Reminder',
                'description' => 'Sent to remind customer of pending balance.',
                'route'       => 'q',
                'dlt_id'      => '',
                'dlt_sender'  => 'RAPTOR',
                'body'        => 'Dear {customer_name}, this is a gentle reminder that an amount of Rs.{balance} is due for invoice #{invoice_number}. Kindly arrange for early settlement. - {company_name}',
                'variables'   => ['{customer_name}', '{balance}', '{invoice_number}', '{company_name}'],
            ],
            'order_confirmation' => [
                'name'        => 'Order Confirmed',
                'description' => 'Sent to customer when a sales order is confirmed.',
                'route'       => 'q',
                'dlt_id'      => '',
                'dlt_sender'  => 'RAPTOR',
                'body'        => 'Dear {customer_name}, your order #{order_number} for Rs.{amount} has been confirmed and is being processed. - {company_name}',
                'variables'   => ['{customer_name}', '{order_number}', '{amount}', '{company_name}'],
            ],
            'low_stock_alert' => [
                'name'        => 'Low Stock Alert (Admin)',
                'description' => 'Sent to warehouse/admin when product stock drops below threshold.',
                'route'       => 'q',
                'dlt_id'      => '',
                'dlt_sender'  => 'RAPTOR',
                'body'        => 'Alert: Product "{product_name}" is running low on stock. Current balance: {current_stock} units. Please reorder promptly. - {company_name}',
                'variables'   => ['{product_name}', '{current_stock}', '{company_name}'],
            ],
            'otp_verification' => [
                'name'        => 'OTP Verification',
                'description' => 'Sent for mobile verification and secure access.',
                'route'       => 'otp',
                'dlt_id'      => '',
                'dlt_sender'  => '',
                'body'        => 'Your verification OTP for {company_name} is {otp}. Valid for 10 minutes. Do not share this code with anyone.',
                'variables'   => ['{otp}', '{company_name}'],
            ],
        ];
    }

    /**
     * Get saved templates merged with defaults.
     */
    public function getTemplates(): array
    {
        $defaults = $this->getDefaultTemplates();
        $saved = Setting::where('key', 'fast2sms_templates')->value('value');
        if (!empty($saved)) {
            try {
                $decoded = json_decode($saved, true);
                if (is_array($decoded)) {
                    foreach ($decoded as $key => $tpl) {
                        if (isset($defaults[$key])) {
                            $defaults[$key] = array_merge($defaults[$key], $tpl);
                        }
                    }
                }
            } catch (\Throwable) {}
        }

        return $defaults;
    }

    /**
     * Save customized templates.
     */
    public function saveTemplates(array $templates): void
    {
        Setting::updateOrCreate(
            ['key' => 'fast2sms_templates'],
            [
                'value'       => json_encode($templates),
                'group'       => 'notifications',
                'description' => 'Customized Fast2SMS notification message templates',
                'is_public'   => false,
            ]
        );
    }

    /**
     * Render a template with variable replacements.
     */
    public function renderTemplate(string $templateKey, array $replacements): array
    {
        $templates = $this->getTemplates();
        $tpl = $templates[$templateKey] ?? $this->getDefaultTemplates()[$templateKey] ?? null;

        if (!$tpl) {
            throw new RuntimeException("Fast2SMS template '{$templateKey}' was not found.");
        }

        $body = $tpl['body'];
        foreach ($replacements as $key => $val) {
            $placeholder = str_starts_with($key, '{') ? $key : '{' . $key . '}';
            $body = str_replace($placeholder, (string) $val, $body);
        }

        return [
            'body'       => $body,
            'route'      => $tpl['route'] ?? 'q',
            'dlt_id'     => $tpl['dlt_id'] ?? '',
            'dlt_sender' => $tpl['dlt_sender'] ?? 'RAPTOR',
        ];
    }

    /**
     * Send Invoice notification SMS to customer.
     */
    public function sendInvoiceSms(Invoice $invoice, ?string $customPhone = null): array
    {
        $customer = $invoice->customer;
        $phone = $customPhone ?: ($customer?->phone ?: $customer?->mobile);
        if (empty($phone)) {
            return ['success' => false, 'message' => 'Customer has no registered mobile number for SMS.'];
        }

        $invNo = $invoice->invoice_no ?: ($invoice->invoice_number ?: 'INV-' . $invoice->id);
        $companyName = Setting::where('key', 'company_name')->value('value') ?: 'RaptorERP';
        $rendered = $this->renderTemplate('invoice_created', [
            'customer_name'  => $customer?->name ?: 'Customer',
            'invoice_number' => $invNo,
            'amount'         => number_format((float) ($invoice->total_amount ?? $invoice->grand_total ?? 0), 2),
            'due_date'       => $invoice->due_date ? date('d-m-Y', strtotime($invoice->due_date)) : 'Upon Receipt',
            'company_name'   => $companyName,
        ]);

        return $this->sendFormattedSms(
            $phone,
            $rendered,
            "Invoice #{$invNo}",
            $invoice->company_id ?? null
        );
    }

    /**
     * Send Payment Receipt SMS to customer.
     */
    public function sendPaymentReceiptSms(Payment $payment, ?string $customPhone = null): array
    {
        $customer = $payment->customer;
        $phone = $customPhone ?: ($customer?->phone ?: $customer?->mobile);
        if (empty($phone)) {
            return ['success' => false, 'message' => 'Customer has no registered mobile number for SMS.'];
        }

        $companyName = Setting::where('key', 'company_name')->value('value') ?: 'RaptorERP';
        $rendered = $this->renderTemplate('payment_receipt', [
            'customer_name'  => $customer?->name ?: 'Customer',
            'amount'         => number_format((float) $payment->amount, 2),
            'invoice_number' => $payment->invoice?->invoice_no ?: ($payment->invoice?->invoice_number ?: ($payment->reference_number ?: 'N/A')),
            'balance'        => number_format((float) ($customer?->balance ?? 0), 2),
            'company_name'   => $companyName,
        ]);

        return $this->sendFormattedSms(
            $phone,
            $rendered,
            "Payment Receipt #{$payment->payment_number}",
            $payment->company_id ?? null
        );
    }

    /**
     * Send Outstanding Payment Due Reminder SMS to customer.
     */
    public function sendDueReminderSms(Customer $customer, float $balance, ?string $invoiceNumber = null, ?string $customPhone = null): array
    {
        $phone = $customPhone ?: ($customer->phone ?: $customer->mobile);
        if (empty($phone)) {
            return ['success' => false, 'message' => 'Customer has no registered mobile number for SMS.'];
        }

        $companyName = Setting::where('key', 'company_name')->value('value') ?: 'RaptorERP';
        $rendered = $this->renderTemplate('due_reminder', [
            'customer_name'  => $customer->name,
            'balance'        => number_format($balance, 2),
            'invoice_number' => $invoiceNumber ?: 'All pending dues',
            'company_name'   => $companyName,
        ]);

        return $this->sendFormattedSms(
            $phone,
            $rendered,
            "Payment Reminder - {$customer->name}",
            $customer->company_id ?? null
        );
    }

    /**
     * Dispatch formatted SMS through the appropriate Fast2SMS route and log into notification_logs.
     */
    public function sendFormattedSms(
        string|array $numbers,
        array $rendered,
        string $eventTitle = 'ERP Notification',
        ?int $companyId = null
    ): array {
        $route = $rendered['route'] ?? 'q';
        $body = $rendered['body'] ?? '';
        $dltId = $rendered['dlt_id'] ?? '';
        $dltSender = $rendered['dlt_sender'] ?? 'RAPTOR';

        if ($route === 'dlt' && !empty($dltId)) {
            // For DLT route, pass message as template ID
            $result = $this->client->sendDlt($numbers, $dltSender, $dltId, $body);
        } else {
            // Default to Quick SMS
            $result = $this->client->sendQuick($numbers, $body);
        }

        // Record delivery log in notification_logs
        $numString = is_array($numbers) ? implode(',', $numbers) : $numbers;
        try {
            DB::table('notification_logs')->insert([
                'channel'             => 'sms',
                'provider'            => 'fast2sms',
                'recipient'           => substr($numString, 0, 255),
                'status'              => $result['success'] ? 'sent' : 'failed',
                'provider_message_id' => $result['request_id'] ?? null,
                'error_message'       => $result['success'] ? null : substr($result['message'], 0, 500),
                'sent_at'             => $result['success'] ? now() : null,
                'created_at'          => now(),
                'updated_at'          => now(),
            ]);
        } catch (\Throwable $e) {
            Log::warning('Failed to insert notification_log for Fast2SMS: ' . $e->getMessage());
        }

        return $result;
    }
}
