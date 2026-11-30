<?php

namespace App\Http\Controllers\Api\Wuapi;

use App\Http\Controllers\Controller;
use App\Services\Wuapi\WuapiWebhookService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class WuapiWebhookController extends Controller
{
    public function __construct(protected WuapiWebhookService $webhookService)
    {
    }

    /**
     * Handle incoming webhook requests from Wuapi.
     */
    public function handle(Request $request): JsonResponse
    {
        $signature = $request->header('Wuapi-Signature') ?: $request->header('wuapi-signature');
        $rawBody = $request->getContent();

        // 1. Verify signature
        if (empty($signature) || !$this->webhookService->verifySignature($signature, $rawBody)) {
            Log::warning("Wuapi webhook signature verification failed from IP: {$request->ip()}");
            return response()->json([
                'error'   => 'Unauthorized',
                'message' => 'Invalid or missing Wuapi-Signature header.',
            ], 401);
        }

        // 2. Process event
        $payload = $request->json()->all();
        try {
            $result = $this->webhookService->handleEvent($payload);
            return response()->json([
                'success' => true,
                'result'  => $result,
            ]);
        } catch (\Throwable $e) {
            Log::error("Wuapi webhook handling error: " . $e->getMessage(), ['payload' => $payload]);
            return response()->json([
                'error'   => 'Internal error',
                'message' => 'Error processing webhook event.',
            ], 500);
        }
    }
}
