<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AuditLogger;
use App\Services\ScheduledJobService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class ScheduledJobController extends Controller
{
    public function __construct(
        protected ScheduledJobService $scheduledJobService,
        protected AuditLogger $auditLogger
    ) {}

    /**
     * Get scheduler overview KPIs, heartbeat, and queue metrics.
     */
    public function overview(): JsonResponse
    {
        try {
            $data = $this->scheduledJobService->getOverview();
            return response()->json([
                'success' => true,
                'data' => $data,
            ]);
        } catch (\Throwable $e) {
            Log::error('Failed to retrieve scheduled jobs overview: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Failed to load scheduler overview.',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Get all registered scheduled tasks with live execution metadata.
     */
    public function index(): JsonResponse
    {
        try {
            $jobs = $this->scheduledJobService->getRegisteredJobs();
            return response()->json([
                'success' => true,
                'data' => $jobs,
            ]);
        } catch (\Throwable $e) {
            Log::error('Failed to retrieve registered scheduled tasks: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Failed to load scheduled tasks.',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Get paginated execution history logs with filters.
     */
    public function history(Request $request): JsonResponse
    {
        try {
            $filters = $request->only(['job_key', 'status', 'run_type', 'date_from', 'date_to']);
            $perPage = min(max((int) $request->input('per_page', 15), 5), 100);

            $data = $this->scheduledJobService->getHistory($filters, $perPage);
            return response()->json([
                'success' => true,
                'data' => $data['data'],
                'pagination' => [
                    'current_page' => $data['current_page'],
                    'last_page' => $data['last_page'],
                    'total' => $data['total'],
                    'per_page' => $data['per_page'],
                ],
            ]);
        } catch (\Throwable $e) {
            Log::error('Failed to retrieve scheduled jobs history: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Failed to load execution history.',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Safely trigger a scheduled task manually (strict allowlist enforced).
     */
    public function execute(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'job_key' => 'required|string',
        ]);

        $jobKey = $validated['job_key'];
        $user = $request->user();

        try {
            $result = $this->scheduledJobService->executeJob($jobKey, $user?->id);

            // Audit log
            AuditLogger::log(
                module: 'scheduler',
                action: 'system.scheduled_jobs.manual_trigger',
                status: $result['status'],
                message: "Manually triggered scheduled job [{$jobKey}]",
                resourceType: 'scheduled_job',
                resourceId: $jobKey,
                changedValues: [
                    'job_key' => $jobKey,
                    'status' => $result['status'],
                    'duration_ms' => $result['duration_ms'],
                    'exit_code' => $result['exit_code'],
                ],
                actor: $user
            );

            return response()->json([
                'success' => $result['status'] === 'success',
                'message' => $result['status'] === 'success'
                    ? "Job [{$result['job_name']}] executed successfully in {$result['duration_ms']}ms."
                    : "Job [{$result['job_name']}] failed with error: " . ($result['error'] ?? 'Unknown error'),
                'data' => $result,
            ], $result['status'] === 'success' ? 200 : 422);
        } catch (\InvalidArgumentException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 403);
        } catch (\Throwable $e) {
            Log::error("Failed to execute scheduled job [{$jobKey}]: " . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Execution failed: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Toggle job enabled / disabled state.
     */
    public function toggle(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'job_key' => 'required|string',
            'is_enabled' => 'required|boolean',
        ]);

        try {
            $result = $this->scheduledJobService->toggleJob($validated['job_key'], (bool) $validated['is_enabled']);

            AuditLogger::log(
                module: 'scheduler',
                action: 'system.scheduled_jobs.toggle',
                status: 'success',
                message: "Toggled scheduled job [{$validated['job_key']}] to " . ($result['is_enabled'] ? 'enabled' : 'disabled'),
                resourceType: 'scheduled_job',
                resourceId: $validated['job_key'],
                changedValues: $result,
                actor: $request->user()
            );

            return response()->json([
                'success' => true,
                'message' => "Job [{$validated['job_key']}] " . ($result['is_enabled'] ? 'enabled' : 'disabled') . ' successfully.',
                'data' => $result,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to update job status: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Get queue metrics and breakdown.
     */
    public function queues(): JsonResponse
    {
        try {
            $data = $this->scheduledJobService->getQueueMetrics();
            return response()->json([
                'success' => true,
                'data' => $data,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to load queue metrics.',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Get paginated failed queue jobs.
     */
    public function failedQueueJobs(Request $request): JsonResponse
    {
        try {
            $perPage = min(max((int) $request->input('per_page', 15), 5), 100);
            $data = $this->scheduledJobService->getFailedQueueJobs($perPage);

            return response()->json([
                'success' => true,
                'data' => $data['data'],
                'pagination' => [
                    'current_page' => $data['current_page'],
                    'last_page' => $data['last_page'],
                    'total' => $data['total'],
                    'per_page' => $data['per_page'],
                ],
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to load failed queue jobs.',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Retry a failed queue job.
     */
    public function retryFailedJob(Request $request, string $id): JsonResponse
    {
        try {
            $result = $this->scheduledJobService->retryFailedQueueJob($id);

            AuditLogger::log(
                module: 'queue',
                action: 'system.queue.retry',
                status: 'success',
                message: "Retried failed queue job [{$id}]",
                resourceType: 'failed_job',
                resourceId: $id,
                changedValues: $result,
                actor: $request->user()
            );

            return response()->json([
                'success' => true,
                'message' => $result['message'],
                'data' => $result,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retry job: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Delete / forget a failed queue job.
     */
    public function forgetFailedJob(Request $request, string $id): JsonResponse
    {
        try {
            $result = $this->scheduledJobService->forgetFailedQueueJob($id);

            AuditLogger::log(
                module: 'queue',
                action: 'system.queue.forget',
                status: 'success',
                message: "Deleted failed queue job [{$id}]",
                resourceType: 'failed_job',
                resourceId: $id,
                changedValues: $result,
                actor: $request->user()
            );

            return response()->json([
                'success' => true,
                'message' => $result['message'],
                'data' => $result,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to delete failed job: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Flush all failed queue jobs.
     */
    public function flushFailedJobs(Request $request): JsonResponse
    {
        try {
            $result = $this->scheduledJobService->flushAllFailedQueueJobs();

            AuditLogger::log(
                module: 'queue',
                action: 'system.queue.flush',
                status: 'success',
                message: "Flushed all failed queue jobs",
                resourceType: 'failed_job',
                resourceId: 'all',
                changedValues: $result,
                actor: $request->user()
            );

            return response()->json([
                'success' => true,
                'message' => $result['message'],
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to flush failed queue jobs: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Get verified dynamic cPanel configuration guide.
     */
    public function cpanelGuide(): JsonResponse
    {
        try {
            $data = $this->scheduledJobService->getCpanelGuide();
            return response()->json([
                'success' => true,
                'data' => $data,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to generate cPanel guide.',
                'error' => $e->getMessage(),
            ], 500);
        }
    }
}
