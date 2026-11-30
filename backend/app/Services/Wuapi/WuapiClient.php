<?php

namespace App\Services\Wuapi;

use App\Models\Setting;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Exception;

class WuapiClient
{
    protected string $baseUrl = 'https://api.wuapi.dev';
    protected ?string $apiKey = null;
    protected int $timeout = 25;

    public function __construct(?string $apiKey = null)
    {
        $this->apiKey = $apiKey ?: $this->resolveApiKey();
        $customBase = config('services.wuapi.base_url') ?: env('WUAPI_BASE_URL');
        if ($customBase) {
            $this->baseUrl = rtrim($customBase, '/');
        }
    }

    /**
     * Resolve API key from settings (encrypted or plain) or config/env.
     */
    protected function resolveApiKey(): ?string
    {
        $setting = Setting::where('key', 'whatsapp_wuapi_api_key')->first();
        if ($setting && !empty($setting->value)) {
            try {
                return Crypt::decryptString($setting->value);
            } catch (\Throwable) {
                return $setting->value;
            }
        }

        return config('services.wuapi.key') ?: env('WUAPI_API_KEY');
    }

    public function setApiKey(string $apiKey): self
    {
        $this->apiKey = trim($apiKey);
        return $this;
    }

    public function getApiKey(): ?string
    {
        return $this->apiKey;
    }

    public function isConfigured(): bool
    {
        return !empty($this->apiKey);
    }

    /**
     * Verify credentials via GET /v1/me
     */
    public function getMe(?string $overrideApiKey = null): array
    {
        $key = $overrideApiKey ?: $this->apiKey;
        if (empty($key)) {
            throw new Exception('Wuapi API key is missing. Please configure it in Settings.');
        }

        $response = Http::withToken($key)
            ->timeout($this->timeout)
            ->get("{$this->baseUrl}/v1/me");

        if (!$response->successful()) {
            $msg = $response->json('message') ?? $response->json('error') ?? "Wuapi API verification failed with HTTP {$response->status()}";
            throw new Exception($msg, $response->status());
        }

        return $response->json();
    }

    /**
     * List all connected WhatsApp accounts: GET /v1/accounts
     */
    public function listAccounts(): array
    {
        return $this->sendRequest('GET', '/v1/accounts');
    }

    /**
     * Get a specific account: GET /v1/accounts/{id}
     */
    public function getAccount(string $accountId): array
    {
        return $this->sendRequest('GET', "/v1/accounts/{$accountId}");
    }

    /**
     * Create a new WhatsApp account session: POST /v1/accounts
     */
    public function createAccount(string $name, array $proxyLocation = ['country' => 'IN', 'city' => 'mumbai']): array
    {
        return $this->sendRequest('POST', '/v1/accounts', [
            'name' => $name,
            'proxyLocation' => $proxyLocation,
        ]);
    }

    /**
     * Pair via phone number: POST /v1/accounts/{id}/pair
     */
    public function pairAccount(string $accountId, string $phoneNumber): array
    {
        $cleanPhone = preg_replace('/[^0-9]/', '', $phoneNumber);
        return $this->sendRequest('POST', "/v1/accounts/{$accountId}/pair", [
            'phoneNumber' => $cleanPhone,
        ]);
    }

    /**
     * Reconnect account: POST /v1/accounts/{id}/reconnect
     */
    public function reconnectAccount(string $accountId): array
    {
        return $this->sendRequest('POST', "/v1/accounts/{$accountId}/reconnect");
    }

    /**
     * Disconnect account: POST /v1/accounts/{id}/disconnect
     */
    public function disconnectAccount(string $accountId): array
    {
        return $this->sendRequest('POST', "/v1/accounts/{$accountId}/disconnect");
    }

    /**
     * Delete account from Wuapi: DELETE /v1/accounts/{id}
     */
    public function deleteAccount(string $accountId): array
    {
        return $this->sendRequest('DELETE', "/v1/accounts/{$accountId}");
    }

    /**
     * Upload a file to Wuapi: POST /v1/uploads
     */
    public function uploadFile(string $mimeType, string $filename, string $base64Content): array
    {
        return $this->sendRequest('POST', '/v1/uploads', [
            'mimeType' => $mimeType,
            'filename' => $filename,
            'base64'   => $base64Content,
        ]);
    }

    /**
     * Send a WhatsApp message: POST /v1/messages
     */
    public function sendMessage(array $payload, ?string $idempotencyKey = null): array
    {
        $headers = [];
        if (!empty($idempotencyKey)) {
            $headers['Idempotency-Key'] = $idempotencyKey;
        }

        return $this->sendRequest('POST', '/v1/messages', $payload, $headers);
    }

    /**
     * List registered webhooks: GET /v1/webhook-endpoints
     */
    public function listWebhookEndpoints(): array
    {
        return $this->sendRequest('GET', '/v1/webhook-endpoints');
    }

    /**
     * Register a webhook endpoint: POST /v1/webhook-endpoints
     */
    public function createWebhookEndpoint(string $url, array $events = ['*']): array
    {
        return $this->sendRequest('POST', '/v1/webhook-endpoints', [
            'url' => $url,
            'events' => $events,
        ]);
    }

    /**
     * Delete a webhook endpoint: DELETE /v1/webhook-endpoints/{id}
     */
    public function deleteWebhookEndpoint(string $endpointId): array
    {
        return $this->sendRequest('DELETE', "/v1/webhook-endpoints/{$endpointId}");
    }

    /**
     * Generic HTTP request execution
     */
    protected function sendRequest(string $method, string $endpoint, array $data = [], array $extraHeaders = []): array
    {
        if (empty($this->apiKey)) {
            throw new Exception('Wuapi API key is not configured.');
        }

        $url = "{$this->baseUrl}" . (str_starts_with($endpoint, '/') ? $endpoint : "/{$endpoint}");

        $client = Http::withToken($this->apiKey)
            ->withHeaders(array_merge([
                'Accept' => 'application/json',
            ], $extraHeaders))
            ->timeout($this->timeout);

        $response = match (strtoupper($method)) {
            'GET'    => $client->get($url, $data),
            'POST'   => $client->post($url, $data),
            'PUT'    => $client->put($url, $data),
            'DELETE' => $client->delete($url, $data),
            default  => throw new Exception("Unsupported HTTP method {$method}"),
        };

        if (!$response->successful()) {
            $status = $response->status();
            $body = $response->json();
            $errorMsg = $body['message'] ?? $body['error'] ?? "Wuapi request failed with status {$status}";
            Log::warning("Wuapi API {$method} {$endpoint} returned {$status}: {$errorMsg}");
            throw new Exception($errorMsg, $status);
        }

        return $response->json() ?? [];
    }
}
