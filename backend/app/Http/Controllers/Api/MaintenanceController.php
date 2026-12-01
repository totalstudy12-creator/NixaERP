<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\MaintenanceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MaintenanceController extends Controller
{
    public function __construct(
        private readonly MaintenanceService $maintenance
    ) {}

    /**
     * Public maintenance status endpoint (returns only safe, non-sensitive display metadata).
     */
    public function publicStatus(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data'    => $this->maintenance->getPublicStatus(),
        ]);
    }

    /**
     * Full admin overview for Settings -> System Settings -> Maintenance Mode.
     */
    public function overview(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data'    => $this->maintenance->getAdminOverview(),
        ]);
    }

    /**
     * Enable maintenance mode immediately (full or read_only).
     */
    public function enable(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'mode'                    => 'required|string|in:full,read_only',
            'title'                   => 'nullable|string|max:160',
            'message'                 => 'nullable|string|max:2000',
            'estimated_completion_at' => 'nullable|date',
            'timezone'                => 'nullable|string|max:64',
            'auto_restore'            => 'nullable|boolean',
            'reason'                  => 'nullable|string|max:500',
            'notify_users'            => 'nullable|boolean',
            'notify_channels'         => 'nullable|array',
            'notify_channels.*'       => 'string|in:in_app,email,whatsapp',
        ]);

        $result = $this->maintenance->enable($validated, $request->user(), $request);

        return response()->json([
            'success'       => true,
            'message'       => 'Maintenance mode enabled (' . $validated['mode'] . ').',
            'data'          => $result['overview'],
            'cache_warning' => $result['cache_warning'],
        ]);
    }

    /**
     * Disable maintenance mode and restore normal operation.
     */
    public function disable(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'reason' => 'nullable|string|max:500',
        ]);

        $result = $this->maintenance->disable(
            $validated['reason'] ?? 'Manual disable by administrator',
            $request->user(),
            $request
        );

        return response()->json([
            'success'       => true,
            'message'       => 'Maintenance mode disabled. System is back to normal mode.',
            'data'          => $result['overview'],
            'cache_warning' => $result['cache_warning'],
        ]);
    }

    /**
     * Update maintenance message, branding, and support contacts.
     */
    public function updateConfig(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'title'                   => 'nullable|string|max:160',
            'message'                 => 'nullable|string|max:2000',
            'support_email'           => 'nullable|email|max:160',
            'support_phone'           => 'nullable|string|max:40',
            'support_url'             => 'nullable|string|max:255',
            'logo_url'                => 'nullable|string|max:255',
            'primary_color'           => ['nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'timezone'                => 'nullable|string|max:64',
            'estimated_completion_at' => 'nullable|date',
            'auto_restore'            => 'nullable|boolean',
            'reason'                  => 'nullable|string|max:500',
        ]);

        $result = $this->maintenance->updateConfig($validated, $request->user(), $request);

        return response()->json([
            'success'       => true,
            'message'       => 'Maintenance configuration updated.',
            'data'          => $result['overview'],
            'cache_warning' => $result['cache_warning'],
        ]);
    }

    /**
     * Schedule a new planned maintenance window.
     */
    public function createSchedule(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'title'                  => 'required|string|max:160',
            'message'                => 'nullable|string|max:2000',
            'mode'                   => 'required|string|in:full,read_only',
            'start_at'               => 'required|date',
            'end_at'                 => 'nullable|date',
            'timezone'               => 'nullable|string|max:64',
            'auto_restore'           => 'nullable|boolean',
            'notify_advance_minutes' => 'nullable|integer|min:0|max:1440',
            'notify_channels'        => 'nullable|array',
            'notify_channels.*'      => 'string|in:in_app,email,whatsapp',
            'reason'                 => 'nullable|string|max:500',
        ]);

        $result = $this->maintenance->createOrUpdateSchedule($validated, $request->user(), $request);

        return response()->json([
            'success'       => true,
            'message'       => 'Maintenance schedule created.',
            'data'          => $result['overview'],
            'schedule'      => $result['schedule'],
            'cache_warning' => $result['cache_warning'],
        ], 201);
    }

    /**
     * Reschedule / update an existing maintenance window.
     */
    public function updateSchedule(Request $request, int $scheduleId): JsonResponse
    {
        $validated = $request->validate([
            'title'                  => 'required|string|max:160',
            'message'                => 'nullable|string|max:2000',
            'mode'                   => 'required|string|in:full,read_only',
            'start_at'               => 'required|date',
            'end_at'                 => 'nullable|date',
            'timezone'               => 'nullable|string|max:64',
            'auto_restore'           => 'nullable|boolean',
            'notify_advance_minutes' => 'nullable|integer|min:0|max:1440',
            'notify_channels'        => 'nullable|array',
            'notify_channels.*'      => 'string|in:in_app,email,whatsapp',
            'reason'                 => 'nullable|string|max:500',
        ]);

        $result = $this->maintenance->createOrUpdateSchedule($validated, $request->user(), $request, $scheduleId);

        return response()->json([
            'success'       => true,
            'message'       => 'Maintenance schedule updated.',
            'data'          => $result['overview'],
            'schedule'      => $result['schedule'],
            'cache_warning' => $result['cache_warning'],
        ]);
    }

    /**
     * Cancel a scheduled maintenance window.
     */
    public function cancelSchedule(Request $request, int $scheduleId): JsonResponse
    {
        $validated = $request->validate([
            'reason' => 'nullable|string|max:500',
        ]);

        $result = $this->maintenance->cancelSchedule(
            $scheduleId,
            $request->user(),
            $validated['reason'] ?? null,
            $request
        );

        return response()->json([
            'success'       => true,
            'message'       => 'Maintenance schedule cancelled.',
            'data'          => $result['overview'],
            'cache_warning' => $result['cache_warning'],
        ]);
    }

    /**
     * Maintenance audit history & access log.
     */
    public function history(Request $request): JsonResponse
    {
        $logs = $this->maintenance->getHistory($request->only(['event', 'search', 'per_page']));

        return response()->json([
            'success' => true,
            'data'    => $logs,
        ]);
    }
}
