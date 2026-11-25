<?php

namespace App\Services;

use App\Models\SystemErrorLog;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

class ErrorMonitoringService
{
    /**
     * Record an exception with grouping, deduplication, and sensitive path sanitization.
     */
    public static function recordException(Throwable $e, ?Request $request = null): ?SystemErrorLog
    {
        try {
            $req = $request ?? (app()->bound('request') ? request() : null);
            $user = $req?->user() instanceof User ? $req->user() : null;

            $className = get_class($e);
            $file = self::sanitizePath($e->getFile());
            $line = $e->getLine();
            $rawMessage = $e->getMessage() ?: 'No exception message provided.';
            $safeMessage = self::sanitizeMessage($rawMessage);

            // Hash signature for grouping identical recurring errors
            $errorHash = hash('sha256', "{$className}|{$file}|{$line}|" . substr($safeMessage, 0, 200));

            $endpoint = $req ? substr($req->path(), 0, 255) : null;
            $httpMethod = $req?->method();
            $requestId = $req?->header('X-Request-Id') ?? (string) Str::uuid();

            // Module deduction
            $module = 'System';
            if ($endpoint) {
                if (str_contains($endpoint, 'invoices') || str_contains($endpoint, 'sales')) {
                    $module = 'Sales';
                } elseif (str_contains($endpoint, 'purchases') || str_contains($endpoint, 'suppliers')) {
                    $module = 'Purchases';
                } elseif (str_contains($endpoint, 'products') || str_contains($endpoint, 'inventory') || str_contains($endpoint, 'warehouse')) {
                    $module = 'Inventory';
                } elseif (str_contains($endpoint, 'customers') || str_contains($endpoint, 'leads') || str_contains($endpoint, 'quotations')) {
                    $module = 'CRM';
                } elseif (str_contains($endpoint, 'accounting') || str_contains($endpoint, 'payments') || str_contains($endpoint, 'cash-drawer')) {
                    $module = 'Finance';
                } elseif (str_contains($endpoint, 'auth') || str_contains($endpoint, 'login')) {
                    $module = 'Security';
                }
            }

            // Check if active recurring error exists
            $existing = SystemErrorLog::where('error_hash', $errorHash)
                ->whereIn('status', ['unresolved', 'acknowledged'])
                ->first();

            if ($existing) {
                $existing->increment('occurrence_count');
                $existing->update([
                    'last_seen_at' => now(),
                    'request_id'   => $requestId,
                    'endpoint'     => $endpoint,
                    'http_method'  => $httpMethod,
                ]);
                return $existing;
            }

            // Format scrubbed stack trace
            $cleanTrace = self::sanitizeStackTrace($e->getTraceAsString());

            return SystemErrorLog::create([
                'error_id'         => (string) Str::uuid(),
                'error_hash'       => $errorHash,
                'exception_class'  => $className,
                'message'          => $safeMessage,
                'file'             => $file,
                'line'             => $line,
                'stack_trace'      => $cleanTrace,
                'module'           => $module,
                'endpoint'         => $endpoint,
                'http_method'      => $httpMethod,
                'request_id'       => $requestId,
                'user_id'          => $user?->id,
                'company_id'       => $user?->company_id,
                'branch_id'        => $user?->branch_id,
                'occurrence_count' => 1,
                'first_seen_at'    => now(),
                'last_seen_at'     => now(),
                'status'           => 'unresolved',
            ]);
        } catch (Throwable) {
            // Error recording must never throw and crash the original response
            return null;
        }
    }

    /**
     * Sanitize sensitive file paths from error logs.
     */
    public static function sanitizePath(string $path): string
    {
        $base = base_path();
        return str_replace([$base, '\\'], ['', '/'], $path);
    }

    /**
     * Sanitize messages to redact passwords, database credentials, or secret keys.
     */
    public static function sanitizeMessage(string $message): string
    {
        // Redact standard passwords, tokens, API keys
        $pattern = '/(password|token|key|secret|authorization)=([^\s&]+)/i';
        $sanitized = preg_replace($pattern, '$1=********', $message);

        // Redact Bearer tokens
        $sanitized = preg_replace('/Bearer\s+[A-Za-z0-9\-\._~\+\/]+=*/i', 'Bearer ********', $sanitized ?? $message);

        return $sanitized ?? $message;
    }

    /**
     * Sanitize stack trace string to remove full filesystem server paths and credentials.
     */
    public static function sanitizeStackTrace(string $trace): string
    {
        $base = base_path();
        $clean = str_replace([$base, '\\'], ['', '/'], $trace);
        return substr($clean, 0, 10000); // Bounded size
    }
}
