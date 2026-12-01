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
        $middleware->api(prepend: [
            \App\Http\Middleware\AllowCors::class,
            \App\Http\Middleware\SecurityHeaders::class,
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
        ]);
    })

    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->reportable(function (\Throwable $e) {
            \App\Services\ErrorMonitoringService::recordException($e);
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
    })

    ->create();
