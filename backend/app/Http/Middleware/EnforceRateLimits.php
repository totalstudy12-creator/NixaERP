<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Services\IpSecurityService;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\RateLimiter;
use Symfony\Component\HttpFoundation\Response;

class EnforceRateLimits
{
    public function __construct(
        private readonly IpSecurityService $ipSecurity
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        if (!$request->is('api/*')) {
            return $next($request);
        }

        $settings = $this->ipSecurity->getSettings();
        if (empty($settings['rate_limiting_enabled'])) {
            return $next($request);
        }

        $category = $this->classifyEndpoint($request);
        $limits = $settings['rate_limits'][$category] ?? null;
        if (!is_array($limits)) {
            return $next($request);
        }

        $maxAttempts = max(1, (int) ($limits['max_attempts'] ?? 120)) + max(0, (int) ($limits['burst'] ?? 0));
        $decaySeconds = max(10, (int) ($limits['decay_seconds'] ?? 60));
        $scope = (string) ($limits['scope'] ?? 'ip');

        $clientIp = $this->ipSecurity->getClientIp($request);
        $user = $request->user();
        if (!$user) {
            try {
                $user = Auth::guard('sanctum')->user();
            } catch (\Throwable) {
                $user = null;
            }
        }

        // Exempt authenticated health checks from general rate-limit throttling
        if ($request->is('api/status') && $user instanceof User) {
            return $next($request);
        }

        $keyParts = ['nixa_rl', $category];
        if ($scope === 'user' && $user instanceof User) {
            $keyParts[] = 'u:' . $user->id;
            if ($user->company_id) {
                $keyParts[] = 'c:' . $user->company_id;
            }
        } else {
            $keyParts[] = 'ip:' . $clientIp;
        }
        $limiterKey = implode(':', $keyParts);

        if (RateLimiter::tooManyAttempts($limiterKey, $maxAttempts)) {
            $retryAfter = max(1, RateLimiter::availableIn($limiterKey));

            $this->ipSecurity->recordThreatSignal(
                ip: $clientIp,
                eventType: 'rate_limit_exceeded',
                riskDelta: 15,
                reason: "Rate limit exceeded for category '{$category}' ({$maxAttempts}/{$decaySeconds}s)",
                user: $user instanceof User ? $user : null,
                request: $request,
                metadata: ['category' => $category, 'limit' => $maxAttempts]
            );

            $response = response()->json([
                'success' => false,
                'code'    => 'RATE_LIMIT_EXCEEDED',
                'message' => 'Too many requests. Please slow down and try again shortly.',
                'data'    => [
                    'category'    => $category,
                    'retry_after' => $retryAfter,
                ],
            ], Response::HTTP_TOO_MANY_REQUESTS);

            $response->headers->set('Retry-After', (string) $retryAfter);
            $response->headers->set('X-RateLimit-Limit', (string) $maxAttempts);
            $response->headers->set('X-RateLimit-Remaining', '0');

            return $response;
        }

        RateLimiter::hit($limiterKey, $decaySeconds);
        $remaining = max(0, RateLimiter::remaining($limiterKey, $maxAttempts));

        $response = $next($request);
        $response->headers->set('X-RateLimit-Limit', (string) $maxAttempts);
        $response->headers->set('X-RateLimit-Remaining', (string) $remaining);

        return $response;
    }

    private function classifyEndpoint(Request $request): string
    {
        if ($request->is('api/login') || $request->is('api/auth/login')) {
            return 'login';
        }
        if ($request->is('api/auth/2fa/verify')) {
            return 'otp';
        }
        if ($request->is('api/auth/forgot-password') || $request->is('api/auth/reset-password')) {
            return 'password_reset';
        }
        if (
            $request->is('api/public/*') ||
            $request->is('api/status') ||
            $request->is('api/maintenance/status') ||
            $request->is('api/v1/apps/*')
        ) {
            return 'public_api';
        }
        if (
            $request->is('api/security/*') ||
            $request->is('api/system/*') ||
            $request->is('api/users*') ||
            $request->is('api/roles*') ||
            $request->is('api/settings*') ||
            $request->is('api/backups*') ||
            $request->is('api/audit-logs*')
        ) {
            return 'sensitive_api';
        }
        if ($request->filled('search') || $request->filled('q') || str_contains($request->path(), 'search')) {
            return 'search_api';
        }

        return 'general_api';
    }
}
