<?php

namespace App\Services;

use App\Models\ScheduledJobExecution;
use App\Models\ScheduledJobHeartbeat;
use App\Models\ScheduledJobSetting;
use App\Models\User;
use Carbon\Carbon;
use Cron\CronExpression;
use Exception;
use Illuminate\Console\Scheduling\Event;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

class ScheduledJobService
{
    protected static array $activeExecutions = [];

    public function handleTaskStarting(\Illuminate\Console\Events\ScheduledTaskStarting $event): void
    {
        if (!Schema::hasTable('scheduled_job_executions')) {
            return;
        }

        try {
            $task = $event->task;
            $key = $this->resolveEventKey($task);
            $name = $this->resolveEventName($task, $key);
            $signature = $this->resolveEventSignature($task);

            if ($key === 'record-scheduler-heartbeat') {
                $this->recordHeartbeat('scheduler');
            }

            $execution = ScheduledJobExecution::create([
                'job_key' => $key,
                'job_name' => $name,
                'command_signature' => $signature,
                'run_type' => 'scheduled',
                'status' => 'running',
                'started_at' => now(),
            ]);

            self::$activeExecutions[spl_object_hash($task)] = $execution->id;
        } catch (\Throwable $e) {
            Log::warning("Failed to record scheduled task start: " . $e->getMessage());
        }
    }

    public function handleTaskFinished(\Illuminate\Console\Events\ScheduledTaskFinished $event): void
    {
        if (!Schema::hasTable('scheduled_job_executions')) {
            return;
        }

        try {
            $task = $event->task;
            $hash = spl_object_hash($task);
            $executionId = self::$activeExecutions[$hash] ?? null;
            unset(self::$activeExecutions[$hash]);

            $durationMs = (int) round(($event->runtime ?? 0) * 1000);
            $completedAt = now();

            if ($executionId) {
                ScheduledJobExecution::where('id', $executionId)->update([
                    'status' => 'success',
                    'exit_code' => 0,
                    'duration_ms' => $durationMs,
                    'completed_at' => $completedAt,
                ]);
            }

            $key = $this->resolveEventKey($task);
            if (Schema::hasTable('scheduled_job_settings')) {
                ScheduledJobSetting::updateOrCreate(['job_key' => $key], [
                    'last_run_at' => $completedAt,
                    'last_status' => 'success',
                    'last_duration_ms' => $durationMs,
                    'consecutive_failures' => 0,
                ]);
            }
        } catch (\Throwable $e) {
            Log::warning("Failed to record scheduled task finish: " . $e->getMessage());
        }
    }

    public function handleTaskFailed(\Illuminate\Console\Events\ScheduledTaskFailed $event): void
    {
        if (!Schema::hasTable('scheduled_job_executions')) {
            return;
        }

        try {
            $task = $event->task;
            $hash = spl_object_hash($task);
            $executionId = self::$activeExecutions[$hash] ?? null;
            unset(self::$activeExecutions[$hash]);

            $completedAt = now();
            $errorMessage = $event->exception?->getMessage();

            if ($executionId) {
                ScheduledJobExecution::where('id', $executionId)->update([
                    'status' => 'failed',
                    'exit_code' => 1,
                    'error_message' => $errorMessage ? mb_substr($errorMessage, 0, 5000) : null,
                    'completed_at' => $completedAt,
                ]);
            }

            $key = $this->resolveEventKey($task);
            if (Schema::hasTable('scheduled_job_settings')) {
                $setting = ScheduledJobSetting::firstOrNew(['job_key' => $key]);
                $setting->last_run_at = $completedAt;
                $setting->last_status = 'failed';
                $setting->consecutive_failures += 1;
                $setting->save();
            }
        } catch (\Throwable $e) {
            Log::warning("Failed to record scheduled task failure: " . $e->getMessage());
        }
    }

    /**
     * Strict allowlist of executable jobs and their Artisan commands / closures.
     */
    public const ALLOWED_JOBS = [
        'attendance:mark-absent' => [
            'type' => 'command',
            'command' => 'attendance:mark-absent',
            'name' => 'Mark Absent Attendance',
            'description' => 'Mark all employees absent who have no attendance record for yesterday',
        ],
        'devices:mark-offline' => [
            'type' => 'command',
            'command' => 'devices:mark-offline',
            'name' => 'Mark Offline Biometric Devices',
            'description' => 'Mark biometric devices as offline if heartbeat has timed out',
        ],
        'automated-daily-backup' => [
            'type' => 'command',
            'command' => 'backup:run --type=daily',
            'name' => 'Automated Daily Backup',
            'description' => 'Execute automated database and files backup to Google Drive',
        ],
        'automated-weekly-backup-verify' => [
            'type' => 'command',
            'command' => 'backup:verify',
            'name' => 'Verify Backups Cryptographic Integrity',
            'description' => 'Verify remote integrity and checksums of backup snapshots',
        ],
        'automated-daily-backup-prune' => [
            'type' => 'command',
            'command' => 'backup:prune',
            'name' => 'Prune Expired Cloud Backups',
            'description' => 'Apply retention policies and prune expired backups from Google Drive',
        ],
        'prune-expired-telemetry' => [
            'type' => 'command',
            'command' => 'telemetry:prune --days=30',
            'name' => 'Prune Expired Telemetry & Logs',
            'description' => 'Prune API request telemetry and expired monitoring logs older than 30 days',
        ],
        'cleanup-expired-2fa-challenges' => [
            'type' => 'closure',
            'closure' => 'cleanupExpired2FaChallenges',
            'name' => 'Cleanup Expired 2FA Challenges',
            'description' => 'Purge expired two-factor authentication challenges',
        ],
        'process-notification-schedules' => [
            'type' => 'service',
            'service' => 'runNotificationSchedules',
            'name' => 'Process Notification Schedules',
            'description' => 'Dispatch scheduled reminders, alerts, and system broadcasts',
        ],
        'dispatch-daily-admin-summary' => [
            'type' => 'service',
            'service' => 'runDailyAdminSummary',
            'name' => 'Dispatch Daily Enterprise Summary',
            'description' => 'Compile and dispatch end-of-day business metrics summary to leadership',
        ],
        'notify-overdue-invoices' => [
            'type' => 'service',
            'service' => 'runOverdueInvoicesNotification',
            'name' => 'Notify Overdue Invoices',
            'description' => 'Scan outstanding invoices past due date and trigger customer/team alerts',
        ],
        'emails:fetch' => [
            'type' => 'command',
            'command' => 'emails:fetch',
            'name' => 'Fetch Inbound Emails (IMAP)',
            'description' => 'Poll configured IMAP inbox and convert incoming emails into CRM messages',
        ],
        'schedule:run' => [
            'type' => 'command',
            'command' => 'schedule:run',
            'name' => 'Run Entire Laravel Scheduler',
            'description' => 'Execute due scheduled tasks through the master Laravel scheduler',
        ],
    ];

    /**
     * Get list of all registered scheduled tasks with live status.
     */
    public function getRegisteredJobs(): array
    {
        /** @var Schedule $schedule */
        $schedule = app(Schedule::class);
        $events = $schedule->events();

        $settings = Schema::hasTable('scheduled_job_settings')
            ? ScheduledJobSetting::all()->keyBy('job_key')
            : collect();

        // Get latest execution per job_key
        $latestExecutions = collect();
        if (Schema::hasTable('scheduled_job_executions')) {
            $latestExecutions = ScheduledJobExecution::query()
                ->select('e1.*')
                ->from('scheduled_job_executions as e1')
                ->join(DB::raw('(SELECT job_key, MAX(id) as max_id FROM scheduled_job_executions GROUP BY job_key) as e2'), function ($join) {
                    $join->on('e1.job_key', '=', 'e2.job_key')
                        ->on('e1.id', '=', 'e2.max_id');
                })
                ->get()
                ->keyBy('job_key');
        }

        $registered = [];

        foreach ($events as $index => $event) {
            $key = $this->resolveEventKey($event);
            $name = $this->resolveEventName($event, $key);
            $expression = (string) $event->expression;
            $timezone = $event->timezone ? (is_string($event->timezone) ? $event->timezone : $event->timezone->getName()) : config('app.timezone', 'Asia/Kolkata');

            // Calculate next run date
            $nextRunAt = null;
            try {
                $cron = new CronExpression($expression);
                $nextRunAt = Carbon::instance($cron->getNextRunDate(now(), 0, false, $timezone))->toIso8601String();
            } catch (\Throwable) {
                $nextRunAt = null;
            }

            $setting = $settings->get($key);
            $latest = $latestExecutions->get($key);

            $registered[] = [
                'key' => $key,
                'name' => $name,
                'command' => $this->resolveEventSignature($event),
                'expression' => $expression,
                'human_frequency' => $this->cronToHuman($expression),
                'timezone' => $timezone,
                'without_overlapping' => (bool) $event->withoutOverlapping,
                'on_one_server' => (bool) $event->onOneServer,
                'next_run_at' => $nextRunAt,
                'is_enabled' => $setting ? (bool) $setting->is_enabled : true,
                'last_run_at' => $latest?->started_at?->toIso8601String() ?? $setting?->last_run_at?->toIso8601String(),
                'last_status' => $latest?->status ?? $setting?->last_status ?? 'never_run',
                'last_duration_ms' => $latest?->duration_ms ?? $setting?->last_duration_ms,
                'consecutive_failures' => $setting?->consecutive_failures ?? 0,
                'description' => self::ALLOWED_JOBS[$key]['description'] ?? $event->description ?? 'Automated system background task',
                'is_executable' => isset(self::ALLOWED_JOBS[$key]),
            ];
        }

        return $registered;
    }

    /**
     * Get dashboard overview metrics and scheduler heartbeat.
     */
    public function getOverview(): array
    {
        $heartbeat = $this->getHeartbeatStatus();
        $registered = $this->getRegisteredJobs();

        $totalJobs = count($registered);
        $enabledJobs = count(array_filter($registered, fn ($j) => $j['is_enabled']));
        $disabledJobs = $totalJobs - $enabledJobs;

        $last24h = now()->subHours(24);
        $execStats = [
            'total' => 0,
            'success' => 0,
            'failed' => 0,
            'running' => 0,
        ];

        if (Schema::hasTable('scheduled_job_executions')) {
            $stats = DB::table('scheduled_job_executions')
                ->where('started_at', '>=', $last24h)
                ->select('status', DB::raw('count(*) as count'))
                ->groupBy('status')
                ->pluck('count', 'status');

            $execStats['success'] = (int) ($stats['success'] ?? 0);
            $execStats['failed'] = (int) ($stats['failed'] ?? 0);
            $execStats['running'] = (int) ($stats['running'] ?? 0);
            $execStats['total'] = array_sum($execStats);
        }

        $queueMetrics = $this->getQueueMetrics();

        return [
            'heartbeat' => $heartbeat,
            'jobs_count' => [
                'total' => $totalJobs,
                'enabled' => $enabledJobs,
                'disabled' => $disabledJobs,
            ],
            'executions_24h' => $execStats,
            'queues' => $queueMetrics,
        ];
    }

    /**
     * Get scheduler heartbeat status.
     */
    public function getHeartbeatStatus(): array
    {
        $cacheHeartbeat = Cache::get('scheduler_last_heartbeat');
        $dbHeartbeat = null;

        if (Schema::hasTable('scheduled_job_heartbeats')) {
            $dbHeartbeat = ScheduledJobHeartbeat::latest('last_heartbeat_at')->first();
        }

        $lastHeartbeat = null;
        if ($cacheHeartbeat) {
            $lastHeartbeat = Carbon::parse($cacheHeartbeat);
        } elseif ($dbHeartbeat) {
            $lastHeartbeat = $dbHeartbeat->last_heartbeat_at;
        }

        if (!$lastHeartbeat) {
            return [
                'status' => 'offline',
                'status_label' => 'Scheduler Offline (Never Ran)',
                'last_heartbeat_at' => null,
                'age_seconds' => null,
                'age_human' => 'Never',
                'is_alive' => false,
            ];
        }

        $ageSeconds = (int) now()->diffInSeconds($lastHeartbeat);
        $ageHuman = $lastHeartbeat->diffForHumans();

        // Status thresholds: healthy < 180s (3m), degraded 180-600s (3-10m), offline > 600s
        $status = 'healthy';
        $label = 'Scheduler Active & Healthy';
        $isAlive = true;

        if ($ageSeconds > 600) {
            $status = 'offline';
            $label = 'Scheduler Offline / Cron Inactive';
            $isAlive = false;
        } elseif ($ageSeconds > 180) {
            $status = 'degraded';
            $label = 'Scheduler Delayed';
            $isAlive = true;
        }

        return [
            'status' => $status,
            'status_label' => $label,
            'last_heartbeat_at' => $lastHeartbeat->toIso8601String(),
            'age_seconds' => $ageSeconds,
            'age_human' => $ageHuman,
            'is_alive' => $isAlive,
        ];
    }

    /**
     * Record a scheduler heartbeat (called by cron every minute).
     */
    public function recordHeartbeat(string $source = 'scheduler'): void
    {
        $now = now();
        Cache::put('scheduler_last_heartbeat', $now->toIso8601String(), 300);

        if (Schema::hasTable('scheduled_job_heartbeats')) {
            ScheduledJobHeartbeat::create([
                'last_heartbeat_at' => $now,
                'source' => $source,
                'status' => 'healthy',
                'execution_count' => 1,
                'payload' => [
                    'ip' => request()->ip() ?? '127.0.0.1',
                    'timestamp' => $now->timestamp,
                ],
            ]);

            // Keep only latest 100 heartbeats to prevent bloat
            $keepCount = 100;
            $oldestId = ScheduledJobHeartbeat::latest('id')->skip($keepCount)->value('id');
            if ($oldestId) {
                ScheduledJobHeartbeat::where('id', '<', $oldestId)->delete();
            }
        }
    }

    /**
     * Get paginated execution history.
     */
    public function getHistory(array $filters = [], int $perPage = 15): array
    {
        if (!Schema::hasTable('scheduled_job_executions')) {
            return [
                'data' => [],
                'current_page' => 1,
                'last_page' => 1,
                'total' => 0,
            ];
        }

        $query = ScheduledJobExecution::query()->with('user:id,name,email');

        if (!empty($filters['job_key'])) {
            $query->where('job_key', $filters['job_key']);
        }

        if (!empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (!empty($filters['run_type'])) {
            $query->where('run_type', $filters['run_type']);
        }

        if (!empty($filters['date_from'])) {
            $query->where('started_at', '>=', Carbon::parse($filters['date_from'])->startOfDay());
        }

        if (!empty($filters['date_to'])) {
            $query->where('started_at', '<=', Carbon::parse($filters['date_to'])->endOfDay());
        }

        $paginated = $query->orderByDesc('id')->paginate($perPage);

        return [
            'data' => $paginated->items(),
            'current_page' => $paginated->currentPage(),
            'last_page' => $paginated->lastPage(),
            'total' => $paginated->total(),
            'per_page' => $paginated->perPage(),
        ];
    }

    /**
     * Safely execute an approved job manually.
     */
    public function executeJob(string $jobKey, ?int $userId = null): array
    {
        if (!isset(self::ALLOWED_JOBS[$jobKey])) {
            throw new \InvalidArgumentException("Execution of job [{$jobKey}] is not permitted.");
        }

        $jobConfig = self::ALLOWED_JOBS[$jobKey];
        $jobName = $jobConfig['name'];
        $signature = $jobConfig['command'] ?? $jobConfig['service'] ?? $jobConfig['closure'] ?? $jobKey;

        $startTime = microtime(true);
        $startedAt = now();

        $execution = null;
        if (Schema::hasTable('scheduled_job_executions')) {
            $execution = ScheduledJobExecution::create([
                'job_key' => $jobKey,
                'job_name' => $jobName,
                'command_signature' => $signature,
                'run_type' => 'manual',
                'status' => 'running',
                'triggered_by' => $userId,
                'started_at' => $startedAt,
            ]);
        }

        $exitCode = 0;
        $output = '';
        $error = null;
        $status = 'success';

        try {
            switch ($jobConfig['type']) {
                case 'command':
                    Artisan::call($jobConfig['command']);
                    $output = Artisan::output();
                    break;

                case 'service':
                    $method = $jobConfig['service'];
                    $output = $this->$method();
                    break;

                case 'closure':
                    $method = $jobConfig['closure'];
                    $output = $this->$method();
                    break;

                default:
                    throw new \RuntimeException("Unknown job execution type.");
            }
        } catch (\Throwable $e) {
            $status = 'failed';
            $exitCode = 1;
            $error = $e->getMessage() . "\n" . $e->getTraceAsString();
            $output .= "\nExecution Error: " . $e->getMessage();
            Log::error("Manual scheduled job execution failed [{$jobKey}]: " . $e->getMessage());
        }

        $durationMs = (int) round((microtime(true) - $startTime) * 1000);
        $completedAt = now();

        if ($execution) {
            $execution->update([
                'status' => $status,
                'exit_code' => $exitCode,
                'duration_ms' => $durationMs,
                'output_log' => mb_substr($output, 0, 65000),
                'error_message' => $error ? mb_substr($error, 0, 5000) : null,
                'completed_at' => $completedAt,
            ]);
        }

        // Update settings table
        if (Schema::hasTable('scheduled_job_settings')) {
            $setting = ScheduledJobSetting::firstOrNew(['job_key' => $jobKey]);
            $setting->last_run_at = $startedAt;
            $setting->last_status = $status;
            $setting->last_duration_ms = $durationMs;
            if ($status === 'failed') {
                $setting->consecutive_failures += 1;
            } else {
                $setting->consecutive_failures = 0;
            }
            $setting->save();
        }

        return [
            'job_key' => $jobKey,
            'job_name' => $jobName,
            'status' => $status,
            'exit_code' => $exitCode,
            'duration_ms' => $durationMs,
            'output' => $output,
            'error' => $error,
            'completed_at' => $completedAt->toIso8601String(),
        ];
    }

    /**
     * Toggle job enabled status.
     */
    public function toggleJob(string $jobKey, bool $enabled): array
    {
        if (Schema::hasTable('scheduled_job_settings')) {
            $setting = ScheduledJobSetting::firstOrNew(['job_key' => $jobKey]);
            $setting->is_enabled = $enabled;
            $setting->save();
        }

        return [
            'job_key' => $jobKey,
            'is_enabled' => $enabled,
        ];
    }

    /**
     * Get queue metrics from database queue tables.
     */
    public function getQueueMetrics(): array
    {
        $pendingCount = 0;
        $failedCount = 0;
        $queues = [];

        if (Schema::hasTable('jobs')) {
            $pendingCount = (int) DB::table('jobs')->count();
            $queues = DB::table('jobs')
                ->select('queue', DB::raw('count(*) as count'))
                ->groupBy('queue')
                ->get()
                ->toArray();
        }

        if (Schema::hasTable('failed_jobs')) {
            $failedCount = (int) DB::table('failed_jobs')->count();
        }

        return [
            'pending_jobs' => $pendingCount,
            'failed_jobs' => $failedCount,
            'queue_breakdown' => $queues,
            'queue_driver' => config('queue.default', 'database'),
        ];
    }

    /**
     * Get paginated failed queue jobs.
     */
    public function getFailedQueueJobs(int $perPage = 15): array
    {
        if (!Schema::hasTable('failed_jobs')) {
            return [
                'data' => [],
                'current_page' => 1,
                'last_page' => 1,
                'total' => 0,
            ];
        }

        $paginated = DB::table('failed_jobs')
            ->orderByDesc('failed_at')
            ->paginate($perPage);

        $items = collect($paginated->items())->map(function ($item) {
            $displayName = 'Unknown Job';
            try {
                $payload = json_decode($item->payload, true);
                $displayName = $payload['displayName'] ?? ($payload['job'] ?? 'Queued Job');
            } catch (\Throwable) {
                $displayName = 'Queued Job';
            }

            return [
                'id' => $item->id,
                'uuid' => $item->uuid,
                'connection' => $item->connection,
                'queue' => $item->queue,
                'display_name' => $displayName,
                'exception_summary' => mb_substr((string) $item->exception, 0, 250),
                'exception_full' => (string) $item->exception,
                'failed_at' => $item->failed_at,
            ];
        });

        return [
            'data' => $items,
            'current_page' => $paginated->currentPage(),
            'last_page' => $paginated->lastPage(),
            'total' => $paginated->total(),
            'per_page' => $paginated->perPage(),
        ];
    }

    /**
     * Retry failed queued job by UUID or ID or 'all'.
     */
    public function retryFailedQueueJob(string $id): array
    {
        Artisan::call('queue:retry', ['id' => [$id]]);
        $output = Artisan::output();

        return [
            'id' => $id,
            'message' => trim($output) ?: "Retried failed job [{$id}].",
        ];
    }

    /**
     * Forget/delete failed queued job.
     */
    public function forgetFailedQueueJob(string $id): array
    {
        Artisan::call('queue:forget', ['id' => $id]);
        $output = Artisan::output();

        return [
            'id' => $id,
            'message' => trim($output) ?: "Deleted failed job [{$id}].",
        ];
    }

    /**
     * Flush all failed queued jobs.
     */
    public function flushAllFailedQueueJobs(): array
    {
        Artisan::call('queue:flush');
        $output = Artisan::output();

        return [
            'message' => trim($output) ?: "Flushed all failed queue jobs.",
        ];
    }

    /**
     * Generate dynamic cPanel configuration guide with exact paths.
     */
    public function getCpanelGuide(): array
    {
        $basePath = base_path();
        $artisanPath = base_path('artisan');
        $phpBinary = PHP_BINARY;

        // Detect or suggest cPanel standard PHP path
        $cpanelPhpPath = '/usr/local/bin/php';
        if (str_contains($basePath, '/home/')) {
            $parts = explode('/', $basePath);
            $user = $parts[2] ?? 'username';
            $cpanelPhpPath = "/usr/local/bin/ea-php82"; // or /usr/local/bin/php
        }

        $scheduleCronCommand = "* * * * * {$cpanelPhpPath} {$artisanPath} schedule:run >> /dev/null 2>&1";
        $queueCronCommand = "* * * * * {$cpanelPhpPath} {$artisanPath} queue:work --stop-when-empty --tries=3 --timeout=60 >> /dev/null 2>&1";

        return [
            'server_environment' => [
                'php_version' => PHP_VERSION,
                'php_binary' => $phpBinary,
                'base_path' => $basePath,
                'artisan_path' => $artisanPath,
                'os' => PHP_OS_FAMILY,
                'memory_limit' => ini_get('memory_limit'),
                'max_execution_time' => ini_get('max_execution_time'),
                'timezone' => config('app.timezone', 'Asia/Kolkata'),
                'queue_driver' => config('queue.default', 'database'),
            ],
            'commands' => [
                'schedule_cron' => $scheduleCronCommand,
                'queue_cron' => $queueCronCommand,
                'manual_test' => "{$phpBinary} {$artisanPath} schedule:run",
                'queue_work_daemon' => "{$phpBinary} {$artisanPath} queue:work --daemon --sleep=3 --tries=3",
            ],
            'cpanel_steps' => [
                [
                    'step' => 1,
                    'title' => 'Log in to cPanel',
                    'instruction' => 'Log into your web hosting cPanel dashboard and navigate to the "Advanced" section.',
                ],
                [
                    'step' => 2,
                    'title' => 'Open Cron Jobs Tool',
                    'instruction' => 'Click on "Cron Jobs" in the cPanel tools list.',
                ],
                [
                    'step' => 3,
                    'title' => 'Set Cron Email (Optional)',
                    'instruction' => 'Enter your admin email address if you want to receive stdout/stderr alerts when cron runs, or leave empty if output is redirected.',
                ],
                [
                    'step' => 4,
                    'title' => 'Configure Common Setting to Once Per Minute',
                    'instruction' => 'Under "Add New Cron Job", select "Once Per Minute (* * * * *)" from the Common Settings dropdown menu.',
                ],
                [
                    'step' => 5,
                    'title' => 'Paste the Master Schedule Command',
                    'instruction' => 'Copy and paste the Schedule Cron Command into the "Command" field: ' . $scheduleCronCommand,
                ],
                [
                    'step' => 6,
                    'title' => 'Add Queue Worker Cron (If Using Database Queues)',
                    'instruction' => 'Add a second cron job running every minute with the Queue Cron Command: ' . $queueCronCommand,
                ],
                [
                    'step' => 7,
                    'title' => 'Verify Scheduler Heartbeat',
                    'instruction' => 'Within 1 to 2 minutes, return to this Scheduled Jobs page and observe the Scheduler Heartbeat change to "Active & Healthy (Green)".',
                ],
            ],
            'troubleshooting' => [
                'If the heartbeat stays offline, check your hosting PHP version. Use ea-php82 or ea-php83 path in cPanel (/usr/local/bin/ea-php82).',
                'Ensure artisan file permissions are 644 or 755.',
                'If cron errors mention memory limit, append `-d memory_limit=512M` to the command before artisan.',
                'Ensure background queue jobs do not exceed the max execution timeout.',
            ],
        ];
    }

    // Service runner helper methods
    private function runNotificationSchedules(): string
    {
        $count = app(\App\Services\NotificationScheduleService::class)->runDueSchedules();
        return "Processed {$count} scheduled notification(s).";
    }

    private function runDailyAdminSummary(): string
    {
        app(\App\Services\DailySummaryService::class)->dispatchDueSummary();
        return "Dispatched daily enterprise performance summary.";
    }

    private function runOverdueInvoicesNotification(): string
    {
        $count = app(\App\Services\NotificationAutomationService::class)->dispatchOverdueInvoices();
        return "Scanned and queued alerts for {$count} overdue invoice(s).";
    }

    private function cleanupExpired2FaChallenges(): string
    {
        $deleted = \App\Models\TwoFactorChallenge::query()
            ->where('expires_at', '<', now()->subDay())
            ->delete();
        return "Purged {$deleted} expired 2FA challenges.";
    }

    private function resolveEventKey(Event $event): string
    {
        if (!empty($event->description)) {
            return \Illuminate\Support\Str::slug($event->description);
        }

        $command = $this->resolveEventSignature($event);
        if ($command) {
            // e.g. "attendance:mark-absent" from "php artisan attendance:mark-absent"
            $parts = explode('artisan ', $command);
            if (isset($parts[1])) {
                $cmdParts = explode(' ', trim($parts[1]));
                return $cmdParts[0];
            }
            return \Illuminate\Support\Str::slug($command);
        }

        return 'closure-' . md5((string) $event->expression . $event->timezone);
    }

    private function resolveEventName(Event $event, string $key): string
    {
        if (isset(self::ALLOWED_JOBS[$key]['name'])) {
            return self::ALLOWED_JOBS[$key]['name'];
        }

        if (!empty($event->description)) {
            return $event->description;
        }

        $command = $this->resolveEventSignature($event);
        if ($command) {
            return \Illuminate\Support\Str::headline(str_replace(['php artisan ', ':', '-', '_'], ' ', $command));
        }

        return 'Scheduled Task (' . $key . ')';
    }

    private function resolveEventSignature(Event $event): string
    {
        if (!empty($event->command)) {
            return (string) $event->command;
        }

        if (!empty($event->description)) {
            return (string) $event->description;
        }

        return 'Closure at ' . $event->expression;
    }

    private function cronToHuman(string $expression): string
    {
        $parts = explode(' ', trim($expression));
        if (count($parts) < 5) return $expression;

        [$min, $hour, $day, $month, $weekday] = $parts;

        if ($min === '*' && $hour === '*' && $day === '*' && $month === '*' && $weekday === '*') {
            return 'Every minute';
        }
        if (str_starts_with($min, '*/') && $hour === '*') {
            return 'Every ' . substr($min, 2) . ' minutes';
        }
        if ($min === '0' && $hour === '*' && $day === '*') {
            return 'Hourly';
        }
        if ($min === '0' && $hour === '0' && $day === '*' && $weekday === '*') {
            return 'Daily at midnight';
        }
        if ($day === '*' && $month === '*' && $weekday === '*' && is_numeric($hour) && is_numeric($min)) {
            return sprintf('Daily at %02d:%02d', (int) $hour, (int) $min);
        }
        if ($day === '*' && $month === '*' && is_numeric($weekday) && is_numeric($hour) && is_numeric($min)) {
            $days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
            return sprintf('Weekly on %s at %02d:%02d', $days[(int) $weekday] ?? 'Day ' . $weekday, (int) $hour, (int) $min);
        }

        return $expression;
    }
}
