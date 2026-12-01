<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Illuminate\Database\Eloquent\ModelNotFoundException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__ . '/../routes/web.php',
        api: __DIR__ . '/../routes/api.php',
        commands: __DIR__ . '/../routes/console.php',
        health: '/up',
    )

    ->withMiddleware(function (Middleware $middleware): void {
        $trustedProxies = env('TRUSTED_PROXIES');
        if (is_string($trustedProxies) && trim($trustedProxies) !== '') {
            $middleware->trustProxies(
                at: array_values(array_filter(array_map('trim', explode(',', $trustedProxies)))),
                headers: Request::HEADER_X_FORWARDED_FOR |
                         Request::HEADER_X_FORWARDED_HOST |
                         Request::HEADER_X_FORWARDED_PORT |
                         Request::HEADER_X_FORWARDED_PROTO
            );
        }

        $middleware->web(append: [
            \App\Http\Middleware\SecurityHeaders::class,
        ]);

        $middleware->api(prepend: [
            \App\Http\Middleware\AllowCors::class,
            \App\Http\Middleware\SecurityHeaders::class,
            \App\Http\Middleware\EnforceIpFirewall::class,
            \App\Http\Middleware\EnforceRateLimits::class,
            \App\Http\Middleware\ApiMonitoringMiddleware::class,
        ]);

        $middleware->api(append: [
            \App\Http\Middleware\EnforceMaintenanceMode::class,
        ]);

        $middleware->alias([
            'role'                => \App\Http\Middleware\CheckRole::class,
            'permission'          => \App\Http\Middleware\CheckPermission::class,
            'biometric.device'    => \App\Http\Middleware\AuthenticateBiometricDevice::class,
            'maintenance.enforce' => \App\Http\Middleware\EnforceMaintenanceMode::class,
            'ip.firewall'         => \App\Http\Middleware\EnforceIpFirewall::class,
        ]);
    })

    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->reportable(function (\Throwable $e) {
            \App\Services\ErrorMonitoringService::recordException($e);
            try {
                app(\App\Services\DiagnosticsService::class)->recordException($e);
            } catch (\Throwable) {
                // Non-fatal
            }
        });

        $exceptions->render(function (ModelNotFoundException $e, Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Requested resource not found.',
                    'code'    => 'RESOURCE_NOT_FOUND',
                ], 404);
            }
        });

        $exceptions->render(function (NotFoundHttpException $e, Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Endpoint not found.',
                    'code'    => 'NOT_FOUND',
                ], 404);
            }
        });

        $exceptions->render(function (\Throwable $e, Request $request) {
            if (($request->is('api/*') || $request->expectsJson()) && !config('app.debug') && !($e instanceof \Illuminate\Validation\ValidationException) && !($e instanceof \Illuminate\Auth\AuthenticationException) && !($e instanceof \Symfony\Component\HttpKernel\Exception\HttpExceptionInterface)) {
                return response()->json([
                    'success'    => false,
                    'code'       => 'INTERNAL_SERVER_ERROR',
                    'message'    => 'An unexpected error occurred. Please contact support with your reference ID.',
                    'request_id' => $request->header('X-Request-Id'),
                ], 500);
            }
        });
    })

    ->create();
