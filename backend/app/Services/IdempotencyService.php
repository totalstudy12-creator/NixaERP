<?php

namespace App\Services;

use Closure;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpFoundation\Response as SymfonyResponse;
use Throwable;

class IdempotencyService
{
    /**
     * Executes an operation with idempotency protection.
     *
     * @param string|null $key The idempotency key provided by client (header or payload)
     * @param string $route The route or operation identifier (e.g. 'invoices.store')
     * @param Closure $callback The callback performing the transactional operation
     * @return SymfonyResponse
     */
    public static function run(?string $key, string $route, Closure $callback): SymfonyResponse
    {
        $key = trim((string) $key);

        // If no idempotency key is provided, execute callback normally
        if ($key === '' || !Schema::hasTable('idempotency_keys')) {
            $result = $callback();
            return self::toResponse($result);
        }

        $userId = Auth::id() ?: 0;
        $sanitizedKey = substr($key, 0, 191);

        // Check if this idempotency key has already been recorded
        $existing = DB::table('idempotency_keys')
            ->where('key', $sanitizedKey)
            ->where('user_id', $userId)
            ->where('route', $route)
            ->first();

        if ($existing) {
            if ($existing->status === 'completed') {
                $decoded = json_decode((string) $existing->response_body, true);
                return response()->json(
                    $decoded ?? [],
                    (int) ($existing->response_code ?: 200),
                    ['X-Idempotent-Replayed' => 'true']
                );
            }

            if ($existing->status === 'processing') {
                // If it was created within the last 60 seconds, treat as in-flight
                if (now()->diffInSeconds($existing->created_at) < 60) {
                    return response()->json([
                        'message' => 'A request with this idempotency key is currently processing. Please wait.',
                        'code'    => 'IDEMPOTENCY_IN_FLIGHT',
                    ], Response::HTTP_CONFLICT);
                }
            }
        }

        // Record processing state
        DB::table('idempotency_keys')->updateOrInsert(
            [
                'key'     => $sanitizedKey,
                'user_id' => $userId,
                'route'   => $route,
            ],
            [
                'status'        => 'processing',
                'response_code' => null,
                'response_body' => null,
                'expires_at'    => now()->addDays(7),
                'updated_at'    => now(),
                'created_at'    => now(),
            ]
        );

        try {
            $result = $callback();
            $response = self::toResponse($result);

            $responseCode = $response->getStatusCode();
            $responseBody = $response->getContent();

            // Persist completed state
            DB::table('idempotency_keys')
                ->where('key', $sanitizedKey)
                ->where('user_id', $userId)
                ->where('route', $route)
                ->update([
                    'status'        => 'completed',
                    'response_code' => $responseCode,
                    'response_body' => $responseBody,
                    'updated_at'    => now(),
                ]);

            return $response;
        } catch (Throwable $e) {
            // In case of error, mark as failed so client can safely retry
            DB::table('idempotency_keys')
                ->where('key', $sanitizedKey)
                ->where('user_id', $userId)
                ->where('route', $route)
                ->update([
                    'status'     => 'failed',
                    'updated_at' => now(),
                ]);

            throw $e;
        }
    }

    private static function toResponse(mixed $result): SymfonyResponse
    {
        if ($result instanceof SymfonyResponse) {
            return $result;
        }

        $statusCode = ($result instanceof Model && $result->wasRecentlyCreated) ? 201 : 200;

        return response()->json($result, $statusCode);
    }
}
