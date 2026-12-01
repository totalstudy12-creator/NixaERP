<?php

namespace App\Http\Controllers\Api\Wuapi;

use App\Http\Controllers\Controller;
use App\Models\WhatsAppMessage;
use App\Services\Wuapi\WuapiMessageService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Exception;

class WuapiMessageController extends Controller
{
    public function __construct(protected WuapiMessageService $messageService)
    {
    }

    /**
     * Get paginated WhatsApp outbox with filters.
     */
    public function index(Request $request): JsonResponse
    {
        $query = WhatsAppMessage::with(['customer:id,name,phone,whatsapp_number', 'account:id,account_id,name'])
            ->orderBy('created_at', 'desc');

        if ($request->filled('status')) {
            $query->where('status', $request->input('status'));
        }

        if ($request->filled('category')) {
            $query->where('category', $request->input('category'));
        }

        if ($request->filled('search')) {
            $s = $request->input('search');
            $query->where(function ($q) use ($s) {
                $q->where('to_number', 'like', "%{$s}%")
                  ->orWhere('text', 'like', "%{$s}%")
                  ->orWhere('message_id', 'like', "%{$s}%");
            });
        }

        if ($request->filled('from_date')) {
            $query->whereDate('created_at', '>=', $request->input('from_date'));
        }

        if ($request->filled('to_date')) {
            $query->whereDate('created_at', '<=', $request->input('to_date'));
        }

        $perPage = min((int) ($request->input('per_page', 25)), 100);
        $messages = $query->paginate($perPage);

        return response()->json([
            'success'  => true,
            'messages' => $messages,
        ]);
    }

    /**
     * Delivery statistics breakdown.
     */
    public function stats(Request $request): JsonResponse
    {
        $stats = [
            'total'     => WhatsAppMessage::count(),
            'queued'    => WhatsAppMessage::where('status', 'queued')->count(),
            'sent'      => WhatsAppMessage::where('status', 'sent')->count(),
            'delivered' => WhatsAppMessage::where('status', 'delivered')->count(),
            'read'      => WhatsAppMessage::where('status', 'read')->count(),
            'failed'    => WhatsAppMessage::where('status', 'failed')->count(),
        ];

        return response()->json([
            'success' => true,
            'stats'   => $stats,
        ]);
    }

    /**
     * Send a custom or test message directly from UI (supports single or multiple phone numbers).
     */
    public function sendManual(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'to_number'    => 'nullable|string|max:2000',
            'to_numbers'   => 'nullable|array',
            'to_numbers.*' => 'nullable|string|max:30',
            'text'         => 'required|string|max:4000',
            'account_id'   => 'nullable|string|max:100',
        ]);

        $numbers = array_values(array_unique(array_merge(
            $this->messageService->parseAndNormalizeNumbers($validated['to_numbers'] ?? []),
            $this->messageService->parseAndNormalizeNumbers($validated['to_number'] ?? null)
        )));

        if (empty($numbers)) {
            return response()->json([
                'success' => false,
                'message' => 'Please enter at least one valid phone number.',
            ], 422);
        }

        if (count($numbers) === 1) {
            try {
                $msg = $this->messageService->sendText(
                    $numbers[0],
                    $validated['text'],
                    [
                        'category'        => 'manual',
                        'account_id'      => $validated['account_id'] ?? null,
                        'idempotency_key' => 'wuapi-manual-' . md5($numbers[0] . $validated['text'] . microtime(true) . random_int(1000, 9999)),
                    ]
                );

                return response()->json([
                    'success'    => true,
                    'message'    => 'Message sent successfully!',
                    'data'       => $msg,
                    'dispatched' => 1,
                    'failed'     => 0,
                    'recipients' => 1,
                ]);
            } catch (\Throwable $e) {
                return response()->json([
                    'success' => false,
                    'message' => 'Failed to send message: ' . $e->getMessage(),
                ], 400);
            }
        }

        $bulk = $this->messageService->sendBulkText(
            $numbers,
            $validated['text'],
            [
                'category'   => 'manual',
                'account_id' => $validated['account_id'] ?? null,
            ],
            fn (string $num) => 'wuapi-manual-' . md5($num . $validated['text'] . microtime(true) . random_int(1000, 9999))
        );

        if ($bulk['dispatched'] === 0) {
            $firstError = collect($bulk['results'])->firstWhere('status', 'failed')['error'] ?? 'Unknown error';
            return response()->json([
                'success' => false,
                'message' => 'Failed to send message: ' . $firstError,
                'data'    => $bulk,
            ], 400);
        }

        $summaryMsg = "Message sent to {$bulk['dispatched']} of {$bulk['recipients']} recipient(s)"
            . ($bulk['failed'] > 0 ? " ({$bulk['failed']} failed)." : '.');

        return response()->json([
            'success'    => true,
            'message'    => $summaryMsg,
            'data'       => $bulk['results'][0]['data'] ?? null,
            'dispatched' => $bulk['dispatched'],
            'failed'     => $bulk['failed'],
            'recipients' => $bulk['recipients'],
            'results'    => array_map(fn (array $r) => [
                'phone'      => $r['phone'],
                'status'     => $r['status'],
                'message_id' => $r['message_id'] ?? null,
                'error'      => $r['error'] ?? null,
            ], $bulk['results']),
        ]);
    }

    /**
     * Retry sending a failed message.
     */
    public function retry(Request $request, int $id): JsonResponse
    {
        $message = WhatsAppMessage::findOrFail($id);

        try {
            $message->update(['status' => 'queued', 'error_message' => null]);
            $retried = $this->messageService->sendText($message->to_number, $message->text ?? '', [
                'category'       => $message->category,
                'account_id'     => $message->account_id,
                'customer_id'    => $message->customer_id,
                'reference_type' => $message->reference_type,
                'reference_id'   => $message->reference_id,
                'idempotency_key'=> 'retry-' . $message->id . '-' . time(),
            ]);

            return response()->json([
                'success' => true,
                'message' => 'Message re-sent successfully.',
                'data'    => $retried,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Retry failed: ' . $e->getMessage(),
            ], 400);
        }
    }
}
