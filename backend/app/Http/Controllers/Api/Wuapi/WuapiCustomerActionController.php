<?php

namespace App\Http\Controllers\Api\Wuapi;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Services\Wuapi\WuapiAdminSummaryService;
use App\Services\Wuapi\WuapiDueReminderService;
use App\Services\Wuapi\WuapiInvoiceNotificationService;
use App\Services\Wuapi\WuapiLedgerNotificationService;
use App\Services\Wuapi\WuapiPaymentReceiptService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Exception;

class WuapiCustomerActionController extends Controller
{
    public function __construct(
        protected WuapiInvoiceNotificationService $invoiceNotificationService,
        protected WuapiLedgerNotificationService $ledgerNotificationService,
        protected WuapiPaymentReceiptService $paymentReceiptService,
        protected WuapiDueReminderService $dueReminderService,
        protected WuapiAdminSummaryService $adminSummaryService
    ) {}

    /**
     * Send Sales Invoice PDF via WhatsApp.
     */
    public function sendInvoice(Request $request, int $invoiceId): JsonResponse
    {
        $invoice = Invoice::findOrFail($invoiceId);
        $targetNumber = $request->input('phone_number');

        try {
            $msg = $this->invoiceNotificationService->sendInvoice($invoice, true, $targetNumber);
            return response()->json([
                'success' => true,
                'message' => "Invoice #{$invoice->invoice_no} dispatched via WhatsApp successfully!",
                'data'    => $msg,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to send invoice via WhatsApp: ' . $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Send Customer Ledger Statement PDF via WhatsApp.
     */
    public function sendLedger(Request $request, int $customerId): JsonResponse
    {
        $customer = Customer::findOrFail($customerId);
        $startDate = $request->input('start_date');
        $endDate = $request->input('end_date');
        $targetNumber = $request->input('phone_number');

        try {
            $msg = $this->ledgerNotificationService->sendLedgerStatement($customer, $startDate, $endDate, $targetNumber);
            return response()->json([
                'success' => true,
                'message' => "Statement of Account dispatched to {$customer->name} via WhatsApp!",
                'data'    => $msg,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to send ledger statement via WhatsApp: ' . $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Send Inward Payment Receipt PDF via WhatsApp.
     */
    public function sendReceipt(Request $request, int $paymentId): JsonResponse
    {
        $payment = Payment::findOrFail($paymentId);
        $targetNumber = $request->input('phone_number');

        try {
            $msg = $this->paymentReceiptService->sendReceipt($payment, true, $targetNumber);
            return response()->json([
                'success' => true,
                'message' => "Payment receipt acknowledgment dispatched via WhatsApp!",
                'data'    => $msg,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to send receipt via WhatsApp: ' . $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Send Payment Due Reminder to Customer via WhatsApp.
     */
    public function sendReminder(Request $request, int $customerId): JsonResponse
    {
        $customer = Customer::findOrFail($customerId);

        try {
            $msg = $this->dueReminderService->sendReminderForCustomer($customer, true);
            return response()->json([
                'success' => true,
                'message' => "Payment reminder sent to {$customer->name} via WhatsApp!",
                'data'    => $msg,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to send reminder via WhatsApp: ' . $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Trigger on-demand business briefing broadcast to admin phone(s).
     */
    public function broadcastAdminSummary(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'phone_numbers'   => 'nullable|array',
            'phone_numbers.*' => 'nullable|string|max:30',
            'admin_numbers'   => 'nullable|string|max:2000',
        ]);

        $override = null;
        if (!empty($validated['phone_numbers'])) {
            $override = $validated['phone_numbers'];
        } elseif (!empty($validated['admin_numbers'])) {
            $override = $validated['admin_numbers'];
        }

        try {
            $res = $this->adminSummaryService->sendDailySummary(true, $override);

            if (($res['dispatched'] ?? 0) === 0 && ($res['failed'] ?? 0) > 0) {
                $firstError = collect($res['results'] ?? [])->firstWhere('status', 'failed')['error']
                    ?? 'Failed to deliver briefing.';

                return response()->json([
                    'success' => false,
                    'message' => 'Failed to send admin briefing: ' . $firstError,
                    'data'    => $res,
                ], 400);
            }

            $message = ($res['failed'] ?? 0) > 0
                ? "Daily Executive Business Briefing sent to {$res['dispatched']} of {$res['recipients']} recipient(s) ({$res['failed']} failed)."
                : "Daily Executive Business Briefing dispatched to {$res['dispatched']} recipient(s).";

            return response()->json([
                'success' => true,
                'message' => $message,
                'data'    => $res,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to send admin summary: ' . $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Update customer WhatsApp consent status and preferred phone number.
     */
    public function updateConsent(Request $request, int $customerId): JsonResponse
    {
        $customer = Customer::findOrFail($customerId);

        $validated = $request->validate([
            'whatsapp_number'             => 'nullable|string|max:30',
            'whatsapp_consent_status'     => 'required|in:opted_in,opted_out,unconfirmed',
            'whatsapp_preferred_language' => 'nullable|string|in:en,hi',
        ]);

        $update = [
            'whatsapp_number'             => $validated['whatsapp_number'] ?? $customer->whatsapp_number,
            'whatsapp_consent_status'     => $validated['whatsapp_consent_status'],
            'whatsapp_preferred_language' => $validated['whatsapp_preferred_language'] ?? 'en',
        ];

        if ($validated['whatsapp_consent_status'] === 'opted_in') {
            $update['whatsapp_consent_at'] = now();
        } elseif ($validated['whatsapp_consent_status'] === 'opted_out') {
            $update['whatsapp_opt_out_at'] = now();
        }

        $customer->update($update);

        return response()->json([
            'success'  => true,
            'message'  => 'Customer WhatsApp preferences updated.',
            'customer' => $customer->fresh(),
        ]);
    }
}
