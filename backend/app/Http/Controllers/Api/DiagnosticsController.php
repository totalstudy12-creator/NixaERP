<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\DiagnosticsEvent;
use App\Services\DiagnosticsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpFoundation\StreamedResponse;

class DiagnosticsController extends Controller
{
    public function __construct(
        private readonly DiagnosticsService $diagnostics
    ) {}

    public function status(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data'    => $this->diagnostics->getAdminOverview(),
        ]);
    }

    public function enable(Request $request): JsonResponse
    {
        if (!$this->isSuperAdmin($request)) {
            return $this->superAdminForbidden();
        }

        $validated = $request->validate([
            'duration_minutes' => 'nullable|integer|min:1|max:1440',
            'reason'           => 'nullable|string|max:500',
        ]);

        $data = $this->diagnostics->enable(
            actor: $request->user(),
            durationMinutes: $validated['duration_minutes'] ?? null,
            reason: $validated['reason'] ?? 'Enabled Production Diagnostics Mode',
            request: $request
        );

        return response()->json([
            'success' => true,
            'message' => 'Production Diagnostics Mode enabled.',
            'data'    => $data,
        ]);
    }

    public function temporaryEnable(Request $request): JsonResponse
    {
        if (!$this->isSuperAdmin($request)) {
            return $this->superAdminForbidden();
        }

        $validated = $request->validate([
            'duration_minutes' => 'required|integer|min:1|max:1440',
            'reason'           => 'nullable|string|max:500',
        ]);

        $data = $this->diagnostics->enable(
            actor: $request->user(),
            durationMinutes: (int) $validated['duration_minutes'],
            reason: $validated['reason'] ?? "Temporary diagnostics ({$validated['duration_minutes']} min)",
            request: $request
        );

        return response()->json([
            'success' => true,
            'message' => "Production Diagnostics Mode enabled for {$validated['duration_minutes']} minutes.",
            'data'    => $data,
        ]);
    }

    public function disable(Request $request): JsonResponse
    {
        if (!$this->isSuperAdmin($request)) {
            return $this->superAdminForbidden();
        }

        $validated = $request->validate([
            'reason' => 'nullable|string|max:500',
        ]);

        $data = $this->diagnostics->disable(
            actor: $request->user(),
            reason: $validated['reason'] ?? 'Disabled Production Diagnostics Mode',
            request: $request,
            endReason: 'manual'
        );

        return response()->json([
            'success' => true,
            'message' => 'Production Diagnostics Mode disabled.',
            'data'    => $data,
        ]);
    }

    public function updateSettings(Request $request): JsonResponse
    {
        if (!$this->isSuperAdmin($request)) {
            return $this->superAdminForbidden();
        }

        $validated = $request->validate([
            'slow_request_threshold_ms'   => 'nullable|integer|min:100|max:60000',
            'slow_query_threshold_ms'     => 'nullable|integer|min:50|max:30000',
            'capture_slow_queries'        => 'nullable|boolean',
            'capture_frontend_errors'     => 'nullable|boolean',
            'capture_validation_failures' => 'nullable|boolean',
            'log_retention_days'          => 'nullable|integer|min:7|max:365',
        ]);

        $data = $this->diagnostics->updateSettings($validated, $request->user(), $request);

        return response()->json([
            'success' => true,
            'message' => 'Diagnostics settings updated.',
            'data'    => $data,
        ]);
    }

    public function events(Request $request): JsonResponse
    {
        if (!Schema::hasTable('diagnostics_events')) {
            return response()->json(['success' => true, 'data' => [], 'meta' => ['current_page' => 1, 'last_page' => 1, 'per_page' => 25, 'total' => 0]]);
        }

        $actor = $request->user();
        $isSuper = $this->isSuperAdmin($request);

        $query = DiagnosticsEvent::with(['user:id,name,email', 'resolvedByUser:id,name,email']);

        if (!$isSuper && $actor?->company_id) {
            $query->where('company_id', $actor->company_id);
        }

        if ($request->filled('category') && $request->category !== 'all') {
            $query->where('category', $request->category);
        }
        if ($request->filled('severity') && $request->severity !== 'all') {
            $query->where('severity', $request->severity);
        }
        if ($request->filled('status') && $request->status !== 'all') {
            $query->where('status', $request->status);
        }
        if ($request->filled('module') && $request->module !== 'all') {
            $query->where('module', $request->module);
        }
        if ($request->filled('http_status')) {
            $query->where('http_status', $request->integer('http_status'));
        }
        if ($request->filled('user_id')) {
            $query->where('user_id', $request->integer('user_id'));
        }
        if ($request->filled('from')) {
            $query->whereDate('created_at', '>=', $request->from);
        }
        if ($request->filled('to')) {
            $query->whereDate('created_at', '<=', $request->to);
        }
        if ($request->filled('search')) {
            $s = '%' . trim((string) $request->search) . '%';
            $query->where(fn ($q) => $q->where('incident_id', 'like', $s)
                ->orWhere('message', 'like', $s)
                ->orWhere('exception_class', 'like', $s)
                ->orWhere('endpoint', 'like', $s)
                ->orWhere('request_id', 'like', $s));
        }

        $events = $query->orderByDesc('created_at')->paginate(min(100, max(5, $request->integer('per_page', 25))));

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

    public function showEvent(Request $request, int $id): JsonResponse
    {
        $event = DiagnosticsEvent::with(['user:id,name,email', 'resolvedByUser:id,name,email'])->findOrFail($id);
        $actor = $request->user();

        if (!$this->isSuperAdmin($request) && $actor?->company_id && $event->company_id && (int) $event->company_id !== (int) $actor->company_id) {
            return response()->json([
                'success' => false,
                'message' => 'Cross-company diagnostic incident access is forbidden.',
            ], Response::HTTP_FORBIDDEN);
        }

        $related = DiagnosticsEvent::where('id', '!=', $event->id)
            ->when($event->request_id, fn ($q) => $q->where('request_id', $event->request_id), fn ($q) => $q->where('endpoint', $event->endpoint))
            ->orderByDesc('created_at')
            ->limit(10)
            ->get(['id', 'incident_id', 'category', 'severity', 'message', 'created_at']);

        return response()->json([
            'success' => true,
            'data'    => $event,
            'related' => $related,
        ]);
    }

    public function resolveEvent(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'status'           => 'nullable|string|in:reviewed,resolved',
            'resolution_notes' => 'nullable|string|max:2000',
        ]);

        $event = DiagnosticsEvent::findOrFail($id);
        $actor = $request->user();

        if (!$this->isSuperAdmin($request) && $actor?->company_id && $event->company_id && (int) $event->company_id !== (int) $actor->company_id) {
            return response()->json(['success' => false, 'message' => 'Cross-company access denied.'], Response::HTTP_FORBIDDEN);
        }

        $status = $validated['status'] ?? 'resolved';
        $event->update([
            'status'           => $status,
            'resolution_notes' => $validated['resolution_notes'] ?? $event->resolution_notes,
            'resolved_by'      => $actor?->id,
            'resolved_at'      => $status === 'resolved' ? now() : $event->resolved_at,
        ]);

        return response()->json([
            'success' => true,
            'message' => "Incident {$event->incident_id} marked as {$status}.",
            'data'    => $event->fresh(['user:id,name,email', 'resolvedByUser:id,name,email']),
        ]);
    }

    public function reopenEvent(Request $request, int $id): JsonResponse
    {
        $event = DiagnosticsEvent::findOrFail($id);
        $actor = $request->user();

        if (!$this->isSuperAdmin($request) && $actor?->company_id && $event->company_id && (int) $event->company_id !== (int) $actor->company_id) {
            return response()->json(['success' => false, 'message' => 'Cross-company access denied.'], Response::HTTP_FORBIDDEN);
        }

        $event->update([
            'status'      => 'open',
            'resolved_by' => null,
            'resolved_at' => null,
        ]);

        return response()->json([
            'success' => true,
            'message' => "Incident {$event->incident_id} reopened.",
            'data'    => $event->fresh(['user:id,name,email']),
        ]);
    }

    public function exportEvents(Request $request): StreamedResponse
    {
        $actor = $request->user();
        $isSuper = $this->isSuperAdmin($request);
        $filename = 'nixaerp_diagnostics_' . now()->format('Ymd_His') . '.csv';

        $sanitizeCsv = static function (mixed $v): string {
            $str = (string) ($v ?? '');
            if ($str !== '' && in_array($str[0], ['=', '+', '-', '@', "\t", "\r"], true)) {
                return "'" . $str;
            }
            return $str;
        };

        return response()->streamDownload(function () use ($actor, $isSuper, $sanitizeCsv) {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['Incident ID', 'Timestamp', 'Category', 'Severity', 'Module', 'Status', 'HTTP Status', 'Method', 'Endpoint', 'Duration (ms)', 'Message']);
            if (Schema::hasTable('diagnostics_events')) {
                DiagnosticsEvent::query()
                    ->when(!$isSuper && $actor?->company_id, fn ($q) => $q->where('company_id', $actor->company_id))
                    ->orderByDesc('created_at')
                    ->chunk(200, function ($rows) use ($out, $sanitizeCsv) {
                        foreach ($rows as $e) {
                            fputcsv($out, [
                                $e->incident_id,
                                $e->created_at?->toIso8601String(),
                                $e->category,
                                $e->severity,
                                $e->module,
                                $e->status,
                                $e->http_status,
                                $e->http_method,
                                $sanitizeCsv($e->endpoint),
                                $e->duration_ms,
                                $sanitizeCsv(DiagnosticsService::redactText($e->message)),
                            ]);
                        }
                    });
            }
            fclose($out);
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function health(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data'    => $this->diagnostics->getProductionHealth(),
        ]);
    }

    /**
     * Authenticated frontend error intake endpoint (with deduplication & sanitization).
     */
    public function reportFrontendError(Request $request): JsonResponse
    {
        $state = $this->diagnostics->getState();
        if (empty($state['is_enabled']) || empty($state['capture_frontend_errors'])) {
            return response()->json([
                'success'  => true,
                'recorded' => false,
                'message'  => 'Frontend diagnostics capture is currently disabled.',
            ]);
        }

        $validated = $request->validate([
            'message'    => 'required|string|max:1000',
            'error_type' => 'nullable|string|max:100',
            'component'  => 'nullable|string|max:200',
            'route'      => 'nullable|string|max:255',
            'stack'      => 'nullable|string|max:4000',
        ]);

        $event = $this->diagnostics->recordEvent([
            'category'        => 'frontend_error',
            'severity'        => 'error',
            'exception_class' => $validated['error_type'] ?? 'FrontendRuntimeError',
            'message'         => $validated['message'],
            'trace'           => $validated['stack'] ?? null,
            'endpoint'        => $validated['route'] ?? 'frontend',
            'module'          => 'Frontend UI',
            'context'         => [
                'component' => $validated['component'] ?? null,
            ],
            'request'         => $request,
        ]);

        return response()->json([
            'success'     => true,
            'recorded'    => $event !== null,
            'incident_id' => $event?->incident_id,
        ], 201);
    }

    private function isSuperAdmin(Request $request): bool
    {
        $user = $request->user();
        return $user !== null && $user->roles()->whereIn('name', ['Admin', 'Super Admin'])->exists();
    }

    private function superAdminForbidden(): JsonResponse
    {
        return response()->json([
            'success' => false,
            'message' => 'Only authorized Super Administrators can enable, disable, or configure Production Diagnostics Mode.',
        ], Response::HTTP_FORBIDDEN);
    }
}
