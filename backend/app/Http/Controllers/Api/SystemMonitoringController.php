<?php

namespace App\Services;

// Place controller in App\Http\Controllers\Api
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ApiRequestLog;
use App\Models\AuditLog;
use App\Models\SystemErrorLog;
use App\Services\AuditLogger;
use App\Services\SystemHealthService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

class SystemMonitoringController extends Controller
{
    /**
     * Overview Dashboard: Real-time and 24-hour aggregated system KPIs & trends.
     */
    public function overview(Request $request): JsonResponse
    {
        $actor = $request->user();
        $companyId = $actor->company_id;
        $isSuperAdmin = $actor->roles()->whereIn('name', ['Super Admin'])->exists();

        $now = Carbon::now();
        $twentyFourHoursAgo = $now->copy()->subHours(24);

        if ($request->filled('from') || $request->filled('to')) {
            $from = $request->filled('from') ? Carbon::parse($request->input('from'))->startOfDay() : $twentyFourHoursAgo;
            $to = $request->filled('to') ? Carbon::parse($request->input('to'))->endOfDay() : $now;
        } else {
            $from = $twentyFourHoursAgo;
            $to = $now;
        }

        // 1. API Telemetry KPIs
        $apiQuery = ApiRequestLog::query()
            ->when(!$isSuperAdmin && $companyId, fn ($q) => $q->where('company_id', $companyId))
            ->where('created_at', '>=', $from)
            ->where('created_at', '<=', $to);

        $totalRequests = (clone $apiQuery)->count();
        $successfulRequests = (clone $apiQuery)->where('status_code', '>=', 200)->where('status_code', '<', 400)->count();
        $failedRequests = (clone $apiQuery)->where('status_code', '>=', 400)->count();
        $slowRequests = (clone $apiQuery)->where('is_slow', true)->count();
        $avgDuration = round((float) ((clone $apiQuery)->avg('duration_ms') ?? 0.0), 2);

        $errorRate = $totalRequests > 0 ? round(($failedRequests / $totalRequests) * 100, 2) : 0.0;

        // 2. Security Events KPIs
        $secQuery = AuditLog::query()
            ->when(!$isSuperAdmin && $companyId, fn ($q) => $q->where('company_id', $companyId))
            ->where('created_at', '>=', $from)
            ->where('created_at', '<=', $to)
            ->where(function ($q) {
                $q->where('module', 'security')
                  ->orWhere('status', 'denied')
                  ->orWhere('action', 'like', 'auth.%');
            });

        $securityEventsCount = (clone $secQuery)->count();
        $failedLoginsCount = (clone $secQuery)->where('action', 'auth.login_failed')->count();

        // 3. Active Error Groups
        $activeErrorsCount = SystemErrorLog::query()
            ->when(!$isSuperAdmin && $companyId, fn ($q) => $q->where('company_id', $companyId))
            ->where('status', 'unresolved')
            ->count();

        // 4. Background Queue Health
        $failedJobsCount = 0;
        try {
            if (DB::getSchemaBuilder()->hasTable('failed_jobs')) {
                $failedJobsCount = DB::table('failed_jobs')->count();
            }
        } catch (\Throwable) {}

        // 5. System Health Snapshot
        $health = SystemHealthService::checkHealth();

        // 6. Trend Data (Hourly intervals for <= 48h, daily intervals for > 48h)
        $hourlyTrend = [];
        $diffHours = (int) $from->diffInHours($to);
        $isSqlite = DB::connection()->getDriverName() === 'sqlite';

        if ($diffHours <= 48) {
            $expr = $isSqlite ? "strftime('%Y-%m-%d %H:00', created_at)" : 'DATE_FORMAT(created_at, "%Y-%m-%d %H:00")';
            $aggregated = (clone $apiQuery)
                ->selectRaw("{$expr} as bucket, count(*) as req_count, sum(case when status_code >= 400 then 1 else 0 end) as err_count")
                ->groupBy('bucket')
                ->get()
                ->keyBy('bucket');

            $steps = max(1, min(48, $diffHours));
            for ($i = $steps; $i >= 0; $i--) {
                $hourStart = $to->copy()->subHours($i)->startOfHour();
                $bucketKey = $hourStart->format('Y-m-d H:00');
                $label = $diffHours > 24 ? $hourStart->format('M d H:00') : $hourStart->format('H:00');
                $item = $aggregated->get($bucketKey);

                $hourlyTrend[] = [
                    'hour'      => $label,
                    'requests'  => (int) ($item->req_count ?? 0),
                    'errors'    => (int) ($item->err_count ?? 0),
                ];
            }
        } else {
            $expr = $isSqlite ? "strftime('%Y-%m-%d', created_at)" : 'DATE_FORMAT(created_at, "%Y-%m-%d")';
            $aggregated = (clone $apiQuery)
                ->selectRaw("{$expr} as bucket, count(*) as req_count, sum(case when status_code >= 400 then 1 else 0 end) as err_count")
                ->groupBy('bucket')
                ->get()
                ->keyBy('bucket');

            $days = min(31, max(1, (int) $from->diffInDays($to)));
            for ($i = $days; $i >= 0; $i--) {
                $dayStart = $to->copy()->subDays($i)->startOfDay();
                $bucketKey = $dayStart->format('Y-m-d');
                $label = $dayStart->format('M d');
                $item = $aggregated->get($bucketKey);

                $hourlyTrend[] = [
                    'hour'      => $label,
                    'requests'  => (int) ($item->req_count ?? 0),
                    'errors'    => (int) ($item->err_count ?? 0),
                ];
            }
        }

        // 7. Status Code Distribution
        $statusDist = (clone $apiQuery)
            ->selectRaw('
                CASE
                    WHEN status_code >= 200 AND status_code < 300 THEN "2xx Success"
                    WHEN status_code >= 300 AND status_code < 400 THEN "3xx Redirect"
                    WHEN status_code >= 400 AND status_code < 500 THEN "4xx Client Error"
                    WHEN status_code >= 500 THEN "5xx Server Error"
                    ELSE "Other"
                END as category,
                count(*) as count
            ')
            ->groupBy('category')
            ->pluck('count', 'category')
            ->all();

        // 8. Module-wise Audit Activity Breakdown
        $moduleActivity = AuditLog::query()
            ->when(!$isSuperAdmin && $companyId, fn ($q) => $q->where('company_id', $companyId))
            ->where('created_at', '>=', $from)
            ->where('created_at', '<=', $to)
            ->select('module', DB::raw('count(*) as count'))
            ->groupBy('module')
            ->orderByDesc('count')
            ->limit(8)
            ->pluck('count', 'module')
            ->all();

        return response()->json([
            'success' => true,
            'data'    => [
                'range' => [
                    'from' => $from->toIso8601String(),
                    'to'   => $to->toIso8601String(),
                ],
                'kpis' => [
                    'total_requests'       => $totalRequests,
                    'successful_requests'  => $successfulRequests,
                    'failed_requests'      => $failedRequests,
                    'slow_requests'        => $slowRequests,
                    'avg_duration_ms'      => $avgDuration,
                    'error_rate_percent'   => $errorRate,
                    'security_events'      => $securityEventsCount,
                    'failed_logins'        => $failedLoginsCount,
                    'active_errors'        => $activeErrorsCount,
                    'failed_jobs'          => $failedJobsCount,
                    'database_status'      => $health['database']['status'] ?? 'healthy',
                    'backend_status'       => $health['status'] ?? 'healthy',
                ],
                'charts' => [
                    'hourly_trend'         => $hourlyTrend,
                    'status_distribution'  => $statusDist,
                    'module_activity'      => $moduleActivity,
                ],
                'system_health' => $health,
            ],
        ]);
    }

    /**
     * API Telemetry Explorer: Paginated requests and endpoint performance rankings.
     */
    public function apiRequests(Request $request): JsonResponse
    {
        $actor = $request->user();
        $companyId = $actor->company_id;
        $isSuperAdmin = $actor->roles()->whereIn('name', ['Super Admin'])->exists();

        $query = ApiRequestLog::query()
            ->with('user:id,name,email')
            ->when(!$isSuperAdmin && $companyId, fn ($q) => $q->where('company_id', $companyId));

        if ($request->filled('endpoint')) {
            $query->where('endpoint', 'like', "%{$request->input('endpoint')}%");
        }
        if ($request->filled('method')) {
            $query->where('method', strtoupper($request->input('method')));
        }
        if ($request->filled('status_code')) {
            $query->where('status_code', (int) $request->input('status_code'));
        }
        if ($request->boolean('is_slow')) {
            $query->where('is_slow', true);
        }

        $topQuery = ApiRequestLog::query()
            ->when(!$isSuperAdmin && $companyId, fn ($q) => $q->where('company_id', $companyId));
        $slowQuery = ApiRequestLog::query()
            ->when(!$isSuperAdmin && $companyId, fn ($q) => $q->where('company_id', $companyId));

        if ($request->filled('from')) {
            $from = Carbon::parse($request->input('from'))->startOfDay();
            $query->where('created_at', '>=', $from);
            $topQuery->where('created_at', '>=', $from);
            $slowQuery->where('created_at', '>=', $from);
        }
        if ($request->filled('to')) {
            $to = Carbon::parse($request->input('to'))->endOfDay();
            $query->where('created_at', '<=', $to);
            $topQuery->where('created_at', '<=', $to);
            $slowQuery->where('created_at', '<=', $to);
        }
        if ($request->filled('search')) {
            $s = $request->input('search');
            $query->where(function ($q) use ($s) {
                $q->where('endpoint', 'like', "%{$s}%")
                  ->orWhere('request_id', 'like', "%{$s}%")
                  ->orWhere('ip_address', 'like', "%{$s}%");
            });
        }

        $perPage = min((int) ($request->input('per_page', 25)), 100);
        $logs = $query->orderByDesc('created_at')->orderByDesc('id')->paginate($perPage);

        // Top 5 frequently visited & slowest endpoints (cached for 15s to keep pagination fast)
        $analyticsCacheKey = "api_analytics_" . ($companyId ?? 'all') . "_" . ($request->input('from', 'all')) . "_" . ($request->input('to', 'all'));
        $analytics = Cache::remember($analyticsCacheKey, 15, function () use ($topQuery, $slowQuery) {
            $topEndpoints = $topQuery
                ->select('endpoint', 'method', DB::raw('count(*) as count'), DB::raw('round(avg(duration_ms), 1) as avg_duration'))
                ->groupBy('endpoint', 'method')
                ->orderByDesc('count')
                ->limit(5)
                ->get();

            $slowestEndpoints = $slowQuery
                ->select('endpoint', 'method', DB::raw('round(avg(duration_ms), 1) as avg_duration'), DB::raw('max(duration_ms) as max_duration'), DB::raw('count(*) as count'))
                ->groupBy('endpoint', 'method')
                ->having('count', '>=', 3)
                ->orderByDesc('avg_duration')
                ->limit(5)
                ->get();

            return [
                'top_endpoints'     => $topEndpoints,
                'slowest_endpoints' => $slowestEndpoints,
            ];
        });

        return response()->json([
            'success' => true,
            'data'    => $logs->items(),
            'meta'    => [
                'current_page' => $logs->currentPage(),
                'last_page'    => $logs->lastPage(),
                'per_page'     => $logs->perPage(),
                'total'        => $logs->total(),
            ],
            'analytics' => $analytics,
        ]);
    }

    /**
     * Grouped System Errors & Exceptions.
     */
    public function errors(Request $request): JsonResponse
    {
        $actor = $request->user();
        $companyId = $actor->company_id;
        $isSuperAdmin = $actor->roles()->whereIn('name', ['Super Admin'])->exists();

        $query = SystemErrorLog::query()
            ->with(['user:id,name,email', 'resolver:id,name,email'])
            ->when(!$isSuperAdmin && $companyId, fn ($q) => $q->where('company_id', $companyId));

        if ($request->filled('status')) {
            $query->where('status', $request->input('status'));
        }
        if ($request->filled('module')) {
            $query->where('module', $request->input('module'));
        }
        if ($request->filled('from')) {
            $from = Carbon::parse($request->input('from'))->startOfDay();
            $query->where('last_seen_at', '>=', $from);
        }
        if ($request->filled('to')) {
            $to = Carbon::parse($request->input('to'))->endOfDay();
            $query->where('last_seen_at', '<=', $to);
        }
        if ($request->filled('search')) {
            $s = $request->input('search');
            $query->where(function ($q) use ($s) {
                $q->where('message', 'like', "%{$s}%")
                  ->orWhere('exception_class', 'like', "%{$s}%")
                  ->orWhere('file', 'like', "%{$s}%");
            });
        }

        $perPage = min((int) ($request->input('per_page', 20)), 100);
        $errors = $query->orderByDesc('last_seen_at')->paginate($perPage);

        return response()->json([
            'success' => true,
            'data'    => $errors->items(),
            'meta'    => [
                'current_page' => $errors->currentPage(),
                'last_page'    => $errors->lastPage(),
                'per_page'     => $errors->perPage(),
                'total'        => $errors->total(),
            ],
        ]);
    }

    /**
     * Single Error Detail with sanitized stack trace.
     */
    public function errorDetail(Request $request, int $id): JsonResponse
    {
        $actor = $request->user();
        $isSuperAdmin = $actor->roles()->whereIn('name', ['Super Admin'])->exists();

        $error = SystemErrorLog::with(['user:id,name,email', 'resolver:id,name,email'])->findOrFail($id);

        if (!$isSuperAdmin && $actor->company_id && $error->company_id && $error->company_id !== $actor->company_id) {
            return response()->json(['message' => 'Unauthorized error scope.'], 403);
        }

        return response()->json([
            'success' => true,
            'data'    => $error,
        ]);
    }

    /**
     * Update error status (acknowledge or resolve).
     */
    public function updateErrorStatus(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', 'in:unresolved,acknowledged,resolved'],
            'notes'  => ['nullable', 'string', 'max:2000'],
        ]);

        $actor = $request->user();
        $isSuperAdmin = $actor->roles()->whereIn('name', ['Super Admin'])->exists();

        $error = SystemErrorLog::findOrFail($id);

        if (!$isSuperAdmin && $actor->company_id && $error->company_id && $error->company_id !== $actor->company_id) {
            return response()->json(['message' => 'Unauthorized error scope.'], 403);
        }

        $error->update([
            'status'           => $validated['status'],
            'resolved_by'      => $actor->id,
            'resolved_at'      => $validated['status'] === 'resolved' ? now() : null,
            'resolution_notes' => $validated['notes'] ?? $error->resolution_notes,
        ]);

        AuditLogger::log(
            module: 'system',
            action: 'error.status_updated',
            status: 'success',
            message: "Error {$error->error_id} marked as {$validated['status']} by {$actor->email}",
            resourceType: 'SystemErrorLog',
            resourceId: $error->id,
            actor: $actor,
            request: $request
        );

        return response()->json([
            'success' => true,
            'message' => "Error status updated to {$validated['status']}.",
            'data'    => $error->fresh(['resolver:id,name,email']),
        ]);
    }

    /**
     * Dedicated Security Events View.
     */
    public function securityEvents(Request $request): JsonResponse
    {
        $actor = $request->user();
        $companyId = $actor->company_id;
        $isSuperAdmin = $actor->roles()->whereIn('name', ['Super Admin'])->exists();

        $query = AuditLog::query()
            ->when(!$isSuperAdmin && $companyId, fn ($q) => $q->where('company_id', $companyId))
            ->where(function ($q) {
                $q->where('module', 'security')
                  ->orWhere('status', 'denied')
                  ->orWhere('action', 'like', 'auth.%')
                  ->orWhere('action', 'like', '%.password%')
                  ->orWhere('action', 'like', 'role.%');
            });

        if ($request->filled('action')) {
            $query->where('action', 'like', "%{$request->input('action')}%");
        }
        if ($request->filled('status')) {
            $query->where('status', $request->input('status'));
        }
        if ($request->filled('from')) {
            $from = Carbon::parse($request->input('from'))->startOfDay();
            $query->where('created_at', '>=', $from);
        }
        if ($request->filled('to')) {
            $to = Carbon::parse($request->input('to'))->endOfDay();
            $query->where('created_at', '<=', $to);
        }
        if ($request->filled('search')) {
            $s = $request->input('search');
            $query->where(function ($q) use ($s) {
                $q->where('action', 'like', "%{$s}%")
                  ->orWhere('message', 'like', "%{$s}%")
                  ->orWhere('user_name', 'like', "%{$s}%")
                  ->orWhere('user_email', 'like', "%{$s}%")
                  ->orWhere('ip_address', 'like', "%{$s}%");
            });
        }

        $perPage = min((int) ($request->input('per_page', 25)), 100);
        $logs = $query->orderByDesc('created_at')->orderByDesc('id')->paginate($perPage);

        return response()->json([
            'success' => true,
            'data'    => $logs->items(),
            'meta'    => [
                'current_page' => $logs->currentPage(),
                'last_page'    => $logs->lastPage(),
                'per_page'     => $logs->perPage(),
                'total'        => $logs->total(),
            ],
        ]);
    }

    /**
     * Live System Health Status.
     */
    public function health(Request $request): JsonResponse
    {
        $health = SystemHealthService::checkHealth((bool) $request->boolean('fresh'));
        return response()->json([
            'success' => true,
            'data'    => $health,
        ]);
    }

    /**
     * Verify Audit Log Hash-Chain Integrity.
     */
    public function verifyAuditIntegrity(Request $request): JsonResponse
    {
        $result = AuditLogger::verifyIntegrity(500);

        AuditLogger::log(
            module: 'security',
            action: 'audit.integrity_verified',
            status: $result['status'] === 'verified' ? 'success' : 'warning',
            message: "Audit integrity check executed by {$request->user()->email}: {$result['status']} ({$result['total_checked']} records checked)",
            actor: $request->user(),
            request: $request
        );

        return response()->json([
            'success' => true,
            'data'    => $result,
        ]);
    }

    /**
     * Prune old telemetry data (API request logs and resolved errors).
     */
    public function pruneTelemetry(Request $request): JsonResponse
    {
        $days = (int) $request->input('days', 30);
        if ($days < 7) {
            $days = 7;
        }

        $cutoff = Carbon::now()->subDays($days);

        $prunedApi = ApiRequestLog::where('created_at', '<', $cutoff)->delete();
        $prunedErrors = SystemErrorLog::where('status', 'resolved')->where('last_seen_at', '<', $cutoff)->delete();

        AuditLogger::log(
            module: 'system',
            action: 'monitoring.telemetry_pruned',
            status: 'success',
            message: "Telemetry retention cleanup: pruned {$prunedApi} API logs and {$prunedErrors} resolved error logs older than {$days} days",
            actor: $request->user(),
            request: $request
        );

        return response()->json([
            'success' => true,
            'message' => "Pruned {$prunedApi} API request logs and {$prunedErrors} resolved error records.",
            'data'    => [
                'pruned_api_logs'    => $prunedApi,
                'pruned_error_logs'  => $prunedErrors,
                'retention_days'     => $days,
            ],
        ]);
    }

    /**
     * Administrative Reset: Clear API request telemetry and resolved errors.
     * Requires system.monitoring.manage permission or Super Admin.
     */
    public function resetTelemetry(Request $request): JsonResponse
    {
        $actor = $request->user();
        $isSuperAdmin = $actor->roles()->whereIn('name', ['Super Admin', 'Admin'])->exists();
        $companyId = $actor->company_id;

        $apiCount = ApiRequestLog::query()
            ->when(!$isSuperAdmin && $companyId, fn ($q) => $q->where('company_id', $companyId))
            ->delete();

        $errorsCount = SystemErrorLog::query()
            ->when(!$isSuperAdmin && $companyId, fn ($q) => $q->where('company_id', $companyId))
            ->where('status', 'resolved')
            ->delete();

        AuditLogger::log(
            module: 'system',
            action: 'monitoring.telemetry_reset',
            status: 'warning',
            message: "Telemetry full reset executed by {$actor->email}: wiped {$apiCount} API request logs and {$errorsCount} resolved error logs.",
            actor: $actor,
            request: $request
        );

        return response()->json([
            'success' => true,
            'message' => "Telemetry data reset successfully. Cleared {$apiCount} API request logs and {$errorsCount} resolved error records.",
            'data'    => [
                'deleted_api_logs'   => $apiCount,
                'deleted_error_logs' => $errorsCount,
            ],
        ]);
    }
}
