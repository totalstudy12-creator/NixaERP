<?php

namespace App\Http\Middleware;

use App\Services\IpSecurityService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnforceIpFirewall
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
        if (empty($settings['firewall_enabled'])) {
            return $next($request);
        }

        $clientIp = $this->ipSecurity->getClientIp($request);

        // Allowlist takes precedence
        if ($this->ipSecurity->matchesRuleType($clientIp, 'allow')) {
            return $next($request);
        }

        $blockRule = $this->ipSecurity->findMatchingRule($clientIp, 'block');
        if ($blockRule) {
            $this->ipSecurity->recordBlockedHit($blockRule->id, $clientIp, $request);

            return response()->json([
                'success' => false,
                'code'    => 'IP_BLOCKED',
                'message' => 'Access denied. Your IP address has been blocked by the NixaERP Security Firewall.',
                'data'    => [
                    'ip_address' => $clientIp,
                    'expires_at' => $blockRule->expires_at?->toIso8601String(),
                ],
            ], Response::HTTP_FORBIDDEN);
        }

        return $next($request);
    }
}
