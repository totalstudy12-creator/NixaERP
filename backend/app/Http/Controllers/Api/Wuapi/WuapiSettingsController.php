<?php

namespace App\Http\Controllers\Api\Wuapi;

use App\Http\Controllers\Controller;
use App\Models\Setting;
use App\Models\WhatsAppAccount;
use App\Services\Wuapi\WuapiAccountService;
use App\Services\Wuapi\WuapiClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Log;
use Exception;

class WuapiSettingsController extends Controller
{
    public function __construct(
        protected WuapiClient $client,
        protected WuapiAccountService $accountService
    ) {}

    /**
     * Get current settings with masked credentials.
     */
    public function getSettings(Request $request): JsonResponse
    {
        $rawKeySetting = Setting::where('key', 'whatsapp_wuapi_api_key')->first();
        $rawSecretSetting = Setting::where('key', 'whatsapp_wuapi_webhook_secret')->first();

        $isConfigured = !empty($rawKeySetting?->value);
        $hasSecret = !empty($rawSecretSetting?->value);

        // Security: Return safe masked placeholder without leaking plaintext prefix or suffix characters
        $maskedKey = $isConfigured ? '••••••••••••••••' : null;
        $maskedSecret = $hasSecret ? '••••••••••••••••' : null;

        $settings = [
            'is_configured'                 => $isConfigured,
            'has_api_key'                   => $isConfigured,
            'has_webhook_secret'            => $hasSecret,
            'api_key_masked'                => $maskedKey,
            'webhook_secret_masked'         => $maskedSecret,
            'webhook_url'                   => url('/api/webhooks/wuapi'),
            'emergency_stop'                => (bool) Setting::where('key', 'whatsapp_emergency_stop')->value('value'),
            'auto_send_invoices'            => (bool) Setting::where('key', 'whatsapp_auto_send_invoices')->value('value'),
            'auto_send_reminders'           => (bool) Setting::where('key', 'whatsapp_auto_send_reminders')->value('value'),
            'auto_send_receipts'            => (bool) Setting::where('key', 'whatsapp_auto_send_receipts')->value('value'),
            'auto_admin_summary'            => (bool) Setting::where('key', 'whatsapp_auto_admin_summary')->value('value'),
            'admin_numbers'                 => Setting::where('key', 'whatsapp_admin_numbers')->value('value') ?: '',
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
            'admin_numbers'        => 'nullable|string|max:255',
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

        // Save toggles
        $toggles = [
            'whatsapp_emergency_stop'      => $validated['emergency_stop'] ?? false,
            'whatsapp_auto_send_invoices'  => $validated['auto_send_invoices'] ?? false,
            'whatsapp_auto_send_reminders' => $validated['auto_send_reminders'] ?? false,
            'whatsapp_auto_send_receipts'  => $validated['auto_send_receipts'] ?? false,
            'whatsapp_auto_admin_summary'  => $validated['auto_admin_summary'] ?? false,
        ];

        foreach ($toggles as $key => $val) {
            Setting::updateOrCreate(
                ['key' => $key],
                ['value' => $val ? '1' : '0', 'group' => 'whatsapp', 'type' => 'boolean']
            );
        }

        if (isset($validated['admin_numbers'])) {
            Setting::updateOrCreate(
                ['key' => 'whatsapp_admin_numbers'],
                ['value' => trim($validated['admin_numbers']), 'group' => 'whatsapp']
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

        return response()->json([
            'success' => true,
            'message' => 'WhatsApp configuration saved successfully.',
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
