<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class SecurityHeaders
{
    public function handle(Request $request, Closure $next): Response
    {
        // 1. Request correlation ID
        $requestId = $request->header('X-Request-Id');
        if (empty($requestId)) {
            $requestId = (string) Str::uuid();
            $request->headers->set('X-Request-Id', $requestId);
        }

        $response = $next($request);

        // 2. Set security headers
        $response->headers->set('X-Request-Id', $requestId);
        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('X-Frame-Options', 'SAMEORIGIN');
        $response->headers->set('X-XSS-Protection', '1; mode=block');
        $response->headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');
        $response->headers->set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

        // 3. Search Engine De-indexing: apply X-Robots-Tag to private ERP & API responses,
        //    while explicitly preserving public customer invoice sharing routes.
        if (!$this->isPublicCustomerRoute($request)) {
            $response->headers->set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
        }

        return $response;
    }

    private function isPublicCustomerRoute(Request $request): bool
    {
        return $request->is('api/public/invoices/*')
            || $request->is('public/invoice/*');
    }
}
