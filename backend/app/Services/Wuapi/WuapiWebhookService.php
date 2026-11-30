<?php

namespace App\Services\Wuapi;

use App\Models\Customer;
use App\Models\Setting;
use App\Models\WhatsAppAccount;
use App\Models\WhatsAppMessage;
use App\Models\WhatsAppWebhookEvent;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Log;
use Exception;

class WuapiWebhookService
{
    /**
     * Verify incoming webhook signature using HMAC-SHA256 and tolerance check.
     */
    public function verifySignature(string $signatureHeader, string $rawBody): bool
    {
        $secret = $this->resolveWebhookSecret();
        if (empty($secret)) {
            Log::warning("Wuapi webhook secret is not configured; rejecting unverified payload.");
            return false;
        }

        // Parse header format: t=1732789123,v1=abcdef...
        $parts = explode(',', $signatureHeader);
        $timestamp = null;
        $receivedHash = null;

        foreach ($parts as $part) {
            $kv = explode('=', trim($part), 2);
            if (count($kv) === 2) {
                if ($kv[0] === 't') {
                    $timestamp = $kv[1];
                } elseif ($kv[0] === 'v1') {
                    $receivedHash = $kv[1];
                }
            }
        }

        if (!$timestamp || !$receivedHash) {
            Log::warning("Wuapi webhook signature header is malformed: {$signatureHeader}");
            return false;
        }

        // Replay tolerance: 300 seconds (5 minutes)
        if (abs(time() - (int)$timestamp) > 300) {
            Log::warning("Wuapi webhook timestamp outside tolerance window: delta = " . abs(time() - (int)$timestamp));
            return false;
        }

        $signedPayload = "{$timestamp}.{$rawBody}";
        $computedHash = hash_hmac('sha256', $signedPayload, $secret);

        return hash_equals($computedHash, $receivedHash);
    }

    /**
     * Process an incoming webhook event.
     */
    public function handleEvent(array $payload): array
    {
        $eventId = $payload['id'] ?? ('wh_' . md5(json_encode($payload)));
        $eventType = $payload['event'] ?? $payload['type'] ?? 'unknown';

        // Idempotency: skip if already handled
        $existing = WhatsAppWebhookEvent::where('event_id', $eventId)->first();
        if ($existing) {
            return ['status' => 'already_processed', 'event_id' => $eventId];
        }

        $eventRecord = WhatsAppWebhookEvent::create([
            'event_id'     => $eventId,
            'event_type'   => $eventType,
            'payload'      => $this->sanitizePayload($payload),
            'processed_at' => now(),
        ]);

        $data = $payload['data'] ?? $payload;

        match ($eventType) {
            'message.sent'            => $this->onMessageSent($data),
            'message.delivered'       => $this->onMessageDelivered($data),
            'message.read'            => $this->onMessageRead($data),
            'message.failed'          => $this->onMessageFailed($data),
            'account.connected'       => $this->onAccountConnected($data),
            'account.disconnected'    => $this->onAccountDisconnected($data),
            'account.qr_code_issued'  => $this->onAccountQrIssued($data),
            'message.received'        => $this->onMessageReceived($data),
            'contact.picture_updated',
            'contact.updated',
            'contacts.update',
            'contacts.upsert'         => $this->onContactUpdated($data),
            'story.received',
            'status.received'         => $this->onStoryReceived($data),
            'chats.updated',
            'chat.updated',
            'chats.update',
            'chats.upsert',
            'chats.delete'            => $this->onChatUpdated($data),
            'presence.updated',
            'presence.update'         => $this->onPresenceUpdated($data),
            'group.participant_update',
            'group.update'            => $this->onGroupUpdated($data),
            'message.ack',
            'messages.ack'            => $this->onMessageAck($data),
            'call.received',
            'call.offer'              => $this->onCallReceived($data),
            default                   => Log::debug("Ignored passive Wuapi event: {$eventType}"),
        };

        return ['status' => 'success', 'event_id' => $eventId];
    }

    protected function onMessageSent(array $data): void
    {
        $msgId = $data['id'] ?? $data['messageId'] ?? null;
        if ($msgId) {
            WhatsAppMessage::where('message_id', $msgId)->update([
                'status'  => 'sent',
                'sent_at' => now(),
            ]);
        }
    }

    protected function onMessageDelivered(array $data): void
    {
        $msgId = $data['id'] ?? $data['messageId'] ?? null;
        if ($msgId) {
            WhatsAppMessage::where('message_id', $msgId)->update([
                'status'       => 'delivered',
                'delivered_at' => now(),
            ]);
        }
    }

    protected function onMessageRead(array $data): void
    {
        $msgId = $data['id'] ?? $data['messageId'] ?? null;
        if ($msgId) {
            WhatsAppMessage::where('message_id', $msgId)->update([
                'status'  => 'read',
                'read_at' => now(),
            ]);
        }
    }

    protected function onMessageFailed(array $data): void
    {
        $msgId = $data['id'] ?? $data['messageId'] ?? null;
        $error = $data['error'] ?? $data['errorMessage'] ?? 'Delivery failed';

        if ($msgId) {
            WhatsAppMessage::where('message_id', $msgId)->update([
                'status'        => 'failed',
                'failed_at'     => now(),
                'error_message' => is_array($error) ? json_encode($error) : (string)$error,
            ]);
        }
    }

    protected function onAccountConnected(array $data): void
    {
        $accountId = $data['id'] ?? $data['accountId'] ?? null;
        if ($accountId) {
            WhatsAppAccount::where('account_id', $accountId)->update([
                'status'            => 'ready',
                'phone'             => $data['phoneNumber'] ?? null,
                'profile_name'      => $data['profileName'] ?? null,
                'last_connected_at' => now(),
            ]);
        }
    }

    protected function onAccountDisconnected(array $data): void
    {
        $accountId = $data['id'] ?? $data['accountId'] ?? null;
        if ($accountId) {
            WhatsAppAccount::where('account_id', $accountId)->update([
                'status'            => 'disconnected',
                'disconnect_reason' => $data['reason'] ?? 'Remote disconnect event',
            ]);
        }
    }

    protected function onAccountQrIssued(array $data): void
    {
        $accountId = $data['id'] ?? $data['accountId'] ?? null;
        if ($accountId && !empty($data['qrCode'])) {
            WhatsAppAccount::where('account_id', $accountId)->update([
                'status'      => 'qr_ready',
                'qr_code_url' => $data['qrCode'],
            ]);
        }
    }

    /**
     * Handle incoming message from customer: auto opt-out / opt-in detection
     */
    protected function onMessageReceived(array $data): void
    {
        $from = $data['from'] ?? $data['fromNumber'] ?? null;
        $text = strtoupper(trim($data['text'] ?? ($data['message']['text'] ?? '')));

        if (!$from) {
            return;
        }

        $cleanFrom = preg_replace('/[^0-9]/', '', $from);
        // Look up customer by phone / contact_no / whatsapp_number
        $customer = Customer::where(function ($q) use ($cleanFrom) {
            $q->where('phone', 'like', "%{$cleanFrom}%")
              ->orWhere('contact_no', 'like', "%{$cleanFrom}%")
              ->orWhere('whatsapp_number', 'like', "%{$cleanFrom}%");
        })->first();

        if (!$customer) {
            return;
        }

        $optOutKeywords = ['STOP', 'UNSUBSCRIBE', 'CANCEL', 'ROKO', 'BAND KARO', 'OPT OUT', 'OPTOUT'];
        $optInKeywords = ['START', 'OPTIN', 'OPT IN', 'CHALU', 'RESUME'];

        if (in_array($text, $optOutKeywords)) {
            $customer->update([
                'whatsapp_consent_status' => 'opted_out',
                'whatsapp_opt_out_at'     => now(),
            ]);
            Log::info("Customer #{$customer->id} ({$customer->name}) opted out of WhatsApp messages via inbound '{$text}' keyword.");
        } elseif (in_array($text, $optInKeywords)) {
            $customer->update([
                'whatsapp_consent_status' => 'opted_in',
                'whatsapp_consent_at'     => now(),
            ]);
            Log::info("Customer #{$customer->id} ({$customer->name}) opted into WhatsApp messages via inbound '{$text}' keyword.");
        }
    }

    /**
     * Handle contact profile / picture update event.
     */
    protected function onContactUpdated(array $data): void
    {
        $phone = $data['phone'] ?? $data['from'] ?? $data['id'] ?? $data['jid'] ?? null;
        $pictureUrl = $data['url'] ?? $data['pictureUrl'] ?? $data['imgUrl'] ?? $data['picture'] ?? null;

        if ($phone) {
            $clean = preg_replace('/[^0-9]/', '', (string)$phone);
            if ($clean && !empty($data['profileName'])) {
                WhatsAppAccount::where('phone', 'like', "%{$clean}%")
                    ->update(['profile_name' => $data['profileName']]);
            }
        }

        Log::debug("Wuapi contact picture/profile updated", [
            'has_picture' => !empty($pictureUrl),
        ]);
    }

    /**
     * Handle incoming story / status event.
     */
    protected function onStoryReceived(array $data): void
    {
        Log::debug("Wuapi story broadcast acknowledged");
    }

    /**
     * Handle passive chat list update.
     */
    protected function onChatUpdated(array $data): void
    {
        Log::debug("Wuapi chat state updated");
    }

    /**
     * Handle passive presence update (typing / online status).
     */
    protected function onPresenceUpdated(array $data): void
    {
        Log::debug("Wuapi presence state updated");
    }

    /**
     * Handle passive group update.
     */
    protected function onGroupUpdated(array $data): void
    {
        Log::debug("Wuapi group state updated");
    }

    /**
     * Handle passive message delivery ACK.
     */
    protected function onMessageAck(array $data): void
    {
        $msgId = $data['id'] ?? $data['messageId'] ?? null;
        $status = $data['status'] ?? $data['ack'] ?? null;

        if ($msgId && $status) {
            $normalizedStatus = match ($status) {
                2, 'sent'      => 'sent',
                3, 'delivered' => 'delivered',
                4, 'read'      => 'read',
                default        => null,
            };

            if ($normalizedStatus) {
                WhatsAppMessage::where('message_id', $msgId)
                    ->where('status', '!=', 'read')
                    ->update([
                        'status' => $normalizedStatus,
                        "{$normalizedStatus}_at" => now(),
                    ]);
            }
        }
    }

    /**
     * Handle passive incoming call event.
     */
    protected function onCallReceived(array $data): void
    {
        Log::debug("Wuapi call event acknowledged");
    }

    /**
     * Redact sensitive credentials/tokens from webhook payloads before persistence.
     */
    protected function sanitizePayload(array $payload): array
    {
        $sensitiveKeys = ['api_key', 'apikey', 'secret', 'webhook_secret', 'token', 'auth', 'password', 'pairing_code', 'pairingcode'];

        array_walk_recursive($payload, function (&$value, $key) use ($sensitiveKeys) {
            if (in_array(strtolower((string)$key), $sensitiveKeys, true) && is_string($value)) {
                $value = '[REDACTED]';
            }
        });

        return $payload;
    }

    protected function resolveWebhookSecret(): ?string
    {
        $setting = Setting::where('key', 'whatsapp_wuapi_webhook_secret')->first();
        if ($setting && !empty($setting->value)) {
            try {
                return Crypt::decryptString($setting->value);
            } catch (\Throwable) {
                return $setting->value;
            }
        }

        return config('services.wuapi.webhook_secret') ?: env('WUAPI_WEBHOOK_SECRET');
    }
}
