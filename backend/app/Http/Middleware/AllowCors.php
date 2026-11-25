<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AllowCors
{
    public function handle(Request $request, Closure $next): Response
    {
        $origin = $request->header('Origin');
        $allowedOrigin = env('FRONTEND_URL');

        // Determine appropriate Access-Control-Allow-Origin
        if ($allowedOrigin && $allowedOrigin !== '*') {
            $corsOrigin = $allowedOrigin;
        } elseif ($origin) {
            $corsOrigin = $origin;
        } else {
            $corsOrigin = '*';
        }

        $headers = [
            'Access-Control-Allow-Origin'      => $corsOrigin,
            'Access-Control-Allow-Methods'     => 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
            'Access-Control-Allow-Headers'     => 'Content-Type, Authorization, X-Requested-With, X-Idempotency-Key, X-Request-Id, X-Company-Id, X-Branch-Id, X-Financial-Year, Accept, Origin',
            'Access-Control-Allow-Credentials' => 'true',
            'Access-Control-Max-Age'           => '86400',
        ];

        if ($request->getMethod() === 'OPTIONS') {
            return response('', Response::HTTP_NO_CONTENT, $headers);
        }

        $response = $next($request);

        foreach ($headers as $key => $value) {
            $response->headers->set($key, $value);
        }

        return $response;
    }
}
