<?php

namespace App\Services\Wuapi;

use App\Models\Customer;
use App\Models\Setting;
use App\Models\WhatsAppAccount;
use App\Models\WhatsAppMessage;
use Illuminate\Support\Facades\Log;
use Exception;

class WuapiMessageService
{
    public function __construct(
        protected WuapiClient $client,
        protected WuapiAccountService $accountService
    ) {}

    /**
     * Check if emergency stop is enabled.
     */
    public function isEmergencyStopActive(): bool
    {
        return (bool) Setting::where('key', 'whatsapp_emergency_stop')->value('value');
    }

    /**
     * Normalize Indian or international phone number to clean E.164 without leading '+'.
     */
    public function normalizePhoneNumber(string $phone): string
    {
        $clean = preg_replace('/[^0-9]/', '', $phone);

        // Standard Indian 10-digit mobile number
        if (strlen($clean) === 10) {
            return '91' . $clean;
        }

        // 11 digits starting with 0 (e.g. 09876543210)
        if (strlen($clean) === 11 && str_starts_with($clean, '0')) {
            return '91' . substr($clean, 1);
        }

        return $clean;
    }

    /**
     * Parse and normalize one or more phone numbers from a delimited string or array.
     *
     * @param string|array<int, mixed>|null $input
     * @return array<int, string>
     */
    public function parseAndNormalizeNumbers(string|array|null $input): array
    {
        if ($input === null || $input === '' || $input === []) {
            return [];
        }

        $rawItems = is_array($input)
            ? $input
            : (preg_split('/[\r\n,;]+/', $input) ?: []);

        $normalized = [];
        foreach ($rawItems as $item) {
            $clean = $this->normalizePhoneNumber(trim((string) $item));
            if (strlen($clean) >= 7 && strlen($clean) <= 15) {
                $normalized[] = $clean;
            }
        }

        return array_values(array_unique($normalized));
    }

    /**
     * Send a text message to multiple phone numbers and collect per-recipient outcomes.
     *
     * @param string|array<int, mixed> $numbers
     * @param array<string, mixed> $options
     * @return array{dispatched:int, failed:int, recipients:int, results:array<int, array<string, mixed>>}
     */
    public function sendBulkText(
        string|array $numbers,
        string $text,
        array $options = [],
        ?callable $idempotencyKeyResolver = null
    ): array {
        $normalizedNumbers = $this->parseAndNormalizeNumbers($numbers);
        $dispatched = 0;
        $failed = 0;
        $results = [];

        foreach ($normalizedNumbers as $num) {
            $perNumberOptions = $options;
            if ($idempotencyKeyResolver !== null) {
                $perNumberOptions['idempotency_key'] = $idempotencyKeyResolver($num);
            } else {
                $perNumberOptions['idempotency_key'] = 'wuapi-bulk-' . md5($num . $text . microtime(true) . random_int(1000, 9999));
            }

            try {
                $msg = $this->sendText($num, $text, $perNumberOptions);
                $dispatched++;
                $results[] = [
                    'phone'      => $num,
                    'status'     => 'sent',
                    'message_id' => $msg->id,
                    'data'       => $msg,
                ];
            } catch (\Throwable $e) {
                $failed++;
                $results[] = [
                    'phone'  => $num,
                    'status' => 'failed',
                    'error'  => $e->getMessage(),
                ];
            }
        }

        return [
            'dispatched' => $dispatched,
            'failed'     => $failed,
            'recipients' => count($normalizedNumbers),
            'results'    => $results,
        ];
    }

    /**
     * Send a plain text message.
     */
    public function sendText(
        string $toNumber,
        string $text,
        array $options = []
    ): WhatsAppMessage {
        if ($this->isEmergencyStopActive()) {
            throw new Exception("WhatsApp messaging is temporarily disabled due to Emergency Stop.");
        }

        $normalizedTo = $this->normalizePhoneNumber($toNumber);
        $customer = $options['customer'] ?? null;

        if ($customer instanceof Customer && !$customer->hasWhatsAppConsent()) {
            throw new Exception("Customer has opted out of WhatsApp notifications.");
        }

        $account = $this->resolveAccount($options['account_id'] ?? null);
        $idempotencyKey = $options['idempotency_key'] ?? ('wuapi-txt-' . md5($normalizedTo . $text . ($options['reference_id'] ?? '')));

        // Check if message with same idempotency key already exists
        $existing = WhatsAppMessage::where('idempotency_key', $idempotencyKey)->first();
        if ($existing && in_array($existing->status, ['sent', 'delivered', 'read'])) {
            return $existing;
        }

        $msgRecord = WhatsAppMessage::updateOrCreate(
            ['idempotency_key' => $idempotencyKey],
            [
                'company_id'     => $options['company_id'] ?? null,
                'branch_id'      => $options['branch_id'] ?? null,
                'account_id'     => $account->account_id,
                'customer_id'    => $customer?->id ?? ($options['customer_id'] ?? null),
                'to_number'      => $normalizedTo,
                'type'           => 'text',
                'category'       => $options['category'] ?? 'manual',
                'reference_type' => $options['reference_type'] ?? null,
                'reference_id'   => $options['reference_id'] ?? null,
                'status'         => 'queued',
                'text'           => $text,
            ]
        );

        $payload = [
            'accountId' => $account->account_id,
            'to'        => $normalizedTo,
            'type'      => 'text',
            'text'      => $text,
        ];

        try {
            $response = $this->client->sendMessage($payload, $idempotencyKey);
            $data = $response['data'] ?? $response['message'] ?? $response;
            $messageId = $data['id'] ?? $data['messageId'] ?? $response['id'] ?? $response['messageId'] ?? null;

            $msgRecord->update([
                'message_id' => $messageId,
                'status'     => 'sent',
                'sent_at'    => now(),
            ]);

            return $msgRecord->fresh();
        } catch (\Throwable $e) {
            $msgRecord->update([
                'status'        => 'failed',
                'failed_at'     => now(),
                'error_message' => $e->getMessage(),
                'retry_count'   => $msgRecord->retry_count + 1,
            ]);
            Log::error("Failed to send WhatsApp text to {$normalizedTo}: " . $e->getMessage());
            throw $e;
        }
    }

    /**
     * Send a document message (e.g. PDF invoice or statement).
     */
    public function sendDocument(
        string $toNumber,
        string $pdfBinary,
        string $filename,
        ?string $caption = null,
        array $options = []
    ): WhatsAppMessage {
        if ($this->isEmergencyStopActive()) {
            throw new Exception("WhatsApp messaging is temporarily disabled due to Emergency Stop.");
        }

        $normalizedTo = $this->normalizePhoneNumber($toNumber);
        $customer = $options['customer'] ?? null;

        if ($customer instanceof Customer && !$customer->hasWhatsAppConsent()) {
            throw new Exception("Customer has opted out of WhatsApp notifications.");
        }

        $account = $this->resolveAccount($options['account_id'] ?? null);
        $idempotencyKey = $options['idempotency_key'] ?? ('wuapi-doc-' . md5($normalizedTo . $filename . ($options['reference_id'] ?? '')));

        // Check if message with same idempotency key already exists
        $existing = WhatsAppMessage::where('idempotency_key', $idempotencyKey)->first();
        if ($existing && in_array($existing->status, ['sent', 'delivered', 'read'])) {
            return $existing;
        }

        $msgRecord = WhatsAppMessage::updateOrCreate(
            ['idempotency_key' => $idempotencyKey],
            [
                'company_id'     => $options['company_id'] ?? null,
                'branch_id'      => $options['branch_id'] ?? null,
                'account_id'     => $account->account_id,
                'customer_id'    => $customer?->id ?? ($options['customer_id'] ?? null),
                'to_number'      => $normalizedTo,
                'type'           => 'document',
                'category'       => $options['category'] ?? 'manual',
                'reference_type' => $options['reference_type'] ?? null,
                'reference_id'   => $options['reference_id'] ?? null,
                'status'         => 'queued',
                'text'           => $caption,
                'media_meta'     => ['filename' => $filename, 'mimeType' => 'application/pdf', 'size' => strlen($pdfBinary)],
            ]
        );

        try {
            // 1. Upload file via Wuapi upload API
            $base64Data = base64_encode($pdfBinary);
            $uploadRes = $this->client->uploadFile('application/pdf', $filename, $base64Data);
            $uploadData = $uploadRes['data'] ?? $uploadRes['upload'] ?? $uploadRes;
            $uploadId = $uploadData['id'] ?? $uploadData['uploadId'] ?? $uploadRes['id'] ?? $uploadRes['uploadId'] ?? null;

            if (!$uploadId) {
                Log::error("Wuapi file upload missing upload ID", ['response' => $uploadRes]);
                throw new Exception("Wuapi file upload failed: missing upload ID.");
            }

            // 2. Dispatch document message referencing uploadId
            $payload = [
                'accountId' => $account->account_id,
                'to'        => $normalizedTo,
                'type'      => 'document',
                'media'     => [
                    'uploadId' => $uploadId,
                    'filename' => $filename,
                    'mimeType' => 'application/pdf',
                ],
            ];

            if (!empty($caption)) {
                $payload['text'] = $caption;
            }

            $response = $this->client->sendMessage($payload, $idempotencyKey);
            $msgData = $response['data'] ?? $response['message'] ?? $response;
            $messageId = $msgData['id'] ?? $msgData['messageId'] ?? $response['id'] ?? $response['messageId'] ?? null;

            $msgRecord->update([
                'message_id' => $messageId,
                'status'     => 'sent',
                'sent_at'    => now(),
                'media_meta' => array_merge($msgRecord->media_meta ?? [], ['upload_id' => $uploadId]),
            ]);

            return $msgRecord->fresh();
        } catch (\Throwable $e) {
            $msgRecord->update([
                'status'        => 'failed',
                'failed_at'     => now(),
                'error_message' => $e->getMessage(),
                'retry_count'   => $msgRecord->retry_count + 1,
            ]);
            Log::error("Failed to send WhatsApp document to {$normalizedTo}: " . $e->getMessage());
            throw $e;
        }
    }

    /**
     * Resolve target account or fallback to default.
     */
    protected function resolveAccount(?string $accountId): WhatsAppAccount
    {
        if ($accountId) {
            $account = WhatsAppAccount::where('account_id', $accountId)->where('is_active', true)->first();
            if ($account) {
                return $account;
            }
        }

        $default = $this->accountService->getDefaultAccount();
        if (!$default) {
            throw new Exception("No active WhatsApp account found. Please connect an account in Settings.");
        }

        return $default;
    }
}
