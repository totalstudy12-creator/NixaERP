<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Services\MaintenanceService;
use Carbon\Carbon;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

class EnforceMaintenanceMode
{
    public function __construct(
        private readonly MaintenanceService $maintenance
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        if (!$request->is('api/*')) {
            return $next($request);
        }

        $state = $this->maintenance->getEffectiveState();
        if (empty($state['enabled']) || ($state['mode'] ?? MaintenanceService::MODE_NORMAL) === MaintenanceService::MODE_NORMAL) {
            return $next($request);
        }

        // Always allow health & public maintenance status
        if ($this->isAlwaysAllowedPath($request)) {
            return $next($request);
        }

        // Resolve authenticated Sanctum user (expired/invalid tokens yield null)
        $user = $request->user();
        if (!$user) {
            try {
                $user = Auth::guard('sanctum')->user();
            } catch (\Throwable) {
                $user = null;
            }
        }

        // Check authorized RBAC maintenance bypass (never hardcoded role names)
        if ($user instanceof User) {
            $isActive = !method_exists($user, 'isBanned') || !$user->isBanned();
            if ($isActive && $user->hasPermission('system.maintenance.bypass')) {
                $this->maintenance->recordAccessEvent(
                    'bypass_access',
                    $user,
                    $request,
                    (string) $state['mode'],
                    $user->company_id
                );
                return $next($request);
            }
        }

        $mode = (string) $state['mode'];
        $estimatedCompletion = $state['estimated_completion_at'] ?? $state['scheduled_end_at'] ?? null;
        $retryAfter = $this->computeRetryAfter($estimatedCompletion);

        // Full Maintenance Mode: block all non-exempted requests without bypass
        if ($mode === MaintenanceService::MODE_FULL) {
            $this->maintenance->recordAccessEvent(
                'unauthorized_access_blocked',
                $user instanceof User ? $user : null,
                $request,
                $mode,
                $user instanceof User ? $user->company_id : null
            );

            $response = response()->json([
                'success' => false,
                'code'    => 'SYSTEM_MAINTENANCE',
                'message' => 'System is currently under maintenance.',
                'data'    => [
                    'mode'                 => MaintenanceService::MODE_FULL,
                    'title'                => $state['title'] ?? 'System Under Maintenance',
                    'estimated_completion' => $estimatedCompletion,
                ],
            ], Response::HTTP_SERVICE_UNAVAILABLE);

            if ($retryAfter !== null) {
                $response->headers->set('Retry-After', (string) $retryAfter);
            }

            return $response;
        }

        // Read-Only Maintenance Mode: allow safe GET/HEAD/OPTIONS reads; block all writes
        if ($mode === MaintenanceService::MODE_READ_ONLY && !$request->isMethodSafe()) {
            $this->maintenance->recordAccessEvent(
                'readonly_write_blocked',
                $user instanceof User ? $user : null,
                $request,
                $mode,
                $user instanceof User ? $user->company_id : null
            );

            $response = response()->json([
                'success' => false,
                'code'    => 'SYSTEM_READ_ONLY',
                'message' => 'The system is temporarily operating in read-only mode.',
                'data'    => [
                    'mode'                 => MaintenanceService::MODE_READ_ONLY,
                    'estimated_completion' => $estimatedCompletion,
                ],
            ], Response::HTTP_SERVICE_UNAVAILABLE);

            if ($retryAfter !== null) {
                $response->headers->set('Retry-After', (string) $retryAfter);
            }

            return $response;
        }

        return $next($request);
    }

    private function isAlwaysAllowedPath(Request $request): bool
    {
        if (
            $request->is('api/status') ||
            $request->is('api/maintenance/status') ||
            $request->is('api/auth/login') ||
            $request->is('api/login') ||
            $request->is('api/auth/forgot-password') ||
            $request->is('api/auth/reset-password') ||
            $request->is('api/auth/2fa/verify') ||
            $request->is('api/auth/logout') ||
            $request->is('api/logout')
        ) {
            return true;
        }

        // Allow safe GET reads on /me & /profile so authenticated clients can inspect RBAC bypass
        if ($request->isMethodSafe() && (
            $request->is('api/auth/me') ||
            $request->is('api/me') ||
            $request->is('api/auth/profile') ||
            $request->is('api/profile')
        )) {
            return true;
        }

        return false;
    }

    private function computeRetryAfter(?string $estimatedCompletion): ?int
    {
        if (!$estimatedCompletion) {
            return null;
        }
        try {
            $diff = now()->diffInSeconds(Carbon::parse($estimatedCompletion), false);
            return $diff > 0 ? min($diff, 86400) : null;
        } catch (\Throwable) {
            return null;
        }
    }
}
