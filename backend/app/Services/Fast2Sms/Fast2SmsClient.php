<?php

namespace App\Services\Fast2Sms;

use App\Models\Setting;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

class Fast2SmsClient
{
    public const API_BASE_URL = 'https://www.fast2sms.com/dev/bulkV2';
    public const WALLET_URL   = 'https://www.fast2sms.com/dev/wallet';

    /**
     * Resolve the active Fast2SMS API Key from database settings or environment.
     */
    public function getApiKey(): ?string
    {
        $setting = Setting::where('key', 'fast2sms_api_key')->first();
        if ($setting && !empty($setting->value)) {
            try {
                $decrypted = Crypt::decryptString($setting->value);
                if (!empty($decrypted)) {
                    return trim($decrypted);
                }
            } catch (\Throwable) {
                // If not encrypted, return raw if it looks valid
                return trim($setting->value);
            }
        }

        return env('FAST2SMS_API_KEY') ?: config('services.fast2sms.api_key');
    }

    /**
     * Check if Fast2SMS is configured.
     */
    public function isConfigured(): bool
    {
        return !empty($this->getApiKey());
    }

    /**
     * Check live wallet balance from Fast2SMS API.
     *
     * @return array{success: bool, wallet: float|null, message: string}
     */
    public function getWalletBalance(?string $overrideApiKey = null): array
    {
        $apiKey = $overrideApiKey ?: $this->getApiKey();
        if (empty($apiKey)) {
            return [
                'success' => false,
                'wallet'  => null,
                'message' => 'Fast2SMS API key is not configured.',
            ];
        }

        try {
            $response = Http::withHeaders([
                'authorization' => $apiKey,
                'Accept'        => 'application/json',
            ])->timeout(15)->get(self::WALLET_URL);

            $data = $response->json();

            if ($response->successful() && isset($data['return']) && $data['return'] === true) {
                return [
                    'success' => true,
                    'wallet'  => (float) ($data['wallet'] ?? 0.0),
                    'message' => 'Wallet balance fetched successfully.',
                ];
            }

            return [
                'success' => false,
                'wallet'  => null,
                'message' => $data['message'] ?? 'Failed to retrieve Fast2SMS wallet balance.',
            ];
        } catch (\Throwable $e) {
            Log::error('Fast2SMS Wallet API error: ' . $e->getMessage());
            return [
                'success' => false,
                'wallet'  => null,
                'message' => 'Fast2SMS connection error: ' . $e->getMessage(),
            ];
        }
    }

    /**
     * Send Quick SMS (Transactional / Promotional message text).
     *
     * @param string|array $numbers
     * @param string $message
     * @param string $language
     * @param int $flash
     * @return array{success: bool, request_id: string|null, message: string, raw: array}
     */
    public function sendQuick(string|array $numbers, string $message, string $language = 'english', int $flash = 0): array
    {
        $normalizedNumbers = $this->normalizeNumbers($numbers);
        if (empty($normalizedNumbers)) {
            return [
                'success'    => false,
                'request_id' => null,
                'message'    => 'No valid 10-digit mobile numbers provided.',
                'raw'        => [],
            ];
        }

        $payload = [
            'route'    => 'q',
            'message'  => $message,
            'language' => $language,
            'flash'    => $flash ? 1 : 0,
            'numbers'  => implode(',', $normalizedNumbers),
        ];

        return $this->dispatchRequest($payload);
    }

    /**
     * Send DLT SMS (DLT compliance with Sender ID and Template ID).
     *
     * @param string|array $numbers
     * @param string $senderId 6-character DLT Sender ID
     * @param string $templateId DLT Template ID
     * @param string $variablesValues Pipe-separated values e.g. "Var1|Var2"
     * @param int $flash
     * @return array{success: bool, request_id: string|null, message: string, raw: array}
     */
    public function sendDlt(
        string|array $numbers,
        string $senderId,
        string $templateId,
        string $variablesValues = '',
        int $flash = 0
    ): array {
        $normalizedNumbers = $this->normalizeNumbers($numbers);
        if (empty($normalizedNumbers)) {
            return [
                'success'    => false,
                'request_id' => null,
                'message'    => 'No valid 10-digit mobile numbers provided.',
                'raw'        => [],
            ];
        }

        $payload = [
            'route'            => 'dlt',
            'sender_id'        => strtoupper(trim($senderId)),
            'message'          => trim($templateId),
            'variables_values' => $variablesValues,
            'flash'            => $flash ? 1 : 0,
            'numbers'          => implode(',', $normalizedNumbers),
        ];

        return $this->dispatchRequest($payload);
    }

    /**
     * Send OTP SMS.
     *
     * @param string|array $numbers
     * @param string $otp Numeric or alphanumeric OTP code
     * @return array{success: bool, request_id: string|null, message: string, raw: array}
     */
    public function sendOtp(string|array $numbers, string $otp): array
    {
        $normalizedNumbers = $this->normalizeNumbers($numbers);
        if (empty($normalizedNumbers)) {
            return [
                'success'    => false,
                'request_id' => null,
                'message'    => 'No valid 10-digit mobile numbers provided.',
                'raw'        => [],
            ];
        }

        $payload = [
            'route'            => 'otp',
            'variables_values' => (string) $otp,
            'numbers'          => implode(',', $normalizedNumbers),
        ];

        return $this->dispatchRequest($payload);
    }

    /**
     * Dispatch API request to Fast2SMS Bulk V2 endpoint.
     */
    protected function dispatchRequest(array $payload): array
    {
        $apiKey = $this->getApiKey();
        if (empty($apiKey)) {
            return [
                'success'    => false,
                'request_id' => null,
                'message'    => 'Fast2SMS API key is not configured in Settings.',
                'raw'        => [],
            ];
        }

        try {
            $response = Http::withHeaders([
                'authorization' => $apiKey,
                'Content-Type'  => 'application/json',
                'Accept'        => 'application/json',
            ])->timeout(20)->post(self::API_BASE_URL, $payload);

            $data = $response->json() ?? [];

            $isSuccessful = $response->successful() && isset($data['return']) && $data['return'] === true;
            $requestId = $data['request_id'] ?? null;
            $msg = is_array($data['message'] ?? null)
                ? implode(', ', $data['message'])
                : (string) ($data['message'] ?? ($isSuccessful ? 'SMS sent successfully.' : 'Failed to send SMS.'));

            if (! $isSuccessful) {
                Log::warning('Fast2SMS Dispatch failed', [
                    'status'   => $response->status(),
                    'response' => $data,
                    'route'    => $payload['route'] ?? 'unknown',
                ]);
            }

            return [
                'success'    => $isSuccessful,
                'request_id' => $requestId,
                'message'    => $msg,
                'raw'        => $data,
            ];
        } catch (\Throwable $e) {
            Log::error('Fast2SMS Exception: ' . $e->getMessage());
            return [
                'success'    => false,
                'request_id' => null,
                'message'    => 'Connection exception: ' . $e->getMessage(),
                'raw'        => [],
            ];
        }
    }

    /**
     * Clean and normalize Indian mobile phone numbers.
     * Supports formats: +919876543210, 919876543210, 09876543210, 9876543210.
     *
     * @param string|array $numbers
     * @return array<string> Valid 10-digit mobile numbers
     */
    public function normalizeNumbers(string|array $numbers): array
    {
        $list = is_array($numbers) ? $numbers : explode(',', (string) $numbers);
        $valid = [];

        foreach ($list as $raw) {
            // Remove all non-digits
            $cleaned = preg_replace('/\D+/', '', (string) $raw);

            // If 12 digits starting with 91, strip country code
            if (strlen($cleaned) === 12 && str_starts_with($cleaned, '91')) {
                $cleaned = substr($cleaned, 2);
            }
            // If 11 digits starting with 0, strip leading 0
            elseif (strlen($cleaned) === 11 && str_starts_with($cleaned, '0')) {
                $cleaned = substr($cleaned, 1);
            }

            // Indian mobile numbers must be 10 digits starting with 6, 7, 8, or 9
            if (strlen($cleaned) === 10 && preg_match('/^[6-9]\d{9}$/', $cleaned)) {
                $valid[] = $cleaned;
            }
        }

        return array_values(array_unique($valid));
    }
}
