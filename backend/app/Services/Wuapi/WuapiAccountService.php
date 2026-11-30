<?php

namespace App\Services\Wuapi;

use App\Models\WhatsAppAccount;
use Illuminate\Support\Facades\Log;
use Exception;

class WuapiAccountService
{
    public function __construct(protected WuapiClient $client)
    {
    }

    /**
     * Fetch all accounts from Wuapi and sync with local database.
     */
    public function syncAccounts(?int $companyId = null, ?int $branchId = null): array
    {
        $remoteAccounts = $this->client->listAccounts();
        $synced = [];

        // Normalize response whether it returns ['data' => [...]] or direct array
        $items = isset($remoteAccounts['data']) && is_array($remoteAccounts['data'])
            ? $remoteAccounts['data']
            : (is_array($remoteAccounts) ? $remoteAccounts : []);

        foreach ($items as $item) {
            $accountId = $item['id'] ?? $item['account_id'] ?? null;
            if (!$accountId) {
                continue;
            }

            $account = WhatsAppAccount::updateOrCreate(
                ['account_id' => $accountId],
                [
                    'company_id' => $companyId,
                    'branch_id'  => $branchId,
                    'name'       => $item['name'] ?? 'WhatsApp Account',
                    'phone'      => $item['phoneNumber'] ?? $item['phone'] ?? null,
                    'status'     => $item['status'] ?? 'initializing',
                    'profile_name' => $item['profileName'] ?? $item['profile_name'] ?? null,
                    'proxy_location' => $item['proxyLocation'] ?? null,
                    'qr_code_url'    => $item['qrCode'] ?? $item['qr_code_url'] ?? null,
                    'last_connected_at' => ($item['status'] ?? '') === 'ready' ? now() : null,
                ]
            );

            $synced[] = $account;
        }

        // If no default account exists and we have accounts, set the first one as default
        if (WhatsAppAccount::where('is_default', true)->count() === 0 && count($synced) > 0) {
            $synced[0]->update(['is_default' => true]);
        }

        return $synced;
    }

    /**
     * Create a new WhatsApp Account session.
     */
    public function createAccount(string $name, array $proxyLocation = ['country' => 'IN', 'city' => 'mumbai'], ?int $companyId = null, ?int $branchId = null): WhatsAppAccount
    {
        $response = $this->client->createAccount($name, $proxyLocation);
        $accountId = $response['id'] ?? $response['account_id'] ?? null;

        if (!$accountId) {
            throw new Exception("Wuapi account creation failed: missing account ID in response.");
        }

        $account = WhatsAppAccount::create([
            'company_id'     => $companyId,
            'branch_id'      => $branchId,
            'account_id'     => $accountId,
            'name'           => $name,
            'status'         => $response['status'] ?? 'initializing',
            'proxy_location' => $proxyLocation,
            'qr_code_url'    => $response['qrCode'] ?? null,
            'is_active'      => true,
            'is_default'     => WhatsAppAccount::count() === 0,
        ]);

        return $account;
    }

    /**
     * Refresh and return latest account status from Wuapi.
     */
    public function refreshAccountStatus(string $accountId): WhatsAppAccount
    {
        $remote = $this->client->getAccount($accountId);
        $account = WhatsAppAccount::where('account_id', $accountId)->firstOrFail();

        $account->update([
            'status'            => $remote['status'] ?? $account->status,
            'phone'             => $remote['phoneNumber'] ?? $remote['phone'] ?? $account->phone,
            'profile_name'      => $remote['profileName'] ?? $account->profile_name,
            'qr_code_url'       => $remote['qrCode'] ?? $account->qr_code_url,
            'last_connected_at' => ($remote['status'] ?? '') === 'ready' ? now() : $account->last_connected_at,
        ]);

        return $account->fresh();
    }

    /**
     * Request a pairing code for phone number pairing.
     */
    public function requestPairingCode(string $accountId, string $phoneNumber): array
    {
        $res = $this->client->pairAccount($accountId, $phoneNumber);
        $code = $res['pairingCode'] ?? $res['code'] ?? null;

        if ($code) {
            WhatsAppAccount::where('account_id', $accountId)->update([
                'pairing_code' => $code,
                'pairing_code_expires_at' => now()->addMinutes(3),
            ]);
        }

        return $res;
    }

    /**
     * Reconnect disconnected session.
     */
    public function reconnect(string $accountId): array
    {
        $res = $this->client->reconnectAccount($accountId);
        $this->refreshAccountStatus($accountId);
        return $res;
    }

    /**
     * Disconnect session.
     */
    public function disconnect(string $accountId): array
    {
        $res = $this->client->disconnectAccount($accountId);
        WhatsAppAccount::where('account_id', $accountId)->update([
            'status' => 'disconnected',
            'disconnect_reason' => 'User requested disconnect',
        ]);
        return $res;
    }

    /**
     * Delete account.
     */
    public function delete(string $accountId): bool
    {
        try {
            $this->client->deleteAccount($accountId);
        } catch (\Throwable $e) {
            Log::warning("Wuapi remote delete failed for account {$accountId}: " . $e->getMessage());
        }

        return (bool) WhatsAppAccount::where('account_id', $accountId)->delete();
    }

    /**
     * Retrieve the active default account or first ready account.
     */
    public function getDefaultAccount(): ?WhatsAppAccount
    {
        return WhatsAppAccount::where('is_default', true)->where('is_active', true)->first()
            ?: WhatsAppAccount::where('status', 'ready')->where('is_active', true)->first()
            ?: WhatsAppAccount::where('is_active', true)->first();
    }

    /**
     * Set default account.
     */
    public function setDefaultAccount(string $accountId): void
    {
        WhatsAppAccount::query()->update(['is_default' => false]);
        WhatsAppAccount::where('account_id', $accountId)->update(['is_default' => true]);
    }
}
