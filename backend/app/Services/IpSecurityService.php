<?php

namespace App\Services;

use App\Models\FirewallSetting;
use App\Models\IpAccessRule;
use App\Models\LoginAttempt;
use App\Models\SecurityFirewallEvent;
use App\Models\Setting;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

class IpSecurityService
{
    public const CACHE_RULES_BLOCK = 'nixaerp:firewall:rules:block';
    public const CACHE_RULES_ALLOW = 'nixaerp:firewall:rules:allow';
    public const CACHE_SETTINGS    = 'nixaerp:firewall:settings';

    /**
     * Get authoritative firewall settings (cached 30s with safe DB fallback).
     *
     * @return array<string, mixed>
     */
    public function getSettings(): array
    {
        try {
            $cached = Cache::get(self::CACHE_SETTINGS);
            if (is_array($cached) && array_key_exists('firewall_enabled', $cached)) {
                return $cached;
            }
        } catch (\Throwable) {
            // Fall through to DB
        }

        $defaults = [
            'firewall_enabled'               => true,
            'auto_block_enabled'             => true,
            'rate_limiting_enabled'          => true,
            'auto_block_duration_minutes'    => 120,
            'failed_login_threshold'         => 10,
            'failed_login_window_minutes'    => 15,
            'invalid_token_threshold'        => 15,
            'rate_limit_violation_threshold' => 10,
            'suspicious_403_threshold'       => 20,
            'risk_score_block_threshold'     => 100,
            'rate_limits'                    => FirewallSetting::defaultRateLimits(),
            'trusted_proxies'                => (string) env('TRUSTED_PROXIES', ''),
            'notify_admins_on_auto_block'    => true,
            'log_retention_days'             => 90,
        ];

        if (!Schema::hasTable('firewall_settings')) {
            return $defaults;
        }

        try {
            $row = FirewallSetting::whereNull('company_id')->first();
            if (!$row) {
                $row = FirewallSetting::create(array_merge(['company_id' => null], $defaults));
            }

            $merged = [
                'id'                             => $row->id,
                'firewall_enabled'               => (bool) $row->firewall_enabled,
                'auto_block_enabled'             => (bool) $row->auto_block_enabled,
                'rate_limiting_enabled'          => (bool) $row->rate_limiting_enabled,
                'auto_block_duration_minutes'    => (int) $row->auto_block_duration_minutes,
                'failed_login_threshold'         => (int) $row->failed_login_threshold,
                'failed_login_window_minutes'    => (int) $row->failed_login_window_minutes,
                'invalid_token_threshold'        => (int) $row->invalid_token_threshold,
                'rate_limit_violation_threshold' => (int) $row->rate_limit_violation_threshold,
                'suspicious_403_threshold'       => (int) $row->suspicious_403_threshold,
                'risk_score_block_threshold'     => (int) $row->risk_score_block_threshold,
                'rate_limits'                    => array_replace_recursive(FirewallSetting::defaultRateLimits(), $row->rate_limits ?? []),
                'trusted_proxies'                => (string) ($row->trusted_proxies ?? env('TRUSTED_PROXIES', '')),
                'notify_admins_on_auto_block'    => (bool) $row->notify_admins_on_auto_block,
                'log_retention_days'             => (int) $row->log_retention_days,
                'updated_at'                     => $row->updated_at?->toIso8601String(),
                'updated_by'                     => $row->updatedByUser ? [
                    'id'    => $row->updatedByUser->id,
                    'name'  => $row->updatedByUser->name,
                    'email' => $row->updatedByUser->email,
                ] : null,
            ];

            try {
                Cache::put(self::CACHE_SETTINGS, $merged, now()->addSeconds(30));
            } catch (\Throwable) {
                // Non-fatal
            }

            return $merged;
        } catch (\Throwable $e) {
            Log::warning('Firewall settings DB read failed; using safe defaults', ['error' => $e->getMessage()]);
            return $defaults;
        }
    }

    /**
     * Persist updated global firewall & rate-limit settings transactionally.
     *
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function updateSettings(array $input, User $actor, ?Request $request = null): array
    {
        $before = $this->getSettings();

        DB::transaction(function () use ($input, $actor) {
            $row = FirewallSetting::whereNull('company_id')->lockForUpdate()->first();
            if (!$row) {
                $row = new FirewallSetting(['company_id' => null]);
            }

            foreach ([
                'firewall_enabled',
                'auto_block_enabled',
                'rate_limiting_enabled',
                'notify_admins_on_auto_block',
            ] as $boolField) {
                if (array_key_exists($boolField, $input)) {
                    $row->{$boolField} = (bool) $input[$boolField];
                }
            }

            foreach ([
                'auto_block_duration_minutes',
                'failed_login_threshold',
                'failed_login_window_minutes',
                'invalid_token_threshold',
                'rate_limit_violation_threshold',
                'suspicious_403_threshold',
                'risk_score_block_threshold',
                'log_retention_days',
            ] as $intField) {
                if (array_key_exists($intField, $input)) {
                    $row->{$intField} = max(1, (int) $input[$intField]);
                }
            }

            if (array_key_exists('rate_limits', $input) && is_array($input['rate_limits'])) {
                $current = $row->rate_limits ?? FirewallSetting::defaultRateLimits();
                foreach ($input['rate_limits'] as $category => $cfg) {
                    if (!is_array($cfg) || !isset(FirewallSetting::defaultRateLimits()[$category])) {
                        continue;
                    }
                    $current[$category] = [
                        'max_attempts'  => max(1, min(10000, (int) ($cfg['max_attempts'] ?? $current[$category]['max_attempts']))),
                        'decay_seconds' => max(10, min(86400, (int) ($cfg['decay_seconds'] ?? $current[$category]['decay_seconds']))),
                        'burst'         => max(0, min(500, (int) ($cfg['burst'] ?? $current[$category]['burst'] ?? 0))),
                        'scope'         => in_array($cfg['scope'] ?? 'ip', ['ip', 'user'], true) ? $cfg['scope'] : ($current[$category]['scope'] ?? 'ip'),
                    ];
                }
                $row->rate_limits = $current;
            }

            if (array_key_exists('trusted_proxies', $input)) {
                $row->trusted_proxies = $input['trusted_proxies'] !== null ? trim((string) $input['trusted_proxies']) : null;
            }

            $row->updated_by = $actor->id;
            $row->save();
        });

        $this->flushCache();
        $after = $this->getSettings();

        $this->recordFirewallEvent(
            ip: $request ? $this->getClientIp($request) : '127.0.0.1',
            eventType: 'settings_updated',
            severity: 'medium',
            reason: 'Global firewall or rate-limit settings updated',
            user: $actor,
            request: $request,
            metadata: [
                'before_enabled' => $before['firewall_enabled'] ?? true,
                'after_enabled'  => $after['firewall_enabled'] ?? true,
            ]
        );

        return $after;
    }

    /**
     * Check if the given client IP is currently blocked by firewall rules.
     */
    public function isIpBlocked(string $ip): bool
    {
        $settings = $this->getSettings();
        if (empty($settings['firewall_enabled'])) {
            return false;
        }

        $normalized = $this->normalizeIp($ip) ?? trim($ip);

        // 1. Allowlist always takes precedence
        if ($this->matchesRuleType($normalized, 'allow')) {
            return false;
        }

        // 2. Check active non-expired block rules
        return $this->findMatchingRule($normalized, 'block') !== null;
    }

    /**
     * Find the first matching active rule of a given type ('block' or 'allow').
     */
    public function findMatchingRule(string $ip, string $type): ?IpAccessRule
    {
        if (!Schema::hasTable('ip_access_rules')) {
            return null;
        }

        $cacheKey = $type === 'allow' ? self::CACHE_RULES_ALLOW : self::CACHE_RULES_BLOCK;

        try {
            $rules = Cache::remember($cacheKey, 60, function () use ($type) {
                return IpAccessRule::query()
                    ->where('type', $type)
                    ->where('is_active', true)
                    ->where(function ($query) {
                        $query->whereNull('expires_at')
                              ->orWhere('expires_at', '>', now());
                    })
                    ->get(['id', 'ip_address', 'type', 'block_scope', 'reason', 'expires_at', 'is_permanent', 'risk_score']);
            });
        } catch (\Throwable) {
            $rules = IpAccessRule::query()
                ->where('type', $type)
                ->where('is_active', true)
                ->where(function ($query) {
                    $query->whereNull('expires_at')
                          ->orWhere('expires_at', '>', now());
                })
                ->get(['id', 'ip_address', 'type', 'block_scope', 'reason', 'expires_at', 'is_permanent', 'risk_score']);
        }

        $isLocalhost = $this->isLocalhostIp($ip);
        $now = now();
        foreach ($rules as $rule) {
            if ($rule->expires_at && $rule->expires_at->lessThanOrEqualTo($now)) {
                continue;
            }
            if ($type === 'block' && $isLocalhost && ($rule->block_scope ?? null) === 'auto') {
                continue;
            }
            if ($this->ipMatchesPattern($ip, $rule->ip_address)) {
                return $rule;
            }
        }

        return null;
    }

    public function matchesRuleType(string $ip, string $type): bool
    {
        return $this->findMatchingRule($ip, $type) !== null;
    }

    /**
     * Normalize single IPv4/IPv6 or CIDR pattern to canonical representation.
     */
    public function normalizePattern(string $value): ?string
    {
        $trimmed = trim($value);
        if ($trimmed === '') {
            return null;
        }

        if (str_contains($trimmed, '/')) {
            [$subnet, $maskRaw] = explode('/', $trimmed, 2);
            if (!is_numeric($maskRaw)) {
                return null;
            }
            $mask = (int) $maskRaw;
            $normSubnet = $this->normalizeIp($subnet);
            if (!$normSubnet) {
                return null;
            }
            if (filter_var($normSubnet, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) && $mask >= 0 && $mask <= 32) {
                return "{$normSubnet}/{$mask}";
            }
            if (filter_var($normSubnet, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) && $mask >= 0 && $mask <= 128) {
                return "{$normSubnet}/{$mask}";
            }
            return null;
        }

        return $this->normalizeIp($trimmed);
    }

    public function normalizeIp(string $ip): ?string
    {
        $trimmed = trim($ip);
        if (!filter_var($trimmed, FILTER_VALIDATE_IP)) {
            return null;
        }
        $packed = @inet_pton($trimmed);
        if ($packed === false) {
            return null;
        }
        $unpacked = @inet_ntop($packed);
        return $unpacked !== false ? $unpacked : $trimmed;
    }

    /**
     * Determine whether an IP address is a loopback / localhost address (IPv4 or IPv6).
     */
    public function isLocalhostIp(string $ip): bool
    {
        $normalized = $this->normalizeIp($ip) ?? trim($ip);

        return in_array($normalized, [
            '127.0.0.1',
            '::1',
            '::ffff:127.0.0.1',
        ], true);
    }

    /**
     * Determine whether an IP address matches a pattern (single IPv4/IPv6 or CIDR block).
     */
    public function ipMatchesPattern(string $ip, string $pattern): bool
    {
        $normIp = $this->normalizeIp($ip) ?? trim($ip);
        $normPattern = $this->normalizePattern($pattern) ?? trim($pattern);

        if ($normIp === $normPattern) {
            return true;
        }

        if (str_contains($normPattern, '/')) {
            [$subnet, $mask] = explode('/', $normPattern, 2);
            $mask = (int) $mask;

            // IPv4 CIDR
            if (
                filter_var($normIp, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) &&
                filter_var($subnet, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)
            ) {
                if ($mask < 0 || $mask > 32) {
                    return false;
                }
                $ipLong = ip2long($normIp);
                $subnetLong = ip2long($subnet);
                if ($ipLong === false || $subnetLong === false) {
                    return false;
                }
                $netMask = $mask === 0 ? 0 : (~0 << (32 - $mask));
                return ($ipLong & $netMask) === ($subnetLong & $netMask);
            }

            // IPv6 CIDR
            if (
                filter_var($normIp, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) &&
                filter_var($subnet, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6)
            ) {
                if ($mask < 0 || $mask > 128) {
                    return false;
                }
                $ipBin = inet_pton($normIp);
                $subnetBin = inet_pton($subnet);
                if ($ipBin === false || $subnetBin === false) {
                    return false;
                }

                $bytes = intdiv($mask, 8);
                $bits = $mask % 8;

                if ($bytes > 0 && strncmp($ipBin, $subnetBin, $bytes) !== 0) {
                    return false;
                }

                if ($bits > 0) {
                    $ipByte = ord($ipBin[$bytes]);
                    $subByte = ord($subnetBin[$bytes]);
                    $subMask = ~(0xFF >> $bits) & 0xFF;
                    return ($ipByte & $subMask) === ($subByte & $subMask);
                }

                return true;
            }
        }

        return false;
    }

    /**
     * Extract real client IP safely:
     * Only honors forwarding headers (CF-Connecting-IP / X-Forwarded-For) when REMOTE_ADDR
     * itself belongs to a configured trusted proxy. Never blindly trusts X-Real-IP / X-Forwarded-For.
     */
    public function getClientIp(Request $request): string
    {
        $remoteAddr = $this->normalizeIp((string) ($request->server('REMOTE_ADDR') ?: $request->ip() ?: '127.0.0.1')) ?: '127.0.0.1';

        $trustedList = $this->getTrustedProxiesList();
        if (empty($trustedList) || !$this->isTrustedProxy($remoteAddr, $trustedList)) {
            return $remoteAddr;
        }

        // Cloudflare CF-Connecting-IP when behind trusted proxy
        $cfIp = $request->headers->get('CF-Connecting-IP');
        if (is_string($cfIp) && ($norm = $this->normalizeIp($cfIp))) {
            return $norm;
        }

        // Walk X-Forwarded-For from right to left, stripping trusted proxies
        $xff = $request->headers->get('X-Forwarded-For');
        if (is_string($xff) && trim($xff) !== '') {
            $hops = array_reverse(array_map('trim', explode(',', $xff)));
            foreach ($hops as $hop) {
                $normHop = $this->normalizeIp($hop);
                if (!$normHop) {
                    continue;
                }
                if (!$this->isTrustedProxy($normHop, $trustedList)) {
                    return $normHop;
                }
            }
        }

        return $remoteAddr;
    }

    /**
     * @return array<int, string>
     */
    public function getTrustedProxiesList(): array
    {
        $raw = (string) ($this->getSettings()['trusted_proxies'] ?? env('TRUSTED_PROXIES', ''));
        if (trim($raw) === '') {
            return [];
        }
        return array_values(array_filter(array_map('trim', explode(',', $raw))));
    }

    /**
     * @param array<int, string> $trustedList
     */
    private function isTrustedProxy(string $ip, array $trustedList): bool
    {
        foreach ($trustedList as $pattern) {
            if ($pattern === '*') {
                return true;
            }
            if ($this->ipMatchesPattern($ip, $pattern)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Record a login attempt and evaluate brute force / abuse thresholds.
     */
    public function recordLoginAttempt(
        string $ip,
        string $email,
        string $status,
        ?string $failureReason = null,
        ?User $user = null,
        ?Request $request = null
    ): LoginAttempt {
        $normIp = $this->normalizeIp($ip) ?? $ip;
        $userAgent = $request ? (string) $request->userAgent() : null;
        $deviceInfo = $this->parseUserAgent($userAgent);

        $attempt = LoginAttempt::create([
            'user_id'        => $user?->id,
            'email'          => $email,
            'ip_address'     => $normIp,
            'user_agent'     => $userAgent ? mb_substr($userAgent, 0, 1000) : null,
            'device_type'    => $deviceInfo['device_type'],
            'browser'        => $deviceInfo['browser'],
            'platform'       => $deviceInfo['platform'],
            'location'       => $user?->location,
            'status'         => $status,
            'failure_reason' => $failureReason,
            'company_id'     => $user?->company_id,
            'branch_id'      => $user?->branch_id,
        ]);

        if ($status === 'failed') {
            $this->handleFailedAttempt($normIp, $email, $user, $request);
        } elseif ($status === 'success' && $user) {
            $this->handleSuccessfulLogin($normIp, $user);
        }

        return $attempt;
    }

    /**
     * Increment failure counters and evaluate automated temporary IP block escalation.
     */
    protected function handleFailedAttempt(string $ip, string $email, ?User $user, ?Request $request = null): void
    {
        if ($user) {
            $user->increment('failed_login_count');
            $user->last_failed_login_at = now();

            $maxUserAttempts = (int) (Setting::where('key', 'security.max_login_attempts')->value('value') ?: 5);
            $lockoutMinutes = (int) (Setting::where('key', 'security.lockout_minutes')->value('value') ?: 15);

            if ($user->failed_login_count >= $maxUserAttempts) {
                $user->lockout_until = now()->addMinutes($lockoutMinutes);
            }
            $user->save();
        }

        $this->recordThreatSignal($ip, 'failed_login', 15, 'Failed login attempt', $user, $request);
    }

    /**
     * Record a suspicious activity signal and trigger automatic temporary block if threshold is reached.
     */
    public function recordThreatSignal(
        string $ip,
        string $eventType,
        int $riskDelta,
        string $reason,
        ?User $user = null,
        ?Request $request = null,
        array $metadata = []
    ): void {
        $normIp = $this->normalizeIp($ip) ?? $ip;
        $isLocalhost = $this->isLocalhostIp($normIp);
        $effectiveRiskDelta = $isLocalhost ? 0 : $riskDelta;
        $severity = $effectiveRiskDelta >= 20 ? 'high' : ($effectiveRiskDelta >= 10 ? 'medium' : 'low');

        $this->recordFirewallEvent(
            ip: $normIp,
            eventType: $eventType,
            severity: $severity,
            reason: $reason,
            user: $user,
            request: $request,
            riskDelta: $effectiveRiskDelta,
            metadata: $isLocalhost ? array_merge($metadata, ['localhost_exempt_from_auto_block' => true]) : $metadata
        );

        // Never auto-block localhost / loopback addresses or evaluate cumulative risk-score blocks for them
        if ($isLocalhost) {
            return;
        }

        $settings = $this->getSettings();
        if (empty($settings['firewall_enabled']) || empty($settings['auto_block_enabled'])) {
            return;
        }

        // Never auto-block allowlisted IPs
        if ($this->matchesRuleType($normIp, 'allow')) {
            return;
        }

        $windowMins = max(5, (int) ($settings['failed_login_window_minutes'] ?? 15));
        $since = now()->subMinutes($windowMins);

        $shouldBlock = false;
        $blockReason = '';

        if ($eventType === 'failed_login') {
            $failedCount = LoginAttempt::query()
                ->where('ip_address', $normIp)
                ->where('status', 'failed')
                ->where('created_at', '>=', $since)
                ->count();
            $threshold = max(3, (int) ($settings['failed_login_threshold'] ?? 10));
            if ($failedCount >= $threshold) {
                $shouldBlock = true;
                $blockReason = "Automatic temporary block: {$failedCount} failed login attempts in {$windowMins} minutes.";
            }
        } elseif ($eventType === 'rate_limit_exceeded') {
            $rlCount = SecurityFirewallEvent::query()
                ->where('ip_address', $normIp)
                ->where('event_type', 'rate_limit_exceeded')
                ->where('created_at', '>=', $since)
                ->count();
            $threshold = max(3, (int) ($settings['rate_limit_violation_threshold'] ?? 10));
            if ($rlCount >= $threshold) {
                $shouldBlock = true;
                $blockReason = "Automatic temporary block: {$rlCount} rate-limit violations in {$windowMins} minutes.";
            }
        } elseif ($eventType === 'invalid_token') {
            $tokCount = SecurityFirewallEvent::query()
                ->where('ip_address', $normIp)
                ->where('event_type', 'invalid_token')
                ->where('created_at', '>=', $since)
                ->count();
            $threshold = max(3, (int) ($settings['invalid_token_threshold'] ?? 15));
            if ($tokCount >= $threshold) {
                $shouldBlock = true;
                $blockReason = "Automatic temporary block: {$tokCount} invalid authentication token attempts.";
            }
        } elseif ($eventType === 'unauthorized_probe') {
            $probeCount = SecurityFirewallEvent::query()
                ->where('ip_address', $normIp)
                ->where('event_type', 'unauthorized_probe')
                ->where('created_at', '>=', $since)
                ->count();
            $threshold = max(5, (int) ($settings['suspicious_403_threshold'] ?? 20));
            if ($probeCount >= $threshold) {
                $shouldBlock = true;
                $blockReason = "Automatic temporary block: {$probeCount} unauthorized endpoint probes.";
            }
        }

        if (!$shouldBlock && Schema::hasTable('security_firewall_events')) {
            $riskSum = (int) SecurityFirewallEvent::query()
                ->where('ip_address', $normIp)
                ->where('created_at', '>=', $since)
                ->sum('risk_delta');
            $riskThreshold = max(30, (int) ($settings['risk_score_block_threshold'] ?? 100));
            if ($riskSum >= $riskThreshold) {
                $shouldBlock = true;
                $blockReason = "Automatic temporary block: cumulative risk score {$riskSum} reached threshold ({$riskThreshold}).";
            }
        }

        if ($shouldBlock && !$this->findMatchingRule($normIp, 'block')) {
            $durationMins = max(5, (int) ($settings['auto_block_duration_minutes'] ?? 120));
            $this->blockIp(
                ip: $normIp,
                reason: $blockReason,
                durationMinutes: $durationMins,
                userId: null,
                blockScope: 'auto',
                riskScore: 100
            );

            $this->recordFirewallEvent(
                ip: $normIp,
                eventType: 'auto_block_triggered',
                severity: 'critical',
                reason: $blockReason,
                user: $user,
                request: $request,
                riskDelta: 0
            );
        }
    }

    protected function handleSuccessfulLogin(string $ip, User $user): void
    {
        $user->failed_login_count = 0;
        $user->lockout_until = null;
        $user->last_login_at = now();
        $user->last_login_ip = $ip;
        $user->save();
    }

    /**
     * Block an IP address or CIDR range (supports minutes or hours, permanent or temporary).
     */
    public function blockIp(
        string $ip,
        ?string $reason = null,
        ?int $durationHours = null,
        ?int $userId = null,
        ?int $durationMinutes = null,
        string $blockScope = 'manual',
        int $riskScore = 0,
        ?string $notes = null,
        ?int $companyId = null
    ): IpAccessRule {
        $normalized = $this->normalizePattern($ip) ?? trim($ip);

        if ($blockScope === 'auto' && $this->isLocalhostIp($normalized)) {
            throw new \InvalidArgumentException('Localhost addresses (127.0.0.1, ::1) are excluded from automatic IP blocking.');
        }

        $expiresAt = null;
        if ($durationMinutes !== null && $durationMinutes > 0) {
            $expiresAt = now()->addMinutes($durationMinutes);
        } elseif ($durationHours !== null && $durationHours > 0) {
            $expiresAt = now()->addHours($durationHours);
        }

        $isPermanent = $expiresAt === null;

        $rule = DB::transaction(function () use ($normalized, $reason, $notes, $userId, $expiresAt, $isPermanent, $blockScope, $riskScore, $companyId) {
            $existing = IpAccessRule::where('ip_address', $normalized)
                ->where('type', 'block')
                ->lockForUpdate()
                ->first();

            if ($existing) {
                $existing->fill([
                    'company_id'     => $companyId ?? $existing->company_id,
                    'reason'         => $reason ?? $existing->reason ?? 'Administrative IP block',
                    'notes'          => $notes ?? $existing->notes,
                    'block_scope'    => $blockScope,
                    'is_permanent'   => $isPermanent,
                    'risk_score'     => max($existing->risk_score ?? 0, $riskScore),
                    'is_active'      => true,
                    'expires_at'     => $expiresAt,
                    'updated_by'     => $userId,
                    'unblocked_by'   => null,
                    'unblocked_at'   => null,
                    'unblock_reason' => null,
                ]);
                $existing->save();
                return $existing;
            }

            return IpAccessRule::create([
                'company_id'   => $companyId,
                'ip_address'   => $normalized,
                'type'         => 'block',
                'block_scope'  => $blockScope,
                'is_permanent' => $isPermanent,
                'risk_score'   => $riskScore,
                'reason'       => $reason ?? 'Administrative IP block',
                'notes'        => $notes,
                'created_by'   => $userId,
                'updated_by'   => $userId,
                'is_active'    => true,
                'expires_at'   => $expiresAt,
            ]);
        });

        $this->flushCache();
        return $rule;
    }

    /**
     * Unblock an IP address or CIDR range by IP string (preserves audit fields).
     */
    public function unblockIp(string $ip, ?int $actorId = null, ?string $reason = null): bool
    {
        $normalized = $this->normalizePattern($ip) ?? trim($ip);

        $affected = IpAccessRule::where('ip_address', $normalized)
            ->where('type', 'block')
            ->where('is_active', true)
            ->update([
                'is_active'      => false,
                'unblocked_by'   => $actorId,
                'unblocked_at'   => now(),
                'unblock_reason' => $reason ?: 'Manual IP unblock',
                'updated_by'     => $actorId,
            ]);

        $this->flushCache();
        return $affected > 0;
    }

    /**
     * Add an IP or CIDR to the allowlist.
     */
    public function allowlistIp(string $ip, ?string $reason = null, ?int $userId = null, ?string $notes = null, ?int $companyId = null): IpAccessRule
    {
        $normalized = $this->normalizePattern($ip) ?? trim($ip);

        $rule = DB::transaction(function () use ($normalized, $reason, $notes, $userId, $companyId) {
            return IpAccessRule::updateOrCreate(
                ['ip_address' => $normalized, 'type' => 'allow'],
                [
                    'company_id'   => $companyId,
                    'reason'       => $reason ?? 'Trusted administrator / office IP allowlist',
                    'notes'        => $notes,
                    'block_scope'  => 'manual',
                    'is_permanent' => true,
                    'is_active'    => true,
                    'expires_at'   => null,
                    'created_by'   => $userId,
                    'updated_by'   => $userId,
                ]
            );
        });

        $this->flushCache();
        return $rule;
    }

    /**
     * Record a hit when a blocked IP is rejected at the firewall.
     */
    public function recordBlockedHit(int $ruleId, string $ip, Request $request): void
    {
        try {
            IpAccessRule::where('id', $ruleId)->update([
                'hit_count'   => DB::raw('hit_count + 1'),
                'last_hit_at' => now(),
            ]);
        } catch (\Throwable) {
            // Non-fatal
        }

        $throttleKey = 'nixaerp:fw_block_log:' . md5($ip);
        try {
            if (!Cache::add($throttleKey, 1, now()->addSeconds(30))) {
                return;
            }
        } catch (\Throwable) {
            // Proceed
        }

        $this->recordFirewallEvent(
            ip: $ip,
            eventType: 'request_blocked',
            severity: 'high',
            reason: "Blocked IP attempted access to {$request->method()} /{$request->path()}",
            user: $request->user() instanceof User ? $request->user() : null,
            request: $request
        );
    }

    public function recordFirewallEvent(
        string $ip,
        string $eventType,
        string $severity = 'info',
        ?string $reason = null,
        ?User $user = null,
        ?Request $request = null,
        int $riskDelta = 0,
        array $metadata = []
    ): void {
        if (!Schema::hasTable('security_firewall_events')) {
            return;
        }

        try {
            $req = $request ?? (app()->bound('request') ? request() : null);
            SecurityFirewallEvent::create([
                'ip_address'     => mb_substr($this->normalizeIp($ip) ?? $ip, 0, 45),
                'user_id'        => $user?->id,
                'company_id'     => $user?->company_id,
                'branch_id'      => $user?->branch_id,
                'request_method' => $req?->method() ? mb_substr($req->method(), 0, 10) : null,
                'endpoint'       => $req ? mb_substr($req->path(), 0, 255) : null,
                'user_agent'     => $req?->userAgent() ? mb_substr((string) $req->userAgent(), 0, 500) : null,
                'event_type'     => $eventType,
                'severity'       => $severity,
                'risk_delta'     => $riskDelta,
                'reason'         => $reason ? mb_substr($reason, 0, 255) : null,
                'metadata'       => empty($metadata) ? null : AuditLogger::maskSensitiveData($metadata),
                'created_at'     => now(),
            ]);
        } catch (\Throwable) {
            // Never crash request handling on log failure
        }
    }

    /**
     * Prune expired firewall event logs according to retention policy without deleting active rules.
     */
    public function pruneOldEvents(): int
    {
        if (!Schema::hasTable('security_firewall_events')) {
            return 0;
        }
        $days = max(7, (int) ($this->getSettings()['log_retention_days'] ?? 90));
        return SecurityFirewallEvent::where('created_at', '<', now()->subDays($days))->delete();
    }

    public function flushCache(): void
    {
        try {
            Cache::forget(self::CACHE_RULES_BLOCK);
            Cache::forget(self::CACHE_RULES_ALLOW);
            Cache::forget(self::CACHE_SETTINGS);
            Cache::forget('ip_rules_block');
            Cache::forget('ip_rules_allow');
        } catch (\Throwable) {
            // Non-fatal
        }
    }

    public function parseUserAgent(?string $ua): array
    {
        if (empty($ua)) {
            return [
                'device_type' => 'Unknown',
                'browser'     => 'Unknown',
                'platform'    => 'Unknown',
            ];
        }

        $platform = 'Unknown';
        if (preg_match('/windows nt/i', $ua)) $platform = 'Windows';
        elseif (preg_match('/macintosh|mac os x/i', $ua)) $platform = 'macOS';
        elseif (preg_match('/android/i', $ua)) $platform = 'Android';
        elseif (preg_match('/iphone|ipad|ipod/i', $ua)) $platform = 'iOS';
        elseif (preg_match('/linux/i', $ua)) $platform = 'Linux';

        $deviceType = 'Desktop';
        if (preg_match('/mobile/i', $ua)) $deviceType = 'Mobile';
        elseif (preg_match('/tablet|ipad/i', $ua)) $deviceType = 'Tablet';
        elseif (preg_match('/bot|crawl|slurp|spider/i', $ua)) $deviceType = 'Bot';

        $browser = 'Unknown';
        if (preg_match('/edg/i', $ua)) $browser = 'Edge';
        elseif (preg_match('/chrome|crios/i', $ua)) $browser = 'Chrome';
        elseif (preg_match('/firefox|fxios/i', $ua)) $browser = 'Firefox';
        elseif (preg_match('/safari/i', $ua) && !preg_match('/chrome/i', $ua)) $browser = 'Safari';
        elseif (preg_match('/opera|opr/i', $ua)) $browser = 'Opera';

        return [
            'device_type' => $deviceType,
            'browser'     => $browser,
            'platform'    => $platform,
        ];
    }
}
