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
            $messageId = $response['id'] ?? $response['messageId'] ?? null;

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
            $uploadId = $uploadRes['id'] ?? $uploadRes['uploadId'] ?? null;

            if (!$uploadId) {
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
            $messageId = $response['id'] ?? $response['messageId'] ?? null;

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
