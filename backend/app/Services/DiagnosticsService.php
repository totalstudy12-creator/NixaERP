<?php

namespace App\Services;

use App\Models\DiagnosticsAuditLog;
use App\Models\DiagnosticsEvent;
use App\Models\DiagnosticsSession;
use App\Models\DiagnosticsSetting;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Throwable;

class DiagnosticsService
{
    public const CACHE_STATE_KEY = 'nixaerp:diagnostics:state';

    /**
     * Resolve authoritative Production Diagnostics state, enforcing server-side expiration.
     *
     * @return array<string, mixed>
     */
    public function getState(): array
    {
        $state = null;
        try {
            $cached = Cache::get(self::CACHE_STATE_KEY);
            if (is_array($cached) && array_key_exists('is_enabled', $cached)) {
                $state = $cached;
            }
        } catch (\Throwable) {
            $state = null;
        }

        if ($state === null) {
            $state = $this->loadFromDatabase();
            try {
                Cache::put(self::CACHE_STATE_KEY, $state, now()->addSeconds(10));
            } catch (\Throwable) {
                // Non-fatal
            }
        }

        // Enforce server-side automatic expiration regardless of cron or frontend state
        if (!empty($state['is_enabled']) && !empty($state['expires_at'])) {
            $exp = \Carbon\Carbon::parse($state['expires_at']);
            if (now()->greaterThanOrEqualTo($exp)) {
                $this->expireNow();
                $state = $this->loadFromDatabase();
            }
        }

        $appEnv = (string) config('app.env', 'production');
        $appDebug = (bool) config('app.debug', false);

        return array_merge($state, [
            'app_env'                           => $appEnv,
            'app_debug'                         => $appDebug,
            'production_debug_misconfiguration' => ($appEnv === 'production' && $appDebug === true),
        ]);
    }

    public function isDiagnosticsEnabled(): bool
    {
        return (bool) ($this->getState()['is_enabled'] ?? false);
    }

    /**
     * Enable Production Diagnostics Mode (permanent or temporary).
     * Never modifies Laravel's APP_DEBUG.
     *
     * @return array<string, mixed>
     */
    public function enable(User $actor, ?int $durationMinutes = null, ?string $reason = null, ?Request $request = null): array
    {
        $now = now();
        $expiresAt = ($durationMinutes !== null && $durationMinutes > 0)
            ? $now->copy()->addMinutes($durationMinutes)
            : null;

        DB::transaction(function () use ($actor, $durationMinutes, $expiresAt, $reason, $now, $request) {
            $setting = $this->lockSettingRow();

            // Close any previously open sessions
            DiagnosticsSession::whereNull('ended_at')->update([
                'ended_at'    => $now,
                'disabled_by' => $actor->id,
                'end_reason'  => 'superseded',
            ]);

            $setting->fill([
                'is_enabled'      => true,
                'activated_at'    => $now,
                'expires_at'      => $expiresAt,
                'last_enabled_by' => $actor->id,
                'last_changed_at' => $now,
                'last_reason'     => $reason ? self::redactText($reason) : 'Enabled by administrator',
                'updated_by'      => $actor->id,
            ]);
            $setting->save();

            DiagnosticsSession::create([
                'company_id'       => null,
                'enabled_by'       => $actor->id,
                'duration_minutes' => $durationMinutes,
                'started_at'       => $now,
                'expires_at'       => $expiresAt,
                'reason'           => $setting->last_reason,
            ]);

            $this->recordAudit('diagnostics_enabled', $actor, $durationMinutes, $expiresAt, $setting->last_reason, $request);
        });

        $this->flushCache();
        return $this->getAdminOverview();
    }

    /**
     * Disable Production Diagnostics Mode immediately.
     *
     * @return array<string, mixed>
     */
    public function disable(?User $actor, ?string $reason = null, ?Request $request = null, string $endReason = 'manual'): array
    {
        $now = now();

        DB::transaction(function () use ($actor, $reason, $now, $request, $endReason) {
            $setting = $this->lockSettingRow();

            DiagnosticsSession::whereNull('ended_at')->update([
                'ended_at'    => $now,
                'disabled_by' => $actor?->id,
                'end_reason'  => $endReason,
            ]);

            $setting->fill([
                'is_enabled'       => false,
                'expires_at'       => null,
                'last_disabled_by' => $actor?->id,
                'last_changed_at'  => $now,
                'last_reason'      => $reason ? self::redactText($reason) : 'Disabled by administrator',
                'updated_by'       => $actor?->id,
            ]);
            $setting->save();

            $this->recordAudit(
                $endReason === 'expired' ? 'diagnostics_auto_expired' : 'diagnostics_disabled',
                $actor,
                null,
                null,
                $setting->last_reason,
                $request
            );
        });

        $this->flushCache();
        return $this->getAdminOverview();
    }

    /**
     * Enforce expiration when expires_at has passed.
     */
    public function expireNow(): bool
    {
        if (!Schema::hasTable('diagnostics_settings')) {
            return false;
        }

        $expired = false;
        DB::transaction(function () use (&$expired) {
            $setting = DiagnosticsSetting::whereNull('company_id')->lockForUpdate()->first();
            if ($setting && $setting->is_enabled && $setting->expires_at && now()->greaterThanOrEqualTo($setting->expires_at)) {
                $now = now();
                $setting->is_enabled = false;
                $setting->expires_at = null;
                $setting->last_changed_at = $now;
                $setting->last_reason = 'Automatic expiration reached';
                $setting->save();

                DiagnosticsSession::whereNull('ended_at')->update([
                    'ended_at'   => $now,
                    'end_reason' => 'expired',
                ]);

                $this->recordAudit('diagnostics_auto_expired', null, null, null, 'Automatic server-side expiration reached', null);
                $expired = true;
            }
        });

        if ($expired) {
            $this->flushCache();
        }
        return $expired;
    }

    /**
     * Update thresholds & retention settings.
     *
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function updateSettings(array $input, User $actor, ?Request $request = null): array
    {
        DB::transaction(function () use ($input, $actor, $request) {
            $setting = $this->lockSettingRow();

            foreach (['slow_request_threshold_ms', 'slow_query_threshold_ms', 'log_retention_days'] as $intCol) {
                if (array_key_exists($intCol, $input)) {
                    $setting->{$intCol} = max(1, (int) $input[$intCol]);
                }
            }
            foreach (['capture_slow_queries', 'capture_frontend_errors', 'capture_validation_failures'] as $boolCol) {
                if (array_key_exists($boolCol, $input)) {
                    $setting->{$boolCol} = (bool) $input[$boolCol];
                }
            }
            $setting->updated_by = $actor->id;
            $setting->last_changed_at = now();
            $setting->save();

            $this->recordAudit('diagnostics_settings_updated', $actor, null, $setting->expires_at, 'Updated diagnostics thresholds', $request);
        });

        $this->flushCache();
        return $this->getAdminOverview();
    }

    /**
     * Admin dashboard status + counts + recent exceptions.
     *
     * @return array<string, mixed>
     */
    public function getAdminOverview(): array
    {
        $state = $this->getState();

        $totalEvents = Schema::hasTable('diagnostics_events') ? DiagnosticsEvent::count() : 0;
        $errorCount = Schema::hasTable('diagnostics_events')
            ? DiagnosticsEvent::whereIn('severity', ['error', 'critical'])->count()
            : 0;
        $criticalCount = Schema::hasTable('diagnostics_events')
            ? DiagnosticsEvent::where('severity', 'critical')->count()
            : 0;
        $recentExceptions = Schema::hasTable('diagnostics_events')
            ? DiagnosticsEvent::with('user:id,name,email')
                ->whereIn('category', ['backend_exception', 'api_error', 'frontend_error', 'integration_failure', 'queue_failure'])
                ->orderByDesc('created_at')
                ->limit(10)
                ->get()
            : collect();

        $auditHistory = Schema::hasTable('diagnostics_audit_logs')
            ? DiagnosticsAuditLog::orderByDesc('created_at')->limit(15)->get()
            : collect();

        return [
            'state'             => $state,
            'metrics'           => [
                'total_events'   => $totalEvents,
                'error_count'    => $errorCount,
                'critical_count' => $criticalCount,
            ],
            'recent_exceptions' => $recentExceptions,
            'audit_history'     => $auditHistory,
        ];
    }

    /**
     * Record a sanitized diagnostic event (only when Diagnostics Mode is ON, or always for critical config warnings).
     *
     * @param array<string, mixed> $payload
     */
    public function recordEvent(array $payload, bool $forceCritical = false): ?DiagnosticsEvent
    {
        try {
            if (!$forceCritical && !$this->isDiagnosticsEnabled()) {
                return null;
            }
            if (!Schema::hasTable('diagnostics_events')) {
                return null;
            }

            $req = $payload['request'] ?? (app()->bound('request') ? request() : null);
            $user = $payload['user'] ?? ($req?->user() instanceof User ? $req->user() : null);
            $endpoint = $payload['endpoint'] ?? ($req ? substr($req->path(), 0, 255) : null);
            $incidentId = 'INC-' . now()->format('Ymd') . '-' . strtoupper(Str::random(6));

            $event = DiagnosticsEvent::create([
                'incident_id'     => $incidentId,
                'category'        => (string) ($payload['category'] ?? 'backend_exception'),
                'severity'        => (string) ($payload['severity'] ?? 'error'),
                'exception_class' => isset($payload['exception_class']) ? mb_substr((string) $payload['exception_class'], 0, 255) : null,
                'message'         => self::redactText((string) ($payload['message'] ?? 'Diagnostic event recorded.')),
                'sanitized_trace' => isset($payload['trace']) ? self::redactText((string) $payload['trace']) : null,
                'module'          => (string) ($payload['module'] ?? self::detectModule($endpoint)),
                'http_method'     => $payload['http_method'] ?? $req?->method(),
                'endpoint'        => $endpoint,
                'http_status'     => isset($payload['http_status']) ? (int) $payload['http_status'] : null,
                'duration_ms'     => isset($payload['duration_ms']) ? round((float) $payload['duration_ms'], 2) : null,
                'memory_mb'       => round(memory_get_usage(true) / 1024 / 1024, 2),
                'request_id'      => $payload['request_id'] ?? $req?->header('X-Request-Id'),
                'user_id'         => $user?->id,
                'company_id'      => $payload['company_id'] ?? $user?->company_id,
                'branch_id'       => $payload['branch_id'] ?? $user?->branch_id,
                'environment'     => (string) config('app.env', 'production'),
                'status'          => 'open',
                'context'         => !empty($payload['context']) && is_array($payload['context'])
                    ? self::redactArray($payload['context'])
                    : null,
                'created_at'      => now(),
            ]);

            $this->writeProtectedLog($event);

            return $event;
        } catch (Throwable $e) {
            // Safe fallback to file log so critical errors are never silently lost
            try {
                Log::error('DiagnosticsService fallback log', [
                    'original_message' => self::redactText((string) ($payload['message'] ?? '')),
                    'storage_error'    => $e->getMessage(),
                ]);
            } catch (Throwable) {
                // Swallow
            }
            return null;
        }
    }

    public function recordException(Throwable $e, ?Request $request = null): ?DiagnosticsEvent
    {
        if (!$this->isDiagnosticsEnabled()) {
            return null;
        }

        $severity = $e instanceof \Error || $e instanceof \Illuminate\Database\QueryException ? 'critical' : 'error';

        return $this->recordEvent([
            'category'        => 'backend_exception',
            'severity'        => $severity,
            'exception_class' => get_class($e),
            'message'         => $e->getMessage() ?: get_class($e),
            'trace'           => ErrorMonitoringService::sanitizeStackTrace($e->getTraceAsString()),
            'http_status'     => method_exists($e, 'getStatusCode') ? $e->getStatusCode() : 500,
            'request'         => $request,
        ]);
    }

    public function recordSlowRequest(Request $request, int $statusCode, float $durationMs): void
    {
        $state = $this->getState();
        if (empty($state['is_enabled'])) {
            return;
        }

        $threshold = max(100, (int) ($state['slow_request_threshold_ms'] ?? 1000));
        if ($durationMs >= $threshold) {
            $this->recordEvent([
                'category'    => 'slow_request',
                'severity'    => $durationMs >= ($threshold * 2) ? 'critical' : 'warning',
                'message'     => "Slow API request ({$durationMs}ms >= {$threshold}ms threshold) on {$request->method()} /{$request->path()}",
                'http_status' => $statusCode,
                'duration_ms' => $durationMs,
                'request'     => $request,
            ]);
        } elseif ($statusCode >= 500) {
            $this->recordEvent([
                'category'    => 'api_error',
                'severity'    => 'error',
                'message'     => "API HTTP {$statusCode} error on {$request->method()} /{$request->path()}",
                'http_status' => $statusCode,
                'duration_ms' => $durationMs,
                'request'     => $request,
            ]);
        } elseif ($statusCode === 422 && !empty($state['capture_validation_failures'])) {
            $this->recordEvent([
                'category'    => 'validation_error',
                'severity'    => 'warning',
                'message'     => "Validation failure (422) on {$request->method()} /{$request->path()}",
                'http_status' => 422,
                'duration_ms' => $durationMs,
                'request'     => $request,
            ]);
        }
    }

    public function recordSlowQuery(string $sql, float $timeMs): void
    {
        $state = $this->getState();
        if (empty($state['is_enabled']) || empty($state['capture_slow_queries'])) {
            return;
        }

        $threshold = max(50, (int) ($state['slow_query_threshold_ms'] ?? 300));
        if ($timeMs < $threshold) {
            return;
        }

        // Prevent infinite recursion on diagnostics tables
        if (str_contains($sql, 'diagnostics_')) {
            return;
        }

        $this->recordEvent([
            'category'    => 'slow_query',
            'severity'    => $timeMs >= ($threshold * 3) ? 'error' : 'warning',
            'message'     => "Slow SQL query ({$timeMs}ms >= {$threshold}ms): " . mb_substr($sql, 0, 400),
            'duration_ms' => $timeMs,
            'module'      => 'Database',
        ]);
    }

    /**
     * Production Health & Configuration Verification.
     *
     * @return array<string, mixed>
     */
    public function getProductionHealth(): array
    {
        $base = SystemHealthService::checkHealth(true);
        $appEnv = (string) config('app.env', 'production');
        $appDebug = (bool) config('app.debug', false);
        $configCached = app()->configurationIsCached();
        $routesCached = app()->routesAreCached();

        $logPath = storage_path('logs');
        $logsWritable = is_dir($logPath) && is_writable($logPath);

        $diagState = $this->getState();

        $appDebugStatus = ($appEnv === 'production' && $appDebug) ? 'critical' : 'healthy';

        return [
            'overall_status' => $appDebugStatus === 'critical' ? 'critical' : $base['status'],
            'app_env'        => $appEnv,
            'app_debug'      => $appDebug,
            'checks'         => [
                'app_debug_safety' => [
                    'status'  => $appDebugStatus,
                    'message' => $appDebugStatus === 'critical'
                        ? 'CRITICAL: APP_DEBUG=true detected in production! Set APP_DEBUG=false immediately.'
                        : 'APP_DEBUG configuration is safe for current environment.',
                ],
                'config_cache' => [
                    'status' => $appEnv === 'production' && !$configCached ? 'warning' : 'healthy',
                    'cached' => $configCached,
                ],
                'route_cache' => [
                    'status' => $appEnv === 'production' && !$routesCached ? 'warning' : 'healthy',
                    'cached' => $routesCached,
                ],
                'database'  => $base['database'],
                'cache'     => $base['cache'],
                'queue'     => $base['queue'],
                'scheduler' => $base['scheduler'],
                'logs'      => [
                    'status'   => $logsWritable ? 'healthy' : 'critical',
                    'writable' => $logsWritable,
                    'path'     => 'storage/logs',
                ],
                'diagnostics_service' => [
                    'status'     => 'healthy',
                    'is_enabled' => (bool) ($diagState['is_enabled'] ?? false),
                    'expires_at' => $diagState['expires_at'] ?? null,
                ],
            ],
        ];
    }

    public function pruneOldEvents(): int
    {
        if (!Schema::hasTable('diagnostics_events')) {
            return 0;
        }
        $days = max(7, (int) ($this->getState()['log_retention_days'] ?? 30));
        return DiagnosticsEvent::where('created_at', '<', now()->subDays($days))->delete();
    }

    public static function redactText(string $text): string
    {
        $base = base_path();
        $clean = str_replace([$base, '\\'], ['', '/'], $text);

        // Redact key=value secrets
        $clean = preg_replace('/(password|pass|pwd|token|access_token|refresh_token|api_key|key|secret|client_secret|authorization|cookie|dsn)=([^\s&;,"\']+)/i', '$1=********', $clean) ?? $clean;
        // Redact Bearer / Basic auth headers
        $clean = preg_replace('/(Bearer|Basic)\s+[A-Za-z0-9\-\._~\+\/]+=*/i', '$1 ********', $clean) ?? $clean;
        // Redact Google API keys, OAuth secrets, OpenAI keys, GitHub tokens
        $clean = preg_replace('/AIza[0-9A-Za-z_-]{20,}/', 'AIza********', $clean) ?? $clean;
        $clean = preg_replace('/GOCSPX-[0-9A-Za-z_-]{10,}/', 'GOCSPX-********', $clean) ?? $clean;
        $clean = preg_replace('/sk-proj-[0-9A-Za-z_-]{15,}/', 'sk-proj-********', $clean) ?? $clean;
        $clean = preg_replace('/ghp_[0-9A-Za-z]{15,}/', 'ghp_********', $clean) ?? $clean;

        return $clean;
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public static function redactArray(array $data): array
    {
        $sensitive = ['password', 'otp', 'token', 'secret', 'api_key', 'authorization', 'cookie', 'dsn', 'cvv', 'pin', 'card_number'];
        $out = [];
        foreach ($data as $k => $v) {
            $lk = strtolower((string) $k);
            $hit = false;
            foreach ($sensitive as $s) {
                if (str_contains($lk, $s)) {
                    $hit = true;
                    break;
                }
            }
            if ($hit) {
                $out[$k] = '********';
            } elseif (is_array($v)) {
                $out[$k] = self::redactArray($v);
            } elseif (is_string($v)) {
                $out[$k] = self::redactText($v);
            } else {
                $out[$k] = $v;
            }
        }
        return $out;
    }

    public static function detectModule(?string $endpoint): string
    {
        if (!$endpoint) {
            return 'System';
        }
        $ep = strtolower($endpoint);
        if (str_contains($ep, 'auth') || str_contains($ep, 'login') || str_contains($ep, '2fa')) return 'Authentication';
        if (str_contains($ep, 'security') || str_contains($ep, 'roles') || str_contains($ep, 'permissions')) return 'Authorization';
        if (str_contains($ep, 'inventory') || str_contains($ep, 'products') || str_contains($ep, 'warehouse')) return 'Inventory';
        if (str_contains($ep, 'invoices') || str_contains($ep, 'sales')) return 'Sales Invoices';
        if (str_contains($ep, 'purchases') || str_contains($ep, 'suppliers')) return 'Purchase Invoices';
        if (str_contains($ep, 'payments') || str_contains($ep, 'cash-drawer')) return 'Payments';
        if (str_contains($ep, 'customers') || str_contains($ep, 'leads') || str_contains($ep, 'quotations')) return 'CRM';
        if (str_contains($ep, 'ai')) return 'AI Services';
        if (str_contains($ep, 'backup')) return 'Google Drive Backups';
        if (str_contains($ep, 'biometric')) return 'Biometric';
        if (str_contains($ep, 'whatsapp')) return 'WhatsApp';
        if (str_contains($ep, 'maintenance')) return 'Maintenance Mode';
        return 'System';
    }

    public function flushCache(): void
    {
        try {
            Cache::forget(self::CACHE_STATE_KEY);
        } catch (\Throwable) {
            // Non-fatal
        }
    }

    private function loadFromDatabase(): array
    {
        $defaults = [
            'is_enabled'                  => false,
            'activated_at'                => null,
            'expires_at'                  => null,
            'last_enabled_by'             => null,
            'last_disabled_by'            => null,
            'last_changed_at'             => null,
            'last_reason'                 => null,
            'slow_request_threshold_ms'   => 1000,
            'slow_query_threshold_ms'     => 300,
            'capture_slow_queries'        => true,
            'capture_frontend_errors'     => true,
            'capture_validation_failures' => false,
            'log_retention_days'          => 30,
        ];

        if (!Schema::hasTable('diagnostics_settings')) {
            return $defaults;
        }

        try {
            $row = DiagnosticsSetting::with(['lastEnabledByUser:id,name,email', 'lastDisabledByUser:id,name,email'])
                ->whereNull('company_id')
                ->first();

            if (!$row) {
                $row = DiagnosticsSetting::create(['company_id' => null, 'is_enabled' => false]);
            }

            return [
                'is_enabled'                  => (bool) $row->is_enabled,
                'activated_at'                => $row->activated_at?->toIso8601String(),
                'expires_at'                  => $row->expires_at?->toIso8601String(),
                'last_enabled_by'             => $row->lastEnabledByUser ? [
                    'id'    => $row->lastEnabledByUser->id,
                    'name'  => $row->lastEnabledByUser->name,
                    'email' => $row->lastEnabledByUser->email,
                ] : null,
                'last_disabled_by'            => $row->lastDisabledByUser ? [
                    'id'    => $row->lastDisabledByUser->id,
                    'name'  => $row->lastDisabledByUser->name,
                    'email' => $row->lastDisabledByUser->email,
                ] : null,
                'last_changed_at'             => $row->last_changed_at?->toIso8601String(),
                'last_reason'                 => $row->last_reason,
                'slow_request_threshold_ms'   => (int) $row->slow_request_threshold_ms,
                'slow_query_threshold_ms'     => (int) $row->slow_query_threshold_ms,
                'capture_slow_queries'        => (bool) $row->capture_slow_queries,
                'capture_frontend_errors'     => (bool) $row->capture_frontend_errors,
                'capture_validation_failures' => (bool) $row->capture_validation_failures,
                'log_retention_days'          => (int) $row->log_retention_days,
            ];
        } catch (\Throwable) {
            return $defaults;
        }
    }

    private function lockSettingRow(): DiagnosticsSetting
    {
        $row = DiagnosticsSetting::whereNull('company_id')->lockForUpdate()->first();
        if (!$row) {
            $row = DiagnosticsSetting::create(['company_id' => null, 'is_enabled' => false]);
        }
        return $row;
    }

    private function recordAudit(
        string $action,
        ?User $actor,
        ?int $durationMinutes,
        ?\Carbon\Carbon $expiresAt,
        ?string $reason,
        ?Request $request
    ): void {
        if (Schema::hasTable('diagnostics_audit_logs')) {
            DiagnosticsAuditLog::create([
                'action'           => $action,
                'actor_id'         => $actor?->id,
                'actor_name'       => $actor?->name ?? 'System',
                'actor_email'      => $actor?->email,
                'duration_minutes' => $durationMinutes,
                'expires_at'       => $expiresAt,
                'reason'           => $reason ? mb_substr($reason, 0, 500) : null,
                'ip_address'       => $request?->ip() ?? '127.0.0.1',
                'request_id'       => $request?->header('X-Request-Id'),
                'created_at'       => now(),
            ]);
        }

        if (Schema::hasTable('audit_logs')) {
            try {
                AuditLogger::log(
                    module: 'diagnostics',
                    action: $action,
                    status: 'success',
                    message: $reason ?: $action,
                    resourceType: 'DiagnosticsSetting',
                    resourceId: 'global',
                    changedValues: [
                        'duration_minutes' => $durationMinutes,
                        'expires_at'       => $expiresAt?->toIso8601String(),
                    ],
                    reason: $reason,
                    actor: $actor,
                    request: $request
                );
            } catch (\Throwable) {
                // Non-fatal
            }
        }
    }

    private function writeProtectedLog(DiagnosticsEvent $event): void
    {
        try {
            File::ensureDirectoryExists(storage_path('logs'));
            Log::build([
                'driver' => 'daily',
                'path'   => storage_path('logs/diagnostics.log'),
                'days'   => 14,
            ])->info("[{$event->incident_id}] [{$event->category}] [{$event->severity}] {$event->module}: {$event->message}", [
                'endpoint'   => $event->endpoint,
                'status'     => $event->http_status,
                'request_id' => $event->request_id,
                'user_id'    => $event->user_id,
                'trace'      => $event->sanitized_trace ? mb_substr($event->sanitized_trace, 0, 2000) : null,
            ]);
        } catch (\Throwable) {
            // Never fail on file write
        }
    }
}
