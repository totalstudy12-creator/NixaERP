<?php

namespace App\Http\Controllers\Api\Wuapi;

use App\Http\Controllers\Controller;
use App\Models\Setting;
use App\Models\WhatsAppAccount;
use App\Services\Wuapi\WuapiAccountService;
use App\Services\Wuapi\WuapiClient;
use App\Services\Wuapi\WuapiMessageService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Log;
use Exception;

class WuapiSettingsController extends Controller
{
    public function __construct(
        protected WuapiClient $client,
        protected WuapiAccountService $accountService,
        protected WuapiMessageService $messageService
    ) {}

    /**
     * Get current settings with masked credentials.
     */
    public function getSettings(Request $request): JsonResponse
    {
        $rawKeySetting = Setting::where('key', 'whatsapp_wuapi_api_key')->first();
        $rawSecretSetting = Setting::where('key', 'whatsapp_wuapi_webhook_secret')->first();

        $rawKey = $rawKeySetting?->value ?: config('services.wuapi.key') ?: env('WUAPI_API_KEY');
        $rawSecret = $rawSecretSetting?->value ?: config('services.wuapi.webhook_secret') ?: env('WUAPI_WEBHOOK_SECRET');

        $isConfigured = !empty($rawKey);
        $hasSecret = !empty($rawSecret);

        $decryptedKey = null;
        if (!empty($rawKey)) {
            try {
                $decryptedKey = Crypt::decryptString($rawKey);
            } catch (\Throwable) {
                $decryptedKey = $rawKey;
            }
        }

        $decryptedSecret = null;
        if (!empty($rawSecret)) {
            try {
                $decryptedSecret = Crypt::decryptString($rawSecret);
            } catch (\Throwable) {
                $decryptedSecret = $rawSecret;
            }
        }

        $maskedKey = null;
        if (!empty($decryptedKey)) {
            $len = strlen($decryptedKey);
            if ($len > 11) {
                $maskedKey = substr($decryptedKey, 0, 7) . str_repeat('•', max(8, $len - 11)) . substr($decryptedKey, -4);
            } else {
                $maskedKey = '••••••••••••••••';
            }
        }

        $maskedSecret = null;
        if (!empty($decryptedSecret)) {
            $len = strlen($decryptedSecret);
            if ($len > 10) {
                $maskedSecret = substr($decryptedSecret, 0, 6) . str_repeat('•', max(8, $len - 10)) . substr($decryptedSecret, -4);
            } else {
                $maskedSecret = '••••••••••••••••';
            }
        }

        $adminNumbersRaw = Setting::where('key', 'whatsapp_admin_numbers')->value('value') ?: '';
        $adminNumbersList = $this->messageService->parseAndNormalizeNumbers($adminNumbersRaw);

        $settings = [
            'is_configured'                 => $isConfigured,
            'has_api_key'                   => $isConfigured,
            'has_webhook_secret'            => $hasSecret,
            'api_key'                       => $maskedKey,
            'api_key_masked'                => $maskedKey,
            'webhook_secret'                => $maskedSecret,
            'webhook_secret_masked'         => $maskedSecret,
            'webhook_url'                   => url('/api/webhooks/wuapi'),
            'emergency_stop'                => (bool) Setting::where('key', 'whatsapp_emergency_stop')->value('value'),
            'auto_send_invoices'            => (bool) Setting::where('key', 'whatsapp_auto_send_invoices')->value('value'),
            'auto_send_reminders'           => (bool) Setting::where('key', 'whatsapp_auto_send_reminders')->value('value'),
            'auto_send_receipts'            => (bool) Setting::where('key', 'whatsapp_auto_send_receipts')->value('value'),
            'auto_admin_summary'            => (bool) Setting::where('key', 'whatsapp_auto_admin_summary')->value('value'),
            'admin_numbers'                 => implode(', ', $adminNumbersList),
            'admin_numbers_list'            => $adminNumbersList,
            'reminder_min_amount'           => (float) (Setting::where('key', 'whatsapp_reminder_min_amount')->value('value') ?: 100),
            'proxy_country'                 => Setting::where('key', 'whatsapp_proxy_country')->value('value') ?: 'IN',
            'proxy_city'                    => Setting::where('key', 'whatsapp_proxy_city')->value('value') ?: 'mumbai',
        ];

        return response()->json([
            'success'  => true,
            'settings' => $settings,
        ]);
    }

    /**
     * Save Wuapi credentials & automation toggles securely.
     */
    public function saveSettings(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'api_key'              => 'nullable|string|max:500',
            'webhook_secret'       => 'nullable|string|max:500',
            'clear_credentials'    => 'nullable|boolean',
            'clear_api_key'        => 'nullable|boolean',
            'clear_webhook_secret' => 'nullable|boolean',
            'emergency_stop'       => 'nullable|boolean',
            'auto_send_invoices'   => 'nullable|boolean',
            'auto_send_reminders'  => 'nullable|boolean',
            'auto_send_receipts'   => 'nullable|boolean',
            'auto_admin_summary'   => 'nullable|boolean',
            'admin_numbers'        => 'nullable|string|max:2000',
            'admin_numbers_list'   => 'nullable|array',
            'admin_numbers_list.*' => 'nullable|string|max:30',
            'reminder_min_amount'  => 'nullable|numeric|min:0',
            'proxy_country'        => 'nullable|string|max:5',
            'proxy_city'           => 'nullable|string|max:50',
        ]);

        // Clear or Save API Key
        if (!empty($validated['clear_credentials']) || !empty($validated['clear_api_key'])) {
            Setting::where('key', 'whatsapp_wuapi_api_key')->delete();
        } elseif (!empty($validated['api_key']) && !str_contains($validated['api_key'], '•')) {
            $encryptedKey = Crypt::encryptString(trim($validated['api_key']));
            Setting::updateOrCreate(
                ['key' => 'whatsapp_wuapi_api_key'],
                ['value' => $encryptedKey, 'group' => 'whatsapp', 'is_secret' => true]
            );
        }

        // Clear or Save Webhook Secret
        if (!empty($validated['clear_credentials']) || !empty($validated['clear_webhook_secret'])) {
            Setting::where('key', 'whatsapp_wuapi_webhook_secret')->delete();
        } elseif (!empty($validated['webhook_secret']) && !str_contains($validated['webhook_secret'], '•')) {
            $encryptedSecret = Crypt::encryptString(trim($validated['webhook_secret']));
            Setting::updateOrCreate(
                ['key' => 'whatsapp_wuapi_webhook_secret'],
                ['value' => $encryptedSecret, 'group' => 'whatsapp', 'is_secret' => true]
            );
        }

        // Save toggles (preserve existing values when omitted in partial updates)
        $toggleMap = [
            'emergency_stop'      => 'whatsapp_emergency_stop',
            'auto_send_invoices'  => 'whatsapp_auto_send_invoices',
            'auto_send_reminders' => 'whatsapp_auto_send_reminders',
            'auto_send_receipts'  => 'whatsapp_auto_send_receipts',
            'auto_admin_summary'  => 'whatsapp_auto_admin_summary',
        ];

        foreach ($toggleMap as $inputKey => $settingKey) {
            if (array_key_exists($inputKey, $validated)) {
                Setting::updateOrCreate(
                    ['key' => $settingKey],
                    ['value' => !empty($validated[$inputKey]) ? '1' : '0', 'group' => 'whatsapp', 'type' => 'boolean']
                );
            }
        }

        $savedNumbersList = null;
        if (array_key_exists('admin_numbers_list', $validated)) {
            $savedNumbersList = $this->messageService->parseAndNormalizeNumbers($validated['admin_numbers_list'] ?? []);
        } elseif (array_key_exists('admin_numbers', $validated)) {
            $savedNumbersList = $this->messageService->parseAndNormalizeNumbers($validated['admin_numbers'] ?? '');
        }

        if ($savedNumbersList !== null) {
            Setting::updateOrCreate(
                ['key' => 'whatsapp_admin_numbers'],
                ['value' => implode(', ', $savedNumbersList), 'group' => 'whatsapp']
            );
        }

        if (isset($validated['reminder_min_amount'])) {
            Setting::updateOrCreate(
                ['key' => 'whatsapp_reminder_min_amount'],
                ['value' => (string)$validated['reminder_min_amount'], 'group' => 'whatsapp']
            );
        }

        if (isset($validated['proxy_country'])) {
            Setting::updateOrCreate(
                ['key' => 'whatsapp_proxy_country'],
                ['value' => strtoupper(trim($validated['proxy_country'])), 'group' => 'whatsapp']
            );
        }

        if (isset($validated['proxy_city'])) {
            Setting::updateOrCreate(
                ['key' => 'whatsapp_proxy_city'],
                ['value' => strtolower(trim($validated['proxy_city'])), 'group' => 'whatsapp']
            );
        }

        $currentNumbersList = $savedNumbersList ?? $this->messageService->parseAndNormalizeNumbers(
            Setting::where('key', 'whatsapp_admin_numbers')->value('value') ?: ''
        );

        return response()->json([
            'success'            => true,
            'message'            => 'WhatsApp configuration saved successfully.',
            'admin_numbers'      => implode(', ', $currentNumbersList),
            'admin_numbers_list' => $currentNumbersList,
        ]);
    }

    /**
     * Test Wuapi connection (with existing or newly entered API key).
     */
    public function verifyConnection(Request $request): JsonResponse
    {
        $inputKey = $request->input('api_key');
        $testKey = (!empty($inputKey) && !str_contains($inputKey, '•')) ? trim($inputKey) : null;

        try {
            $me = $this->client->getMe($testKey);
            return response()->json([
                'success' => true,
                'message' => 'Wuapi connection verified successfully!',
                'data'    => $me,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Wuapi connection verification failed: ' . $e->getMessage(),
            ], 400);
        }
    }

    /**
     * List all accounts.
     */
    public function listAccounts(Request $request): JsonResponse
    {
        $accounts = WhatsAppAccount::orderBy('is_default', 'desc')
            ->orderBy('created_at', 'desc')
            ->get();

        // If local database has 0 accounts and Wuapi client is configured, automatically sync remote accounts
        if ($accounts->isEmpty() && $this->client->isConfigured()) {
            try {
                $synced = $this->accountService->syncAccounts($request->user()?->company_id, $request->user()?->branch_id);
                if (!empty($synced)) {
                    $accounts = WhatsAppAccount::orderBy('is_default', 'desc')
                        ->orderBy('created_at', 'desc')
                        ->get();
                }
            } catch (\Throwable $e) {
                Log::warning("Automatic Wuapi accounts sync failed: " . $e->getMessage());
            }
        }

        return response()->json([
            'success'  => true,
            'accounts' => $accounts,
        ]);
    }

    /**
     * Force sync with Wuapi accounts API.
     */
    public function syncAccounts(Request $request): JsonResponse
    {
        try {
            $accounts = $this->accountService->syncAccounts();
            return response()->json([
                'success'  => true,
                'message'  => 'Accounts synchronized with Wuapi successfully.',
                'accounts' => $accounts,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Account sync failed: ' . $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Create a new WhatsApp Account session.
     */
    public function createAccount(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name'          => 'required|string|max:100',
            'proxy_country' => 'nullable|string|max:5',
            'proxy_city'    => 'nullable|string|max:50',
        ]);

        $country = $validated['proxy_country'] ?? Setting::where('key', 'whatsapp_proxy_country')->value('value') ?: 'IN';
        $city = $validated['proxy_city'] ?? Setting::where('key', 'whatsapp_proxy_city')->value('value') ?: 'mumbai';

        try {
            $account = $this->accountService->createAccount($validated['name'], [
                'country' => strtoupper($country),
                'city'    => strtolower($city),
            ]);

            return response()->json([
                'success' => true,
                'message' => 'WhatsApp account created. Scan QR or use pairing code to connect.',
                'account' => $account,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to create WhatsApp account: ' . $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Refresh single account status / QR code.
     */
    public function getAccountStatus(Request $request, string $accountId): JsonResponse
    {
        try {
            $account = $this->accountService->refreshAccountStatus($accountId);
            return response()->json([
                'success' => true,
                'account' => $account,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to fetch account status: ' . $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Request 8-digit pairing code.
     */
    public function requestPairingCode(Request $request, string $accountId): JsonResponse
    {
        $validated = $request->validate([
            'phone_number' => 'required|string|max:20',
        ]);

        try {
            $res = $this->accountService->requestPairingCode($accountId, $validated['phone_number']);
            $account = WhatsAppAccount::where('account_id', $accountId)->first();

            return response()->json([
                'success'      => true,
                'message'      => 'Pairing code generated. Enter this 8-digit code on WhatsApp.',
                'pairing_code' => $account?->pairing_code ?? ($res['pairingCode'] ?? null),
                'expires_at'   => $account?->pairing_code_expires_at,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to request pairing code: ' . $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Reconnect account.
     */
    public function reconnectAccount(Request $request, string $accountId): JsonResponse
    {
        try {
            $res = $this->accountService->reconnect($accountId);
            return response()->json([
                'success' => true,
                'message' => 'Reconnection initiated.',
                'data'    => $res,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Reconnect failed: ' . $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Disconnect account session.
     */
    public function disconnectAccount(Request $request, string $accountId): JsonResponse
    {
        try {
            $this->accountService->disconnect($accountId);
            return response()->json([
                'success' => true,
                'message' => 'WhatsApp account disconnected.',
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Disconnect failed: ' . $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Set account as default.
     */
    public function setDefaultAccount(Request $request, string $accountId): JsonResponse
    {
        $this->accountService->setDefaultAccount($accountId);
        return response()->json([
            'success' => true,
            'message' => 'Default WhatsApp account updated.',
        ]);
    }

    /**
     * Delete account session.
     */
    public function deleteAccount(Request $request, string $accountId): JsonResponse
    {
        $this->accountService->delete($accountId);
        return response()->json([
            'success' => true,
            'message' => 'WhatsApp account removed.',
        ]);
    }
}
