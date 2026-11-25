<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class AuditLogger
{
    private const SENSITIVE_KEYS = [
        'password',
        'password_confirmation',
        'current_password',
        'token',
        'access_token',
        'plainTextToken',
        'api_key',
        'secret',
        'two_factor_secret',
        'otp',
        'recovery_code',
        'card_number',
        'cvv',
        'pin',
    ];

    /**
     * Record an audit event with sanitized values, actor role, request context, and tamper-hash chain.
     */
    public static function log(
        string $module,
        string $action,
        string $status = 'success',
        string $message = '',
        ?string $resourceType = null,
        string|int|null $resourceId = null,
        ?array $previousValues = null,
        ?array $changedValues = null,
        ?string $reason = null,
        ?User $actor = null,
        ?Request $request = null
    ): AuditLog {
        $req = $request ?? (app()->bound('request') ? request() : null);
        $user = $actor ?? ($req?->user() instanceof User ? $req->user() : null);

        $ipAddress = $req?->ip() ?? '127.0.0.1';
        $userAgent = $req ? (string) $req->userAgent() : null;
        $httpMethod = $req?->method();
        $routePath = $req ? substr($req->path(), 0, 255) : null;
        $requestId = $req?->header('X-Request-Id') ?? (string) Str::uuid();

        // Safe user role snapshot
        $userRole = null;
        if ($user) {
            if ($user->relationLoaded('roles') && $user->roles->isNotEmpty()) {
                $userRole = $user->roles->pluck('name')->join(', ');
            } elseif (method_exists($user, 'roles')) {
                try {
                    $userRole = $user->roles()->pluck('name')->join(', ');
                } catch (\Throwable) {
                    $userRole = 'User';
                }
            }
        }

        $eventId = (string) Str::uuid();
        $now = now();

        // Calculate tamper-evident cryptographic hash chain
        $prevHash = 'GENESIS_ROOT_HASH';
        try {
            $lastLog = DB::table('audit_logs')->orderByDesc('id')->select('tamper_hash')->first();
            if ($lastLog && !empty($lastLog->tamper_hash)) {
                $prevHash = $lastLog->tamper_hash;
            }
        } catch (\Throwable) {
            // Fallback gracefully if table not yet fully initialized
        }

        $tamperPayload = "{$prevHash}|{$eventId}|" . ($user?->id ?? 'system') . "|{$module}|{$action}|{$status}|" . ($resourceType ?? '') . '|' . ($resourceId ?? '') . '|' . $now->toIso8601String();
        $tamperHash = hash_hmac('sha256', $tamperPayload, config('app.key') ?: 'raptor-erp-audit-salt');

        return AuditLog::create([
            'event_id'        => $eventId,
            'user_id'         => $user?->id,
            'user_name'       => $user?->name,
            'user_email'      => $user?->email,
            'user_role'       => $userRole,
            'company_id'      => $user?->company_id,
            'branch_id'       => $user?->branch_id,
            'module'          => $module,
            'action'          => $action,
            'status'          => $status,
            'message'         => $message ?: "{$action} in {$module}",
            'resource_type'   => $resourceType,
            'resource_id'     => $resourceId !== null ? (string) $resourceId : null,
            'previous_values' => $previousValues ? self::maskSensitiveData($previousValues) : null,
            'changed_values'  => $changedValues ? self::maskSensitiveData($changedValues) : null,
            'ip_address'      => $ipAddress,
            'user_agent'      => $userAgent ? mb_substr($userAgent, 0, 1000) : null,
            'http_method'     => $httpMethod,
            'route_path'      => $routePath,
            'request_id'      => $requestId,
            'reason'          => $reason,
            'tamper_hash'     => $tamperHash,
            'is_tampered'     => false,
        ]);
    }

    /**
     * Recursively mask sensitive fields (passwords, tokens, keys) in data arrays.
     */
    public static function maskSensitiveData(array $data): array
    {
        $sanitized = [];

        foreach ($data as $key => $value) {
            $lowerKey = strtolower((string) $key);
            $isSensitive = false;

            foreach (self::SENSITIVE_KEYS as $sensitive) {
                if (str_contains($lowerKey, $sensitive)) {
                    $isSensitive = true;
                    break;
                }
            }

            if ($isSensitive) {
                $sanitized[$key] = '********';
            } elseif (is_array($value)) {
                $sanitized[$key] = self::maskSensitiveData($value);
            } else {
                $sanitized[$key] = $value;
            }
        }

        return $sanitized;
    }

    /**
     * Verify the integrity of the audit log hash chain.
     */
    public static function verifyIntegrity(int $limit = 500): array
    {
        $logs = AuditLog::orderBy('id', 'asc')
            ->whereNotNull('tamper_hash')
            ->limit($limit)
            ->get();

        $totalChecked = $logs->count();
        $tamperedCount = 0;
        $tamperedIds = [];

        $prevHash = 'GENESIS_ROOT_HASH';

        foreach ($logs as $log) {
            $expectedPayload = "{$prevHash}|{$log->event_id}|" . ($log->user_id ?? 'system') . "|{$log->module}|{$log->action}|{$log->status}|" . ($log->resource_type ?? '') . '|' . ($log->resource_id ?? '') . '|' . $log->created_at?->toIso8601String();
            $expectedHash = hash_hmac('sha256', $expectedPayload, config('app.key') ?: 'raptor-erp-audit-salt');

            if ($log->tamper_hash !== $expectedHash) {
                $tamperedCount++;
                $tamperedIds[] = $log->id;
                if (!$log->is_tampered) {
                    $log->update(['is_tampered' => true]);
                }
            } else {
                $prevHash = $log->tamper_hash;
            }
        }

        return [
            'status'         => $tamperedCount === 0 ? 'verified' : 'integrity_violation',
            'total_checked'  => $totalChecked,
            'tampered_count' => $tamperedCount,
            'tampered_ids'   => $tamperedIds,
            'verified_at'    => now()->toIso8601String(),
        ];
    }
}
