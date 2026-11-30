<?php

namespace App\Http\Controllers\Api\Fast2Sms;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Setting;
use App\Services\Fast2Sms\Fast2SmsClient;
use App\Services\Fast2Sms\Fast2SmsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class Fast2SmsController extends Controller
{
    public function __construct(
        protected Fast2SmsClient $client,
        protected Fast2SmsService $service
    ) {}

    /**
     * Get Fast2SMS configuration, masked credentials, wallet balance, and automation rules.
     */
    public function getSettings(Request $request): JsonResponse
    {
        $rawKeySetting = Setting::where('key', 'fast2sms_api_key')->first();
        $maskedKey = null;

        if ($rawKeySetting && !empty($rawKeySetting->value)) {
            try {
                $decrypted = Crypt::decryptString($rawKeySetting->value);
                $maskedKey = substr($decrypted, 0, 6) . str_repeat('•', max(8, strlen($decrypted) - 10)) . substr($decrypted, -4);
            } catch (\Throwable) {
                $maskedKey = '••••••••••••••••';
            }
        }

        $walletRes = $this->client->getWalletBalance();

        $settings = [
            'is_configured'         => !empty($rawKeySetting?->value),
            'api_key_masked'        => $maskedKey,
            'default_route'         => Setting::where('key', 'fast2sms_default_route')->value('value') ?: 'q',
            'sender_id'             => Setting::where('key', 'fast2sms_sender_id')->value('value') ?: 'RAPTOR',
            'entity_id'             => Setting::where('key', 'fast2sms_entity_id')->value('value') ?: '',
            'primary_provider'      => Setting::where('key', 'sms_primary_provider')->value('value') ?: 'fast2sms',
            'auto_send_invoices'    => (bool) Setting::where('key', 'fast2sms_auto_send_invoices')->value('value'),
            'auto_send_receipts'    => (bool) Setting::where('key', 'fast2sms_auto_send_receipts')->value('value'),
            'auto_send_reminders'   => (bool) Setting::where('key', 'fast2sms_auto_send_reminders')->value('value'),
            'auto_low_stock_alerts' => (bool) Setting::where('key', 'fast2sms_auto_low_stock_alerts')->value('value'),
            'admin_mobile_numbers'  => Setting::where('key', 'fast2sms_admin_mobile_numbers')->value('value') ?: '',
            'wallet_balance'        => $walletRes['wallet'],
            'wallet_status'         => $walletRes['success'],
            'wallet_message'        => $walletRes['message'],
        ];

        return response()->json([
            'success'   => true,
            'settings'  => $settings,
            'templates' => $this->service->getTemplates(),
        ]);
    }

    /**
     * Save Fast2SMS credentials and operational toggles.
     */
    public function saveSettings(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'api_key'               => 'nullable|string|max:500',
            'default_route'         => 'required|string|in:q,dlt,otp',
            'sender_id'             => 'nullable|string|max:10',
            'entity_id'             => 'nullable|string|max:50',
            'primary_provider'      => 'required|string|in:fast2sms,twilio',
            'auto_send_invoices'    => 'boolean',
            'auto_send_receipts'    => 'boolean',
            'auto_send_reminders'   => 'boolean',
            'auto_low_stock_alerts' => 'boolean',
            'admin_mobile_numbers'  => 'nullable|string|max:255',
        ]);

        // If new API key provided and not a placeholder
        if (!empty($validated['api_key']) && !str_contains($validated['api_key'], '••••')) {
            $trimmed = trim($validated['api_key']);
            // Verify key with wallet endpoint first
            $testWallet = $this->client->getWalletBalance($trimmed);
            if (! $testWallet['success']) {
                return response()->json([
                    'success' => false,
                    'message' => 'Invalid Fast2SMS API key: ' . $testWallet['message'],
                ], 422);
            }

            Setting::updateOrCreate(
                ['key' => 'fast2sms_api_key'],
                [
                    'value'       => Crypt::encryptString($trimmed),
                    'group'       => 'notifications',
                    'is_secret'   => true,
                    'is_public'   => false,
                    'description' => 'Fast2SMS API Authorization Key',
                ]
            );
        }

        Setting::updateOrCreate(['key' => 'fast2sms_default_route'], ['value' => $validated['default_route'], 'group' => 'notifications']);
        Setting::updateOrCreate(['key' => 'fast2sms_sender_id'], ['value' => strtoupper(trim($validated['sender_id'] ?? 'RAPTOR')), 'group' => 'notifications']);
        Setting::updateOrCreate(['key' => 'fast2sms_entity_id'], ['value' => trim($validated['entity_id'] ?? ''), 'group' => 'notifications']);
        Setting::updateOrCreate(['key' => 'sms_primary_provider'], ['value' => $validated['primary_provider'], 'group' => 'notifications']);
        Setting::updateOrCreate(['key' => 'fast2sms_auto_send_invoices'], ['value' => $validated['auto_send_invoices'] ? '1' : '0', 'group' => 'notifications']);
        Setting::updateOrCreate(['key' => 'fast2sms_auto_send_receipts'], ['value' => $validated['auto_send_receipts'] ? '1' : '0', 'group' => 'notifications']);
        Setting::updateOrCreate(['key' => 'fast2sms_auto_send_reminders'], ['value' => $validated['auto_send_reminders'] ? '1' : '0', 'group' => 'notifications']);
        Setting::updateOrCreate(['key' => 'fast2sms_auto_low_stock_alerts'], ['value' => $validated['auto_low_stock_alerts'] ? '1' : '0', 'group' => 'notifications']);
        Setting::updateOrCreate(['key' => 'fast2sms_admin_mobile_numbers'], ['value' => trim($validated['admin_mobile_numbers'] ?? ''), 'group' => 'notifications']);

        return response()->json([
            'success' => true,
            'message' => 'Fast2SMS configuration and automation rules saved successfully.',
        ]);
    }

    /**
     * Check live Fast2SMS wallet balance.
     */
    public function getWallet(): JsonResponse
    {
        $wallet = $this->client->getWalletBalance();
        return response()->json($wallet);
    }

    /**
     * Send a live test SMS.
     */
    public function sendTest(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'phone'       => 'required|string',
            'route'       => 'required|string|in:q,dlt,otp',
            'message'     => 'required_if:route,q|nullable|string|max:500',
            'otp'         => 'required_if:route,otp|nullable|string|max:10',
            'dlt_id'      => 'required_if:route,dlt|nullable|string|max:50',
            'dlt_sender'  => 'nullable|string|max:10',
            'dlt_vars'    => 'nullable|string|max:255',
        ]);

        $route = $validated['route'];
        $numbers = $this->client->normalizeNumbers($validated['phone']);

        if (empty($numbers)) {
            return response()->json([
                'success' => false,
                'message' => 'Please provide a valid 10-digit Indian mobile number (e.g. 9876543210).',
            ], 422);
        }

        if ($route === 'otp') {
            $result = $this->client->sendOtp($numbers, $validated['otp'] ?: '123456');
        } elseif ($route === 'dlt') {
            $sender = $validated['dlt_sender'] ?: (Setting::where('key', 'fast2sms_sender_id')->value('value') ?: 'RAPTOR');
            $result = $this->client->sendDlt($numbers, $sender, $validated['dlt_id'], $validated['dlt_vars'] ?? '');
        } else {
            $result = $this->client->sendQuick($numbers, $validated['message']);
        }

        // Log the test dispatch
        try {
            DB::table('notification_logs')->insert([
                'channel'             => 'sms',
                'provider'            => 'fast2sms',
                'recipient'           => implode(',', $numbers),
                'status'              => $result['success'] ? 'sent' : 'failed',
                'provider_message_id' => $result['request_id'] ?? null,
                'error_message'       => $result['success'] ? null : substr($result['message'], 0, 500),
                'sent_at'             => $result['success'] ? now() : null,
                'created_at'          => now(),
                'updated_at'          => now(),
            ]);
        } catch (\Throwable) {}

        return response()->json($result);
    }

    /**
     * Get customizable notification templates.
     */
    public function getTemplates(): JsonResponse
    {
        return response()->json([
            'success'   => true,
            'templates' => $this->service->getTemplates(),
        ]);
    }

    /**
     * Update customizable notification templates.
     */
    public function updateTemplates(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'templates' => 'required|array',
        ]);

        $this->service->saveTemplates($validated['templates']);

        return response()->json([
            'success'   => true,
            'message'   => 'Fast2SMS templates updated successfully.',
            'templates' => $this->service->getTemplates(),
        ]);
    }

    /**
     * Fetch outgoing SMS logs.
     */
    public function getLogs(Request $request): JsonResponse
    {
        $query = DB::table('notification_logs')
            ->where('channel', 'sms')
            ->orderBy('id', 'desc');

        if ($request->filled('provider')) {
            $query->where('provider', $request->input('provider'));
        }

        if ($request->filled('status')) {
            $query->where('status', $request->input('status'));
        }

        if ($request->filled('search')) {
            $search = '%' . $request->input('search') . '%';
            $query->where(function ($q) use ($search) {
                $q->where('recipient', 'like', $search)
                  ->orWhere('provider_message_id', 'like', $search)
                  ->orWhere('error_message', 'like', $search);
            });
        }

        $logs = $query->paginate(20);

        return response()->json([
            'success' => true,
            'logs'    => $logs,
        ]);
    }

    /**
     * Send invoice SMS directly to customer.
     */
    public function sendInvoice(Request $request, Invoice $invoice): JsonResponse
    {
        $customPhone = $request->input('phone');
        $result = $this->service->sendInvoiceSms($invoice, $customPhone);

        return response()->json($result, $result['success'] ? 200 : 422);
    }

    /**
     * Send payment reminder SMS to customer.
     */
    public function sendReminder(Request $request, Customer $customer): JsonResponse
    {
        $balance = (float) ($request->input('amount') ?: $customer->balance ?: 0);
        $invoiceNumber = $request->input('invoice_number');
        $customPhone = $request->input('phone');

        $result = $this->service->sendDueReminderSms($customer, $balance, $invoiceNumber, $customPhone);

        return response()->json($result, $result['success'] ? 200 : 422);
    }
}
