<?php

namespace App\Jobs;

use App\Models\WhatsAppMessage;
use App\Services\Wuapi\WuapiMessageService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;

class SendWhatsAppMessageJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;
    public int $backoff = 10;

    public function __construct(public int $whatsappMessageId)
    {
    }

    public function handle(WuapiMessageService $messageService): void
    {
        $message = WhatsAppMessage::find($this->whatsappMessageId);
        if (!$message || in_array($message->status, ['sent', 'delivered', 'read', 'cancelled'])) {
            return;
        }

        try {
            if ($message->type === 'document' && !empty($message->media_meta['base64'])) {
                $binary = base64_decode($message->media_meta['base64']);
                $filename = $message->media_meta['filename'] ?? 'document.pdf';
                $messageService->sendDocument($message->to_number, $binary, $filename, $message->text, [
                    'account_id'     => $message->account_id,
                    'category'       => $message->category,
                    'reference_type' => $message->reference_type,
                    'reference_id'   => $message->reference_id,
                    'idempotency_key'=> $message->idempotency_key,
                ]);
            } else {
                $messageService->sendText($message->to_number, $message->text ?? '', [
                    'account_id'     => $message->account_id,
                    'category'       => $message->category,
                    'reference_type' => $message->reference_type,
                    'reference_id'   => $message->reference_id,
                    'idempotency_key'=> $message->idempotency_key,
                ]);
            }
        } catch (\Throwable $e) {
            Log::error("SendWhatsAppMessageJob failed for message #{$this->whatsappMessageId}: " . $e->getMessage());
            throw $e;
        }
    }
}
