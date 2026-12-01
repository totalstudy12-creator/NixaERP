<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\IpAccessRule;
use App\Models\LoginAttempt;
use App\Models\SecurityFirewallEvent;
use App\Models\User;
use App\Models\UserSession;
use App\Services\AuditLogger;
use App\Services\IpSecurityService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpFoundation\StreamedResponse;

class SecurityFirewallController extends Controller
{
    public function __construct(
        private readonly IpSecurityService $ipSecurity,
    ) {}

    /**
     * List IP firewall rules with filtering and pagination.
     * GET /api/security/ip-rules
     */
    public function index(Request $request): JsonResponse
    {
        $query = IpAccessRule::with(['creator:id,name,email', 'unblockedByUser:id,name,email']);

        $type = $request->input('type');
        if ($type === 'deny') {
            $type = 'block';
        }
        if ($type && in_array($type, ['block', 'allow'], true)) {
            $query->where('type', $type);
        }

        if ($request->filled('scope') && in_array($request->scope, ['manual', 'auto'], true)) {
            $query->where('block_scope', $request->scope);
        }

        if ($request->filled('search')) {
            $search = trim((string) $request->search);
            $query->where(function ($q) use ($search) {
                $q->where('ip_address', 'like', "%{$search}%")
                  ->orWhere('reason', 'like', "%{$search}%")
                  ->orWhere('notes', 'like', "%{$search}%");
            });
        }

        if ($request->has('active')) {
            $active = $request->boolean('active');
            $query->where('is_active', $active);
            if ($active) {
                $query->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()));
            }
        }

        $rules = $query->orderByDesc('created_at')->paginate(min(100, max(5, $request->integer('per_page', 25))));

        return response()->json([
            'success' => true,
            'data'    => $rules->items(),
            'meta'    => [
                'current_page' => $rules->currentPage(),
                'last_page'    => $rules->lastPage(),
                'per_page'     => $rules->perPage(),
                'total'        => $rules->total(),
            ],
        ]);
    }

    /**
     * Store a new IP firewall rule (IPv4, IPv6, or CIDR).
     * POST /api/security/ip-rules
     */
    public function store(Request $request): JsonResponse
    {
        $rawType = $request->input('type', $request->input('rule_type'));
        if ($rawType === 'deny') {
            $rawType = 'block';
        }

        $payload = array_merge($request->all(), ['type' => $rawType]);

        $validator = Validator::make($payload, [
            'ip_address'       => ['required', 'string', 'max:64', function ($attribute, $value, $fail) {
                if (!$this->ipSecurity->normalizePattern((string) $value)) {
                    $fail('The IP address or CIDR pattern must be a valid IPv4 or IPv6 address.');
                }
            }],
            'type'             => ['required', 'in:block,allow'],
            'reason'           => ['nullable', 'string', 'max:255'],
            'notes'            => ['nullable', 'string', 'max:1000'],
            'duration_hours'   => ['nullable', 'integer', 'min:1', 'max:8760'],
            'duration_minutes' => ['nullable', 'integer', 'min:1', 'max:525600'],
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed',
                'errors'  => $validator->errors(),
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user = $request->user();
        $ip = $this->ipSecurity->normalizePattern((string) $request->input('ip_address'));
        $type = (string) $rawType;
        $reason = trim((string) ($request->input('reason') ?: ($type === 'allow' ? 'Trusted IP allowlist' : 'Administrative IP block')));

        // Emergency self-lockout protection
        $currentIp = $this->ipSecurity->getClientIp($request);
        if ($type === 'block' && $this->ipSecurity->ipMatchesPattern($currentIp, $ip)) {
            return response()->json([
                'success' => false,
                'message' => "Emergency protection: You cannot block your own current administrative IP address ({$currentIp}).",
            ], Response::HTTP_CONFLICT);
        }

        $durationMinutes = $request->filled('duration_minutes') ? $request->integer('duration_minutes') : null;
        $durationHours = $request->filled('duration_hours') ? $request->integer('duration_hours') : null;

        if ($type === 'allow') {
            $rule = $this->ipSecurity->allowlistIp(
                ip: $ip,
                reason: $reason,
                userId: $user?->id,
                notes: $request->input('notes'),
                companyId: $user?->company_id
            );
            $eventType = 'whitelist_added';
        } else {
            $rule = $this->ipSecurity->blockIp(
                ip: $ip,
                reason: $reason,
                durationHours: $durationHours,
                userId: $user?->id,
                durationMinutes: $durationMinutes,
                blockScope: 'manual',
                riskScore: 0,
                notes: $request->input('notes'),
                companyId: $user?->company_id
            );
            $eventType = 'ip_blocked';
        }

        $this->ipSecurity->recordFirewallEvent(
            ip: $ip,
            eventType: $eventType,
            severity: $type === 'block' ? 'high' : 'info',
            reason: $reason,
            user: $user,
            request: $request
        );

        AuditLogger::log(
            'Security',
            "Firewall {$type} rule added",
            'success',
            "IP firewall {$type} rule created for {$ip}",
            'IpAccessRule',
            $rule->id,
            null,
            $rule->toArray(),
            $reason,
            $user,
            $request
        );

        return response()->json([
            'success' => true,
            'message' => $type === 'block' ? "IP {$ip} blocked immediately." : "IP {$ip} added to whitelist.",
            'data'    => $rule->load('creator:id,name,email'),
        ], Response::HTTP_CREATED);
    }

    /**
     * Update block duration, reason, or notes for an existing firewall rule.
     * PUT /api/security/ip-rules/{id}
     */
    public function updateRule(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'reason'           => 'nullable|string|max:255',
            'notes'            => 'nullable|string|max:1000',
            'duration_minutes' => 'nullable|integer|min:1|max:525600',
            'duration_hours'   => 'nullable|integer|min:1|max:8760',
            'is_permanent'     => 'nullable|boolean',
            'is_active'        => 'nullable|boolean',
        ]);

        $rule = IpAccessRule::findOrFail($id);
        $prev = $rule->toArray();

        if (array_key_exists('reason', $validated) && $validated['reason'] !== null) {
            $rule->reason = $validated['reason'];
        }
        if (array_key_exists('notes', $validated)) {
            $rule->notes = $validated['notes'];
        }
        if (!empty($validated['is_permanent'])) {
            $rule->expires_at = null;
            $rule->is_permanent = true;
        } elseif (!empty($validated['duration_minutes'])) {
            $rule->expires_at = now()->addMinutes((int) $validated['duration_minutes']);
            $rule->is_permanent = false;
        } elseif (!empty($validated['duration_hours'])) {
            $rule->expires_at = now()->addHours((int) $validated['duration_hours']);
            $rule->is_permanent = false;
        }
        if (array_key_exists('is_active', $validated)) {
            $rule->is_active = (bool) $validated['is_active'];
        }

        $rule->updated_by = $request->user()?->id;
        $rule->save();
        $this->ipSecurity->flushCache();

        AuditLogger::log(
            'Security',
            'Firewall rule updated',
            'success',
            "Updated firewall rule #{$rule->id} ({$rule->ip_address})",
            'IpAccessRule',
            $rule->id,
            $prev,
            $rule->toArray(),
            $rule->reason,
            $request->user(),
            $request
        );

        return response()->json([
            'success' => true,
            'message' => "Firewall rule for {$rule->ip_address} updated.",
            'data'    => $rule->fresh(['creator:id,name,email', 'unblockedByUser:id,name,email']),
        ]);
    }

    /**
     * Unblock an IP rule cleanly (preserves audit trail and flushes cache immediately).
     * POST /api/security/ip-rules/{id}/unblock
     */
    public function unblockRule(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'reason' => 'nullable|string|max:255',
        ]);

        $rule = IpAccessRule::findOrFail($id);
        $reason = $validated['reason'] ?? 'Unblocked by administrator';

        $rule->update([
            'is_active'      => false,
            'unblocked_by'   => $request->user()?->id,
            'unblocked_at'   => now(),
            'unblock_reason' => $reason,
            'updated_by'     => $request->user()?->id,
        ]);

        $this->ipSecurity->flushCache();
        $this->ipSecurity->recordFirewallEvent(
            ip: $rule->ip_address,
            eventType: $rule->type === 'allow' ? 'whitelist_removed' : 'ip_unblocked',
            severity: 'info',
            reason: $reason,
            user: $request->user(),
            request: $request
        );

        AuditLogger::log(
            'Security',
            'Firewall IP unblocked',
            'success',
            "Unblocked {$rule->ip_address}",
            'IpAccessRule',
            $rule->id,
            null,
            null,
            $reason,
            $request->user(),
            $request
        );

        return response()->json([
            'success' => true,
            'message' => "IP {$rule->ip_address} unblocked immediately.",
            'data'    => $rule->fresh(['creator:id,name,email', 'unblockedByUser:id,name,email']),
        ]);
    }

    /**
     * Emergency unblock by IP address string.
     * POST /api/security/emergency-unblock
     */
    public function emergencyUnblock(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'ip_address' => ['required', 'string', 'max:64', function ($attr, $val, $fail) {
                if (!$this->ipSecurity->normalizePattern((string) $val)) {
                    $fail('Invalid IP or CIDR pattern.');
                }
            }],
            'reason'     => 'nullable|string|max:255',
        ]);

        $ip = $this->ipSecurity->normalizePattern((string) $validated['ip_address']);
        $reason = $validated['reason'] ?? 'Emergency administrator unblock';
        $unblocked = $this->ipSecurity->unblockIp($ip, $request->user()?->id, $reason);

        $this->ipSecurity->recordFirewallEvent(
            ip: $ip,
            eventType: 'emergency_unblock',
            severity: 'medium',
            reason: $reason,
            user: $request->user(),
            request: $request
        );

        return response()->json([
            'success' => true,
            'message' => $unblocked ? "Emergency unblock applied for {$ip}." : "No active block found for {$ip}; cache flushed.",
        ]);
    }

    /**
     * Delete an IP firewall rule.
     * DELETE /api/security/ip-rules/{id}
     */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $rule = IpAccessRule::findOrFail($id);
        $ip = $rule->ip_address;
        $type = $rule->type;
        $rule->delete();

        $this->ipSecurity->flushCache();
        $this->ipSecurity->recordFirewallEvent(
            ip: $ip,
            eventType: $type === 'allow' ? 'whitelist_removed' : 'ip_unblocked',
            severity: 'info',
            reason: 'Rule deleted by administrator',
            user: $request->user(),
            request: $request
        );

        AuditLogger::log(
            'Security',
            'Firewall rule deleted',
            'info',
            "IP {$type} rule for {$ip} was deleted",
            'IpAccessRule',
            $id,
            null,
            null,
            null,
            $request->user(),
            $request
        );

        return response()->json([
            'success' => true,
            'message' => "Rule for {$ip} removed successfully.",
        ]);
    }

    /**
     * List recorded login attempts.
     * GET /api/security/login-attempts
     */
    public function loginAttempts(Request $request): JsonResponse
    {
        $query = LoginAttempt::with('user:id,name,email');

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        if ($request->filled('ip_address')) {
            $query->where('ip_address', 'like', "%{$request->ip_address}%");
        }

        if ($request->filled('email')) {
            $query->where('email', 'like', "%{$request->email}%");
        }

        if ($request->filled('from')) {
            $query->whereDate('created_at', '>=', $request->from);
        }

        if ($request->filled('to')) {
            $query->whereDate('created_at', '<=', $request->to);
        }

        $attempts = $query->orderByDesc('created_at')->paginate(min(100, max(5, $request->integer('per_page', 30))));

        return response()->json([
            'success' => true,
            'data'    => $attempts->items(),
            'meta'    => [
                'current_page' => $attempts->currentPage(),
                'last_page'    => $attempts->lastPage(),
                'per_page'     => $attempts->perPage(),
                'total'        => $attempts->total(),
            ],
        ]);
    }

    /**
     * List firewall & threat events with IP / severity / event type filtering.
     * GET /api/security/events
     */
    public function events(Request $request): JsonResponse
    {
        if (!Schema::hasTable('security_firewall_events')) {
            return response()->json(['success' => true, 'data' => [], 'meta' => ['current_page' => 1, 'last_page' => 1, 'per_page' => 25, 'total' => 0]]);
        }

        $query = SecurityFirewallEvent::with('user:id,name,email');

        if ($request->filled('ip_address')) {
            $query->where('ip_address', 'like', '%' . trim((string) $request->ip_address) . '%');
        }
        if ($request->filled('event_type') && $request->event_type !== 'all') {
            $query->where('event_type', $request->event_type);
        }
        if ($request->filled('severity') && $request->severity !== 'all') {
            $query->where('severity', $request->severity);
        }

        $events = $query->orderByDesc('created_at')->paginate(min(100, max(5, $request->integer('per_page', 30))));

        return response()->json([
            'success' => true,
            'data'    => $events->items(),
            'meta'    => [
                'current_page' => $events->currentPage(),
                'last_page'    => $events->lastPage(),
                'per_page'     => $events->perPage(),
                'total'        => $events->total(),
            ],
        ]);
    }

    /**
     * Get global firewall & rate-limiting settings.
     * GET /api/security/settings
     */
    public function getSettings(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data'    => $this->ipSecurity->getSettings(),
        ]);
    }

    /**
     * Update global firewall, auto-blocking, rate-limiting, and trusted proxy settings.
     * PUT /api/security/settings
     */
    public function updateSettings(Request $request): JsonResponse
    {
        $user = $request->user();
        $isSuperAdmin = $user && $user->roles()->whereIn('name', ['Admin', 'Super Admin'])->exists();
        if (!$isSuperAdmin) {
            return response()->json([
                'success' => false,
                'message' => 'Only authorized Super Administrators can modify global security firewall controls.',
            ], Response::HTTP_FORBIDDEN);
        }

        $validated = $request->validate([
            'firewall_enabled'               => 'nullable|boolean',
            'auto_block_enabled'             => 'nullable|boolean',
            'rate_limiting_enabled'          => 'nullable|boolean',
            'auto_block_duration_minutes'    => 'nullable|integer|min:5|max:43200',
            'failed_login_threshold'         => 'nullable|integer|min:3|max:100',
            'failed_login_window_minutes'    => 'nullable|integer|min:1|max:1440',
            'invalid_token_threshold'        => 'nullable|integer|min:3|max:200',
            'rate_limit_violation_threshold' => 'nullable|integer|min:3|max:200',
            'suspicious_403_threshold'       => 'nullable|integer|min:3|max:200',
            'risk_score_block_threshold'     => 'nullable|integer|min:30|max:1000',
            'rate_limits'                    => 'nullable|array',
            'trusted_proxies'                => 'nullable|string|max:2000',
            'notify_admins_on_auto_block'    => 'nullable|boolean',
            'log_retention_days'             => 'nullable|integer|min:7|max:3650',
        ]);

        $updated = $this->ipSecurity->updateSettings($validated, $user, $request);

        AuditLogger::log(
            'Security',
            'Firewall Settings Updated',
            'warning',
            "Global firewall settings updated by {$user->email}",
            'FirewallSetting',
            $updated['id'] ?? 'global',
            null,
            $updated,
            null,
            $user,
            $request
        );

        return response()->json([
            'success' => true,
            'message' => 'Security firewall settings updated.',
            'data'    => $updated,
        ]);
    }

    /**
     * Export security firewall rules & events CSV (formula-injection safe).
     * GET /api/security/export
     */
    public function exportReport(Request $request): StreamedResponse
    {
        $type = $request->input('report', 'events');
        $filename = "nixaerp_security_{$type}_" . now()->format('Ymd_His') . '.csv';

        $sanitizeCsv = static function (mixed $v): string {
            $str = (string) ($v ?? '');
            if ($str !== '' && in_array($str[0], ['=', '+', '-', '@', "\t", "\r"], true)) {
                return "'" . $str;
            }
            return $str;
        };

        return response()->streamDownload(function () use ($type, $sanitizeCsv) {
            $out = fopen('php://output', 'w');
            if ($type === 'rules') {
                fputcsv($out, ['ID', 'IP / CIDR', 'Type', 'Scope', 'Active', 'Expires At', 'Hit Count', 'Reason', 'Created At']);
                IpAccessRule::orderByDesc('created_at')->chunk(200, function ($rows) use ($out, $sanitizeCsv) {
                    foreach ($rows as $r) {
                        fputcsv($out, [
                            $r->id,
                            $sanitizeCsv($r->ip_address),
                            $r->type,
                            $r->block_scope ?? 'manual',
                            $r->is_active ? 'Yes' : 'No',
                            $r->expires_at?->toIso8601String() ?? 'Permanent',
                            $r->hit_count ?? 0,
                            $sanitizeCsv($r->reason),
                            $r->created_at?->toIso8601String(),
                        ]);
                    }
                });
            } else {
                fputcsv($out, ['ID', 'Timestamp', 'IP Address', 'Event Type', 'Severity', 'Method', 'Endpoint', 'Reason']);
                if (Schema::hasTable('security_firewall_events')) {
                    SecurityFirewallEvent::orderByDesc('created_at')->chunk(200, function ($rows) use ($out, $sanitizeCsv) {
                        foreach ($rows as $e) {
                            fputcsv($out, [
                                $e->id,
                                $e->created_at?->toIso8601String(),
                                $sanitizeCsv($e->ip_address),
                                $e->event_type,
                                $e->severity,
                                $e->request_method,
                                $sanitizeCsv($e->endpoint),
                                $sanitizeCsv($e->reason),
                            ]);
                        }
                    });
                }
            }
            fclose($out);
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /**
     * List all active sessions across users (Admin).
     * GET /api/security/active-sessions
     */
    public function activeSessions(Request $request): JsonResponse
    {
        $query = UserSession::with('user:id,name,email')
            ->where('is_active', true);

        if ($request->filled('user_id')) {
            $query->where('user_id', $request->integer('user_id'));
        }

        if ($request->filled('ip_address')) {
            $query->where('ip_address', 'like', "%{$request->ip_address}%");
        }

        $sessions = $query->orderByDesc('last_activity_at')->paginate($request->integer('per_page', 30));

        return response()->json([
            'success' => true,
            'data'    => $sessions->items(),
            'meta'    => [
                'current_page' => $sessions->currentPage(),
                'last_page'    => $sessions->lastPage(),
                'per_page'     => $sessions->perPage(),
                'total'        => $sessions->total(),
            ],
        ]);
    }

    /**
     * Force terminate a specific user session (Admin).
     * DELETE /api/security/sessions/{id}
     */
    public function terminateAdminSession(Request $request, int $id): JsonResponse
    {
        $session = UserSession::with('user')->findOrFail($id);
        $user = $session->user;

        $session->revoke("Force terminated by administrator {$request->user()->name}");

        AuditLogger::log(
            'Security',
            'Administrative Session Termination',
            'warning',
            "Administrator {$request->user()->email} terminated session #{$id} for user {$user?->email}",
            'UserSession',
            $id,
            null,
            null,
            'Administrator force logout',
            $request->user(),
            $request
        );

        return response()->json([
            'success' => true,
            'message' => 'Session terminated successfully.',
        ]);
    }

    /**
     * Overview metrics for Security & Firewall Dashboard.
     * GET /api/security/dashboard
     */
    public function dashboard(Request $request): JsonResponse
    {
        $today = now()->startOfDay();

        $activeBlockQuery = IpAccessRule::where('type', 'block')
            ->where('is_active', true)
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()));

        $activeBlockedCount = (clone $activeBlockQuery)->count();
        $temporaryBlocksCount = (clone $activeBlockQuery)->whereNotNull('expires_at')->count();
        $permanentBlocksCount = (clone $activeBlockQuery)->whereNull('expires_at')->count();

        $activeAllowCount = IpAccessRule::where('type', 'allow')
            ->where('is_active', true)
            ->count();

        $activeRules = IpAccessRule::where('is_active', true)
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->orderByDesc('created_at')
            ->limit(8)
            ->get();

        $activeSessionsCount = UserSession::where('is_active', true)->count();

        $failedLoginsToday = LoginAttempt::where('status', 'failed')
            ->where('created_at', '>=', $today)
            ->count();

        $blockedLoginsToday = LoginAttempt::where('status', 'blocked')
            ->where('created_at', '>=', $today)
            ->count();

        $requestsBlockedToday = Schema::hasTable('security_firewall_events')
            ? SecurityFirewallEvent::where('event_type', 'request_blocked')->where('created_at', '>=', $today)->count()
            : 0;

        $rateLimitViolationsToday = Schema::hasTable('security_firewall_events')
            ? SecurityFirewallEvent::where('event_type', 'rate_limit_exceeded')->where('created_at', '>=', $today)->count()
            : 0;

        $suspiciousEventsToday = Schema::hasTable('security_firewall_events')
            ? SecurityFirewallEvent::whereIn('severity', ['high', 'critical'])->where('created_at', '>=', $today)->count()
            : 0;

        $recentEvents = Schema::hasTable('security_firewall_events')
            ? SecurityFirewallEvent::orderByDesc('created_at')->limit(12)->get()
            : collect();

        $bannedUsersCount = User::whereIn('status', ['banned', 'suspended'])->count();

        $recentSuspicious = LoginAttempt::whereIn('status', ['blocked', 'locked_out', 'failed'])
            ->orderByDesc('created_at')
            ->limit(10)
            ->get();

        $settings = $this->ipSecurity->getSettings();

        $cacheHealthy = true;
        try {
            Cache::put('nixaerp:fw_health', 1, now()->addSeconds(10));
        } catch (\Throwable) {
            $cacheHealthy = false;
        }

        return response()->json([
            'success' => true,
            'data'    => [
                'blocked_ips_count'          => $activeBlockedCount,
                'temporary_blocks_count'     => $temporaryBlocksCount,
                'permanent_blocks_count'     => $permanentBlocksCount,
                'allowlisted_ips_count'      => $activeAllowCount,
                'requests_blocked_today'     => $requestsBlockedToday + $blockedLoginsToday,
                'rate_limit_violations_today'=> $rateLimitViolationsToday,
                'suspicious_events_today'    => $suspiciousEventsToday,
                'active_sessions_count'      => $activeSessionsCount,
                'failed_logins_today'        => $failedLoginsToday,
                'blocked_logins_today'       => $blockedLoginsToday,
                'banned_users_count'         => $bannedUsersCount,
                'recent_suspicious'          => $recentSuspicious,
                'recent_events'              => $recentEvents,
                'active_rules'               => $activeRules,
                'settings'                   => $settings,
                'current_client_ip'          => $this->ipSecurity->getClientIp($request),
                'firewall_health'            => [
                    'status'        => ($settings['firewall_enabled'] && $cacheHealthy) ? 'operational' : 'degraded',
                    'cache_driver'  => config('cache.default'),
                    'cache_healthy' => $cacheHealthy,
                    'db_healthy'    => DB::connection()->getPdo() !== null,
                ],
            ],
        ]);
    }
}
