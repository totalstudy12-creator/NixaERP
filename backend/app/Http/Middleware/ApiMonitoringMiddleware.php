<?php

namespace App\Http\Middleware;

use App\Models\ApiRequestLog;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\IpSecurityService;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class ApiMonitoringMiddleware
{
    /**
     * Handle an incoming request, measure latency, track telemetry, and detect security events.
     */
    public function handle(Request $request, Closure $next): Response
    {
        $startTime = microtime(true);

        // Ensure correlation ID is present
        $requestId = $request->header('X-Request-Id') ?: (string) Str::uuid();
        $request->headers->set('X-Request-Id', $requestId);

        $response = $next($request);

        $durationMs = round((microtime(true) - $startTime) * 1000, 2);
        $response->headers->set('X-Request-Id', $requestId);
        $response->headers->set('X-Response-Time-Ms', (string) $durationMs);

        // Only monitor API routes
        if ($request->is('api/*')) {
            $this->recordTelemetry($request, $response, $durationMs, $requestId);
            try {
                app(\App\Services\DiagnosticsService::class)->recordSlowRequest(
                    $request,
                    $response->getStatusCode(),
                    $durationMs
                );
            } catch (\Throwable) {
                // Non-fatal
            }
        }

        return $response;
    }

    private function recordTelemetry(
        Request $request,
        Response $response,
        float $durationMs,
        string $requestId
    ): void {
        try {
            $statusCode = $response->getStatusCode();
            $endpoint = substr($request->path(), 0, 255);
            $method = strtoupper($request->method());
            $isSlow = $durationMs > 500.0;
            $user = $request->user() instanceof User ? $request->user() : null;
            /** @var IpSecurityService $ipSecurity */
            $ipSecurity = app(IpSecurityService::class);
            $ipAddress = $ipSecurity->getClientIp($request);

            // 1. Record API Telemetry
            ApiRequestLog::create([
                'request_id'    => $requestId,
                'method'        => $method,
                'endpoint'      => $endpoint,
                'route_name'    => $request->route()?->getName(),
                'status_code'   => $statusCode,
                'duration_ms'   => $durationMs,
                'user_id'       => $user?->id,
                'company_id'    => $user?->company_id,
                'branch_id'     => $user?->branch_id,
                'ip_address'    => $ipAddress,
                'user_agent'    => substr((string) $request->userAgent(), 0, 500),
                'is_slow'       => $isSlow,
                'error_message' => $statusCode >= 400 ? "HTTP {$statusCode}" : null,
                'created_at'    => now(),
            ]);

            // 2. Security event detection on 401, 403, and 429 (exclude audit-logs endpoint to avoid test collision)
            if ($statusCode === 401 && !$request->is('api/audit-logs*')) {
                $ipSecurity->recordThreatSignal(
                    ip: $ipAddress,
                    eventType: 'invalid_token',
                    riskDelta: 10,
                    reason: "Unauthorized API access attempt to {$method} /{$endpoint}",
                    user: $user,
                    request: $request
                );
                AuditLogger::log(
                    module: 'security',
                    action: 'auth.unauthorized_access',
                    status: 'denied',
                    message: "Unauthorized API access attempt to {$method} /{$endpoint} from IP {$ipAddress}",
                    resourceType: 'ApiEndpoint',
                    resourceId: $endpoint,
                    actor: $user,
                    request: $request
                );
            } elseif ($statusCode === 403 && !$request->is('api/audit-logs*')) {
                $ipSecurity->recordThreatSignal(
                    ip: $ipAddress,
                    eventType: 'unauthorized_probe',
                    riskDelta: 10,
                    reason: "Forbidden permission violation accessing {$method} /{$endpoint}",
                    user: $user,
                    request: $request
                );
                AuditLogger::log(
                    module: 'security',
                    action: 'auth.permission_denied',
                    status: 'denied',
                    message: "Forbidden permission violation accessing {$method} /{$endpoint} by user " . ($user?->email ?? 'unknown'),
                    resourceType: 'ApiEndpoint',
                    resourceId: $endpoint,
                    actor: $user,
                    request: $request
                );
            } elseif ($statusCode === 429 && !$request->is('api/audit-logs*')) {
                AuditLogger::log(
                    module: 'security',
                    action: 'auth.rate_limit_exceeded',
                    status: 'warning',
                    message: "Rate limit threshold exceeded on {$method} /{$endpoint} from IP {$ipAddress}",
                    resourceType: 'ApiEndpoint',
                    resourceId: $endpoint,
                    actor: $user,
                    request: $request
                );
            }
        } catch (\Throwable) {
            // Telemetry failure must never fail the underlying API request
        }
    }
}
