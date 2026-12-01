<?php

namespace App\Services;

use App\Models\MaintenanceAuditLog;
use App\Models\MaintenanceSchedule;
use App\Models\MaintenanceSetting;
use App\Models\Role;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class MaintenanceService
{
    public const MODE_NORMAL = 'normal';
    public const MODE_FULL = 'full';
    public const MODE_READ_ONLY = 'read_only';

    public const CACHE_KEY_PREFIX = 'nixaerp:maintenance:state:';
    public const CACHE_TTL_SECONDS = 15;

    public function __construct(
        private readonly MaintenanceNotificationService $notifier
    ) {}

    /**
     * Resolve the authoritative effective maintenance state.
     * Evaluates scheduled start/end timestamps even if cron has not run yet.
     *
     * @return array<string, mixed>
     */
    public function getEffectiveState(?int $companyId = null): array
    {
        $cacheKey = self::CACHE_KEY_PREFIX . ($companyId ?? 'global');

        try {
            $cached = Cache::get($cacheKey);
            if (is_array($cached) && isset($cached['mode'])) {
                return $this->evaluateTimeWindow($cached);
            }
        } catch (\Throwable $e) {
            // Never fail open on cache error; fall through directly to authoritative DB.
            Log::warning('Maintenance cache read failed; falling back to DB', ['error' => $e->getMessage()]);
        }

        $raw = $this->loadFromDatabase($companyId);

        try {
            Cache::put($cacheKey, $raw, now()->addSeconds(self::CACHE_TTL_SECONDS));
        } catch (\Throwable) {
            // Non-fatal
        }

        return $this->evaluateTimeWindow($raw);
    }

    /**
     * Public, non-sensitive maintenance status payload safe for unauthenticated clients.
     *
     * @return array<string, mixed>
     */
    public function getPublicStatus(?int $companyId = null): array
    {
        $state = $this->getEffectiveState($companyId);
        $endIso = $state['estimated_completion_at'] ?? $state['scheduled_end_at'] ?? null;
        $retryAfter = null;

        if ($state['enabled'] && $endIso) {
            $diff = now()->diffInSeconds(Carbon::parse($endIso), false);
            if ($diff > 0) {
                $retryAfter = min($diff, 86400);
            }
        }

        return [
            'enabled'                 => (bool) $state['enabled'],
            'mode'                    => (string) $state['mode'],
            'title'                   => $this->sanitizeText((string) ($state['title'] ?? 'System Under Maintenance')),
            'message'                 => $this->sanitizeText((string) ($state['message'] ?? 'We are currently performing scheduled maintenance to improve system performance and reliability.')),
            'timezone'                => (string) ($state['timezone'] ?? 'Asia/Kolkata'),
            'scheduled_start_at'      => $state['scheduled_start_at'],
            'estimated_completion_at' => $endIso,
            'support_email'           => $state['support_email'],
            'support_phone'           => $state['support_phone'],
            'support_url'             => $state['support_url'],
            'logo_url'                => $state['logo_url'],
            'primary_color'           => $state['primary_color'] ?: '#4f46e5',
            'retry_after_seconds'     => $retryAfter,
        ];
    }

    /**
     * Full admin configuration payload for Settings -> System Settings -> Maintenance Mode.
     *
     * @return array<string, mixed>
     */
    public function getAdminOverview(?int $companyId = null): array
    {
        $setting = $this->getOrCreateSettingRow($companyId);
        $effective = $this->getEffectiveState($companyId);

        $schedules = MaintenanceSchedule::query()
            ->with('creator:id,name,email')
            ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId), fn ($q) => $q->whereNull('company_id'))
            ->orderByDesc('start_at')
            ->limit(20)
            ->get();

        $lastLog = MaintenanceAuditLog::query()
            ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId), fn ($q) => $q->whereNull('company_id'))
            ->orderByDesc('created_at')
            ->first();

        return [
            'effective' => $effective,
            'config'    => [
                'id'                      => $setting->id,
                'company_id'              => $setting->company_id,
                'is_enabled'              => (bool) $setting->is_enabled,
                'mode'                    => $setting->mode,
                'title'                   => $setting->title,
                'message'                 => $setting->message,
                'support_email'           => $setting->support_email,
                'support_phone'           => $setting->support_phone,
                'support_url'             => $setting->support_url,
                'logo_url'                => $setting->logo_url,
                'primary_color'           => $setting->primary_color,
                'timezone'                => $setting->timezone ?: 'Asia/Kolkata',
                'scheduled_start_at'      => $setting->scheduled_start_at?->toIso8601String(),
                'scheduled_end_at'        => $setting->scheduled_end_at?->toIso8601String(),
                'estimated_completion_at' => $setting->estimated_completion_at?->toIso8601String(),
                'schedule_state'          => $setting->schedule_state,
                'auto_restore'            => (bool) $setting->auto_restore,
                'notify_advance_minutes'  => (int) $setting->notify_advance_minutes,
                'notify_channels'         => $setting->notify_channels ?? ['in_app'],
                'activated_at'            => $setting->activated_at?->toIso8601String(),
                'disabled_at'             => $setting->disabled_at?->toIso8601String(),
                'reason'                  => $setting->reason,
                'updated_at'              => $setting->updated_at?->toIso8601String(),
                'updated_by'              => $setting->updatedByUser ? [
                    'id'    => $setting->updatedByUser->id,
                    'name'  => $setting->updatedByUser->name,
                    'email' => $setting->updatedByUser->email,
                ] : null,
            ],
            'schedules'         => $schedules,
            'last_activity'     => $lastLog,
            'bypass_directory'  => $this->getBypassDirectory(),
            'channels_available'=> [
                'in_app'   => true,
                'email'    => $this->notifier->isEmailConfigured(),
                'whatsapp' => $this->notifier->isWuapiConfigured(),
            ],
        ];
    }

    /**
     * Enable maintenance mode immediately (Full or Read-Only).
     *
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function enable(array $input, User $actor, ?Request $request = null, ?int $companyId = null): array
    {
        $mode = (string) ($input['mode'] ?? self::MODE_FULL);
        if (!in_array($mode, [self::MODE_FULL, self::MODE_READ_ONLY], true)) {
            throw ValidationException::withMessages(['mode' => ['Maintenance mode must be full or read_only.']]);
        }

        $result = DB::transaction(function () use ($input, $mode, $actor, $request, $companyId) {
            $setting = $this->lockSettingRow($companyId);
            $prevMode = $setting->is_enabled ? $setting->mode : self::MODE_NORMAL;
            $timezone = $this->resolveTimezone($input['timezone'] ?? $setting->timezone);

            $estCompletion = null;
            if (!empty($input['estimated_completion_at'])) {
                $estCompletion = Carbon::parse((string) $input['estimated_completion_at'], $timezone)
                    ->setTimezone(config('app.timezone'));
            }

            $setting->fill([
                'is_enabled'              => true,
                'mode'                    => $mode,
                'title'                   => $this->sanitizeText((string) ($input['title'] ?? $setting->title ?: 'System Under Maintenance')),
                'message'                 => $this->sanitizeText((string) ($input['message'] ?? $setting->message ?: 'We are currently performing scheduled maintenance to improve system performance and reliability.')),
                'timezone'                => $timezone,
                'estimated_completion_at' => $estCompletion,
                'scheduled_end_at'        => $estCompletion,
                'auto_restore'            => array_key_exists('auto_restore', $input) ? (bool) $input['auto_restore'] : $setting->auto_restore,
                'activated_at'            => now(),
                'reason'                  => $this->sanitizeText((string) ($input['reason'] ?? 'Manual maintenance activation')),
                'updated_by'              => $actor->id,
            ]);
            $setting->save();

            $event = $prevMode === self::MODE_NORMAL ? 'maintenance_activated' : 'mode_changed';
            $this->recordAudit(
                event: $event,
                previousMode: $prevMode,
                newMode: $mode,
                actionPerformed: $prevMode === self::MODE_NORMAL ? "Enabled {$mode} maintenance mode" : "Switched maintenance mode from {$prevMode} to {$mode}",
                actor: $actor,
                request: $request,
                companyId: $companyId,
                scheduledStart: $setting->scheduled_start_at,
                scheduledEnd: $setting->estimated_completion_at,
                reason: $setting->reason
            );

            return $setting->fresh();
        });

        $cacheWarning = $this->invalidateCache($companyId);

        if (!empty($input['notify_users'])) {
            $channels = is_array($input['notify_channels'] ?? null) ? $input['notify_channels'] : ['in_app'];
            $this->notifier->notifyMaintenanceEvent([
                'title'      => $result->title,
                'mode'       => $result->mode,
                'message'    => $result->message,
                'start_at'   => $result->activated_at?->toIso8601String(),
                'end_at'     => $result->estimated_completion_at?->toIso8601String(),
                'timezone'   => $result->timezone,
                'event_type' => 'maintenance_activated',
            ], $channels, $companyId);
        }

        return [
            'overview'      => $this->getAdminOverview($companyId),
            'cache_warning' => $cacheWarning,
        ];
    }

    /**
     * Disable maintenance mode and restore normal operation (preserves config & history).
     */
    public function disable(?string $reason, ?User $actor, ?Request $request = null, ?int $companyId = null, bool $isEmergency = false): array
    {
        DB::transaction(function () use ($reason, $actor, $request, $companyId, $isEmergency) {
            $setting = $this->lockSettingRow($companyId);
            $prevMode = $setting->is_enabled ? $setting->mode : self::MODE_NORMAL;

            $setting->is_enabled = false;
            $setting->mode = self::MODE_NORMAL;
            $setting->disabled_at = now();
            if ($setting->schedule_state === 'active') {
                $setting->schedule_state = 'completed';
            }
            if ($reason !== null && trim($reason) !== '') {
                $setting->reason = $this->sanitizeText($reason);
            }
            $setting->updated_by = $actor?->id;
            $setting->save();

            // Mark any currently active schedule rows as completed
            MaintenanceSchedule::query()
                ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId), fn ($q) => $q->whereNull('company_id'))
                ->where('status', 'active')
                ->update([
                    'status'       => 'completed',
                    'completed_at' => now(),
                    'updated_by'   => $actor?->id,
                ]);

            $this->recordAudit(
                event: $isEmergency ? 'emergency_recovery' : 'maintenance_disabled',
                previousMode: $prevMode,
                newMode: self::MODE_NORMAL,
                actionPerformed: $isEmergency ? 'Emergency CLI maintenance disable' : 'Disabled maintenance mode',
                actor: $actor,
                request: $request,
                companyId: $companyId,
                reason: $reason ?: ($isEmergency ? 'Emergency CLI recovery' : 'Manual disable')
            );
        });

        $cacheWarning = $this->invalidateCache($companyId);

        return [
            'overview'      => $this->getAdminOverview($companyId),
            'cache_warning' => $cacheWarning,
        ];
    }

    /**
     * Update maintenance message, branding, support contact, or configuration without deleting history.
     *
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function updateConfig(array $input, User $actor, ?Request $request = null, ?int $companyId = null): array
    {
        DB::transaction(function () use ($input, $actor, $request, $companyId) {
            $setting = $this->lockSettingRow($companyId);
            $prevMode = $setting->is_enabled ? $setting->mode : self::MODE_NORMAL;

            if (isset($input['title'])) {
                $setting->title = $this->sanitizeText((string) $input['title']);
            }
            if (array_key_exists('message', $input)) {
                $setting->message = $this->sanitizeText((string) $input['message']);
            }
            if (array_key_exists('support_email', $input)) {
                $setting->support_email = $input['support_email'] ? trim((string) $input['support_email']) : null;
            }
            if (array_key_exists('support_phone', $input)) {
                $setting->support_phone = $input['support_phone'] ? trim((string) $input['support_phone']) : null;
            }
            if (array_key_exists('support_url', $input)) {
                $setting->support_url = $this->sanitizeUrl($input['support_url']);
            }
            if (array_key_exists('logo_url', $input)) {
                $setting->logo_url = $this->sanitizeUrl($input['logo_url']);
            }
            if (isset($input['primary_color']) && preg_match('/^#[0-9A-Fa-f]{6}$/', (string) $input['primary_color'])) {
                $setting->primary_color = (string) $input['primary_color'];
            }
            if (isset($input['timezone'])) {
                $setting->timezone = $this->resolveTimezone((string) $input['timezone']);
            }
            if (array_key_exists('estimated_completion_at', $input)) {
                $tz = $setting->timezone ?: 'Asia/Kolkata';
                $setting->estimated_completion_at = $input['estimated_completion_at']
                    ? Carbon::parse((string) $input['estimated_completion_at'], $tz)->setTimezone(config('app.timezone'))
                    : null;
            }
            if (array_key_exists('auto_restore', $input)) {
                $setting->auto_restore = (bool) $input['auto_restore'];
            }

            $setting->updated_by = $actor->id;
            $setting->save();

            $this->recordAudit(
                event: 'config_updated',
                previousMode: $prevMode,
                newMode: $prevMode,
                actionPerformed: 'Updated maintenance message, branding, or contact settings',
                actor: $actor,
                request: $request,
                companyId: $companyId,
                scheduledStart: $setting->scheduled_start_at,
                scheduledEnd: $setting->estimated_completion_at,
                reason: $input['reason'] ?? null
            );
        });

        $cacheWarning = $this->invalidateCache($companyId);

        return [
            'overview'      => $this->getAdminOverview($companyId),
            'cache_warning' => $cacheWarning,
        ];
    }

    /**
     * Create or reschedule a planned maintenance window with overlap protection.
     *
     * @param array<string, mixed> $input
     */
    public function createOrUpdateSchedule(array $input, User $actor, ?Request $request = null, ?int $scheduleId = null, ?int $companyId = null): array
    {
        $timezone = $this->resolveTimezone($input['timezone'] ?? 'Asia/Kolkata');
        $startAt = Carbon::parse((string) $input['start_at'], $timezone)->setTimezone(config('app.timezone'));
        $endAt = !empty($input['end_at'])
            ? Carbon::parse((string) $input['end_at'], $timezone)->setTimezone(config('app.timezone'))
            : null;

        if ($endAt && $endAt->lessThanOrEqualTo($startAt)) {
            throw ValidationException::withMessages(['end_at' => ['Scheduled end time must be after the start time.']]);
        }

        $mode = (string) ($input['mode'] ?? self::MODE_FULL);
        if (!in_array($mode, [self::MODE_FULL, self::MODE_READ_ONLY], true)) {
            throw ValidationException::withMessages(['mode' => ['Scheduled mode must be full or read_only.']]);
        }

        $schedule = DB::transaction(function () use ($input, $timezone, $startAt, $endAt, $mode, $actor, $request, $scheduleId, $companyId) {
            // Overlap check against active/scheduled windows
            $overlapQuery = MaintenanceSchedule::query()
                ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId), fn ($q) => $q->whereNull('company_id'))
                ->whereIn('status', ['scheduled', 'active'])
                ->when($scheduleId !== null, fn ($q) => $q->where('id', '!=', $scheduleId))
                ->lockForUpdate();

            foreach ($overlapQuery->get() as $existing) {
                $existingStart = $existing->start_at;
                $existingEnd = $existing->end_at;
                $startsBeforeExistingEnds = $existingEnd === null || $startAt->lt($existingEnd);
                $endsAfterExistingStarts = $endAt === null || $endAt->gt($existingStart);

                if ($startsBeforeExistingEnds && $endsAfterExistingStarts) {
                    throw ValidationException::withMessages([
                        'start_at' => ["Schedule overlaps with existing planned maintenance window (#{$existing->id}: {$existing->title})."],
                    ]);
                }
            }

            $isImmediateWindow = $startAt->lessThanOrEqualTo(now()) && ($endAt === null || $endAt->gt(now()));
            $status = $isImmediateWindow ? 'active' : 'scheduled';

            if ($scheduleId !== null) {
                $schedule = MaintenanceSchedule::lockForUpdate()->findOrFail($scheduleId);
                $event = 'schedule_modified';
            } else {
                $schedule = new MaintenanceSchedule();
                $schedule->created_by = $actor->id;
                $schedule->company_id = $companyId;
                $event = 'schedule_created';
            }

            $schedule->fill([
                'title'                  => $this->sanitizeText((string) ($input['title'] ?? 'Scheduled System Maintenance')),
                'message'                => $this->sanitizeText((string) ($input['message'] ?? 'Planned maintenance window.')),
                'mode'                   => $mode,
                'timezone'               => $timezone,
                'start_at'               => $startAt,
                'end_at'                 => $endAt,
                'status'                 => $status,
                'auto_restore'           => array_key_exists('auto_restore', $input) ? (bool) $input['auto_restore'] : true,
                'notify_advance_minutes' => max(0, min(1440, (int) ($input['notify_advance_minutes'] ?? 30))),
                'notify_channels'        => is_array($input['notify_channels'] ?? null) ? $input['notify_channels'] : ['in_app'],
                'reason'                 => $this->sanitizeText((string) ($input['reason'] ?? '')),
                'updated_by'             => $actor->id,
            ]);
            if ($isImmediateWindow && !$schedule->activated_at) {
                $schedule->activated_at = now();
            }
            $schedule->save();

            // Sync authoritative setting pointer
            $setting = $this->lockSettingRow($companyId);
            $prevMode = $setting->is_enabled ? $setting->mode : self::MODE_NORMAL;
            $setting->fill([
                'title'                   => $schedule->title,
                'message'                 => $schedule->message,
                'timezone'                => $timezone,
                'scheduled_start_at'      => $startAt,
                'scheduled_end_at'        => $endAt,
                'estimated_completion_at' => $endAt,
                'schedule_state'          => $status,
                'auto_restore'            => $schedule->auto_restore,
                'notify_advance_minutes'  => $schedule->notify_advance_minutes,
                'notify_channels'         => $schedule->notify_channels,
                'advance_notified_at'     => null,
                'updated_by'              => $actor->id,
            ]);

            if ($isImmediateWindow) {
                $setting->is_enabled = true;
                $setting->mode = $mode;
                $setting->activated_at = now();
            }
            $setting->save();

            $this->recordAudit(
                event: $event,
                previousMode: $prevMode,
                newMode: $isImmediateWindow ? $mode : $prevMode,
                actionPerformed: $scheduleId ? "Rescheduled maintenance window #{$schedule->id}" : "Scheduled {$mode} maintenance window",
                actor: $actor,
                request: $request,
                companyId: $companyId,
                scheduledStart: $startAt,
                scheduledEnd: $endAt,
                reason: $schedule->reason
            );

            return $schedule;
        });

        $cacheWarning = $this->invalidateCache($companyId);

        return [
            'schedule'      => $schedule,
            'overview'      => $this->getAdminOverview($companyId),
            'cache_warning' => $cacheWarning,
        ];
    }

    /**
     * Cancel a scheduled maintenance window.
     */
    public function cancelSchedule(int $scheduleId, User $actor, ?string $reason = null, ?Request $request = null, ?int $companyId = null): array
    {
        DB::transaction(function () use ($scheduleId, $actor, $reason, $request, $companyId) {
            $schedule = MaintenanceSchedule::query()
                ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId))
                ->lockForUpdate()
                ->findOrFail($scheduleId);

            $wasActive = $schedule->status === 'active';
            $schedule->status = 'cancelled';
            $schedule->cancelled_at = now('UTC');
            $schedule->updated_by = $actor->id;
            if ($reason) {
                $schedule->reason = $this->sanitizeText($reason);
            }
            $schedule->save();

            $setting = $this->lockSettingRow($companyId);
            $prevMode = $setting->is_enabled ? $setting->mode : self::MODE_NORMAL;
            if ($setting->scheduled_start_at && $schedule->start_at && $setting->scheduled_start_at->equalTo($schedule->start_at)) {
                $setting->schedule_state = 'cancelled';
                if ($wasActive) {
                    $setting->is_enabled = false;
                    $setting->mode = self::MODE_NORMAL;
                    $setting->disabled_at = now('UTC');
                }
                $setting->updated_by = $actor->id;
                $setting->save();
            }

            $this->recordAudit(
                event: 'schedule_cancelled',
                previousMode: $prevMode,
                newMode: $wasActive ? self::MODE_NORMAL : $prevMode,
                actionPerformed: "Cancelled maintenance schedule #{$schedule->id}",
                actor: $actor,
                request: $request,
                companyId: $companyId,
                scheduledStart: $schedule->start_at,
                scheduledEnd: $schedule->end_at,
                reason: $reason ?: 'Cancelled by administrator'
            );
        });

        $cacheWarning = $this->invalidateCache($companyId);

        return [
            'overview'      => $this->getAdminOverview($companyId),
            'cache_warning' => $cacheWarning,
        ];
    }

    /**
     * Cron-driven state transition + advance notification processor.
     *
     * @return array<string, int>
     */
    public function syncScheduledTransitions(): array
    {
        $stats = ['activated' => 0, 'restored' => 0, 'advance_notified' => 0];
        $now = now();

        // 1. Advance notifications for upcoming scheduled windows
        $upcoming = MaintenanceSchedule::query()
            ->where('status', 'scheduled')
            ->whereNull('advance_notified_at')
            ->where('notify_advance_minutes', '>', 0)
            ->get();

        foreach ($upcoming as $schedule) {
            $notifyAt = $schedule->start_at->copy()->subMinutes($schedule->notify_advance_minutes);
            if ($now->greaterThanOrEqualTo($notifyAt) && $now->lt($schedule->start_at)) {
                $this->notifier->notifyMaintenanceEvent([
                    'title'      => $schedule->title,
                    'mode'       => $schedule->mode,
                    'message'    => $schedule->message,
                    'start_at'   => $schedule->start_at->toIso8601String(),
                    'end_at'     => $schedule->end_at?->toIso8601String(),
                    'timezone'   => $schedule->timezone,
                    'event_type' => 'maintenance_advance_notice',
                ], $schedule->notify_channels ?? ['in_app'], $schedule->company_id);

                $schedule->advance_notified_at = $now;
                $schedule->save();
                $stats['advance_notified']++;
            }
        }

        // 2. Activate due scheduled windows
        $dueToStart = MaintenanceSchedule::query()
            ->where('status', 'scheduled')
            ->where('start_at', '<=', $now)
            ->where(fn ($q) => $q->whereNull('end_at')->orWhere('end_at', '>', $now))
            ->get();

        foreach ($dueToStart as $schedule) {
            DB::transaction(function () use ($schedule, $now) {
                $setting = $this->lockSettingRow($schedule->company_id);
                $prevMode = $setting->is_enabled ? $setting->mode : self::MODE_NORMAL;

                $schedule->status = 'active';
                $schedule->activated_at = $now;
                $schedule->save();

                $setting->fill([
                    'is_enabled'              => true,
                    'mode'                    => $schedule->mode,
                    'title'                   => $schedule->title,
                    'message'                 => $schedule->message,
                    'timezone'                => $schedule->timezone,
                    'scheduled_start_at'      => $schedule->start_at,
                    'scheduled_end_at'        => $schedule->end_at,
                    'estimated_completion_at' => $schedule->end_at,
                    'schedule_state'          => 'active',
                    'auto_restore'            => $schedule->auto_restore,
                    'activated_at'            => $now,
                ]);
                $setting->save();

                $this->recordAudit(
                    event: 'scheduled_activated',
                    previousMode: $prevMode,
                    newMode: $schedule->mode,
                    actionPerformed: "Automatically activated scheduled maintenance #{$schedule->id}",
                    actor: null,
                    request: null,
                    companyId: $schedule->company_id,
                    scheduledStart: $schedule->start_at,
                    scheduledEnd: $schedule->end_at,
                    reason: $schedule->reason ?: 'Scheduled start reached'
                );
            });

            $this->invalidateCache($schedule->company_id);
            $stats['activated']++;
        }

        // 3. Auto-restore completed windows
        $dueToEnd = MaintenanceSchedule::query()
            ->where('status', 'active')
            ->where('auto_restore', true)
            ->whereNotNull('end_at')
            ->where('end_at', '<=', $now)
            ->get();

        foreach ($dueToEnd as $schedule) {
            DB::transaction(function () use ($schedule, $now) {
                $setting = $this->lockSettingRow($schedule->company_id);
                $prevMode = $setting->is_enabled ? $setting->mode : self::MODE_NORMAL;

                $schedule->status = 'completed';
                $schedule->completed_at = $now;
                $schedule->save();

                $setting->fill([
                    'is_enabled'     => false,
                    'mode'           => self::MODE_NORMAL,
                    'schedule_state' => 'completed',
                    'disabled_at'    => $now,
                ]);
                $setting->save();

                $this->recordAudit(
                    event: 'auto_restored',
                    previousMode: $prevMode,
                    newMode: self::MODE_NORMAL,
                    actionPerformed: "Automatically restored normal mode after schedule #{$schedule->id}",
                    actor: null,
                    request: null,
                    companyId: $schedule->company_id,
                    scheduledStart: $schedule->start_at,
                    scheduledEnd: $schedule->end_at,
                    reason: 'Scheduled completion reached'
                );
            });

            $this->invalidateCache($schedule->company_id);
            $stats['restored']++;
        }

        return $stats;
    }

    /**
     * Record authorized bypass or unauthorized access attempt (rate-limited per actor/IP).
     */
    public function recordAccessEvent(string $event, ?User $user, Request $request, string $effectiveMode, ?int $companyId = null): void
    {
        $actorKey = $user ? "u{$user->id}" : 'ip_' . md5((string) $request->ip());
        $throttleKey = "nixaerp:maint_access_log:{$event}:{$actorKey}";

        try {
            if (!Cache::add($throttleKey, 1, now()->addMinutes(5))) {
                return;
            }
        } catch (\Throwable) {
            // Proceed cautiously if cache add fails
        }

        try {
            $this->recordAudit(
                event: $event,
                previousMode: $effectiveMode,
                newMode: $effectiveMode,
                actionPerformed: $event === 'bypass_access'
                    ? "Authorized maintenance bypass access to {$request->method()} /{$request->path()}"
                    : "Blocked request during {$effectiveMode} maintenance: {$request->method()} /{$request->path()}",
                actor: $user,
                request: $request,
                companyId: $companyId
            );
        } catch (\Throwable) {
            // Never crash request flow on audit failure
        }
    }

    public function getHistory(array $filters = [], ?int $companyId = null)
    {
        $perPage = min(100, max(5, (int) ($filters['per_page'] ?? 20)));

        return MaintenanceAuditLog::query()
            ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId))
            ->when(!empty($filters['event']) && $filters['event'] !== 'all', fn ($q) => $q->where('event', $filters['event']))
            ->when(!empty($filters['search']), function ($q) use ($filters) {
                $s = '%' . trim((string) $filters['search']) . '%';
                $q->where(fn ($w) => $w->where('action_performed', 'like', $s)
                    ->orWhere('user_name', 'like', $s)
                    ->orWhere('user_email', 'like', $s)
                    ->orWhere('reason', 'like', $s));
            })
            ->orderByDesc('created_at')
            ->paginate($perPage);
    }

    /**
     * Dynamically compute roles/users that hold system.maintenance.bypass in RBAC.
     *
     * @return array<string, mixed>
     */
    public function getBypassDirectory(): array
    {
        try {
            $roles = Role::with('permissions:id,name')->get();
            $bypassRoles = [];

            foreach ($roles as $role) {
                $isSuper = in_array($role->name, ['Admin', 'Super Admin'], true);
                $hasExplicit = $role->permissions->contains(
                    fn ($p) => PermissionCanonicalizer::canonicalKey((string) $p->name) === 'system.maintenance.bypass'
                );
                if ($isSuper || $hasExplicit) {
                    $bypassRoles[] = [
                        'id'    => $role->id,
                        'name'  => $role->name,
                        'grant' => $isSuper ? 'super_admin_role' : 'explicit_permission',
                    ];
                }
            }

            return [
                'permission_key' => 'system.maintenance.bypass',
                'roles'          => $bypassRoles,
            ];
        } catch (\Throwable) {
            return ['permission_key' => 'system.maintenance.bypass', 'roles' => []];
        }
    }

    public function invalidateCache(?int $companyId = null): ?string
    {
        try {
            Cache::forget(self::CACHE_KEY_PREFIX . 'global');
            if ($companyId !== null) {
                Cache::forget(self::CACHE_KEY_PREFIX . $companyId);
            }
            return null;
        } catch (\Throwable $e) {
            Log::error('Failed to invalidate maintenance cache', ['error' => $e->getMessage()]);
            return 'Maintenance state saved to database, but cache invalidation failed: ' . $e->getMessage();
        }
    }

    private function loadFromDatabase(?int $companyId = null): array
    {
        if (!Schema::hasTable('maintenance_settings')) {
            return $this->defaultState();
        }

        $setting = MaintenanceSetting::query()
            ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId), fn ($q) => $q->whereNull('company_id'))
            ->first();

        if (!$setting && $companyId !== null) {
            $setting = MaintenanceSetting::query()->whereNull('company_id')->first();
        }

        $activeSchedule = null;
        if (Schema::hasTable('maintenance_schedules')) {
            $now = now();
            $activeSchedule = MaintenanceSchedule::query()
                ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId), fn ($q) => $q->whereNull('company_id'))
                ->whereIn('status', ['scheduled', 'active'])
                ->where('start_at', '<=', $now)
                ->where(fn ($q) => $q->whereNull('end_at')->orWhere('end_at', '>', $now))
                ->orderBy('start_at')
                ->first();
        }

        if (!$setting && !$activeSchedule) {
            return $this->defaultState();
        }

        return [
            'is_enabled'              => (bool) ($setting?->is_enabled ?? false),
            'mode'                    => (string) ($setting?->mode ?? self::MODE_NORMAL),
            'title'                   => (string) ($setting?->title ?? 'System Under Maintenance'),
            'message'                 => (string) ($setting?->message ?? 'We are currently performing scheduled maintenance to improve system performance and reliability.'),
            'support_email'           => $setting?->support_email,
            'support_phone'           => $setting?->support_phone,
            'support_url'             => $setting?->support_url,
            'logo_url'                => $setting?->logo_url,
            'primary_color'           => $setting?->primary_color ?: '#4f46e5',
            'timezone'                => $setting?->timezone ?: 'Asia/Kolkata',
            'scheduled_start_at'      => $setting?->scheduled_start_at?->toIso8601String(),
            'scheduled_end_at'        => $setting?->scheduled_end_at?->toIso8601String(),
            'estimated_completion_at' => $setting?->estimated_completion_at?->toIso8601String(),
            'schedule_state'          => (string) ($setting?->schedule_state ?? 'none'),
            'auto_restore'            => (bool) ($setting?->auto_restore ?? true),
            'active_schedule'         => $activeSchedule ? [
                'id'           => $activeSchedule->id,
                'title'        => $activeSchedule->title,
                'message'      => $activeSchedule->message,
                'mode'         => $activeSchedule->mode,
                'timezone'     => $activeSchedule->timezone,
                'start_at'     => $activeSchedule->start_at?->toIso8601String(),
                'end_at'       => $activeSchedule->end_at?->toIso8601String(),
                'auto_restore' => (bool) $activeSchedule->auto_restore,
            ] : null,
        ];
    }

    /**
     * Evaluate authoritative time window against UTC now.
     *
     * @param array<string, mixed> $raw
     * @return array<string, mixed>
     */
    private function evaluateTimeWindow(array $raw): array
    {
        $now = now();
        $enabled = (bool) ($raw['is_enabled'] ?? false);
        $mode = (string) ($raw['mode'] ?? self::MODE_NORMAL);

        // If a scheduled window is active right now by wall-clock time (even if cron is delayed)
        if (!empty($raw['active_schedule']) && is_array($raw['active_schedule'])) {
            $sched = $raw['active_schedule'];
            $sStart = !empty($sched['start_at']) ? Carbon::parse($sched['start_at']) : null;
            $sEnd = !empty($sched['end_at']) ? Carbon::parse($sched['end_at']) : null;

            if ($sStart && $now->greaterThanOrEqualTo($sStart) && ($sEnd === null || $now->lt($sEnd))) {
                $enabled = true;
                $mode = (string) ($sched['mode'] ?? self::MODE_FULL);
                $raw['title'] = $sched['title'] ?? $raw['title'];
                $raw['message'] = $sched['message'] ?? $raw['message'];
                $raw['scheduled_start_at'] = $sched['start_at'];
                $raw['scheduled_end_at'] = $sched['end_at'];
                $raw['estimated_completion_at'] = $sched['end_at'];
            }
        } elseif ($enabled && ($raw['auto_restore'] ?? true) && !empty($raw['scheduled_end_at'])) {
            // Auto-restore immediately once scheduled_end_at passes
            $end = Carbon::parse((string) $raw['scheduled_end_at']);
            if ($now->greaterThanOrEqualTo($end)) {
                $enabled = false;
                $mode = self::MODE_NORMAL;
            }
        }

        if (!$enabled || !in_array($mode, [self::MODE_FULL, self::MODE_READ_ONLY], true)) {
            $enabled = false;
            $mode = self::MODE_NORMAL;
        }

        $raw['enabled'] = $enabled;
        $raw['mode'] = $mode;

        return $raw;
    }

    private function defaultState(): array
    {
        return [
            'enabled'                 => false,
            'is_enabled'              => false,
            'mode'                    => self::MODE_NORMAL,
            'title'                   => 'System Under Maintenance',
            'message'                 => 'We are currently performing scheduled maintenance to improve system performance and reliability.',
            'support_email'           => null,
            'support_phone'           => null,
            'support_url'             => null,
            'logo_url'                => null,
            'primary_color'           => '#4f46e5',
            'timezone'                => 'Asia/Kolkata',
            'scheduled_start_at'      => null,
            'scheduled_end_at'        => null,
            'estimated_completion_at' => null,
            'schedule_state'          => 'none',
            'auto_restore'            => true,
            'active_schedule'         => null,
        ];
    }

    private function getOrCreateSettingRow(?int $companyId = null): MaintenanceSetting
    {
        $row = MaintenanceSetting::query()
            ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId), fn ($q) => $q->whereNull('company_id'))
            ->first();

        if (!$row) {
            $row = MaintenanceSetting::create([
                'company_id'     => $companyId,
                'is_enabled'     => false,
                'mode'           => self::MODE_NORMAL,
                'title'          => 'System Under Maintenance',
                'message'        => 'We are currently performing scheduled maintenance to improve system performance and reliability.',
                'timezone'       => 'Asia/Kolkata',
                'primary_color'  => '#4f46e5',
                'schedule_state' => 'none',
                'auto_restore'   => true,
                'notify_channels'=> ['in_app'],
            ]);
        }

        return $row;
    }

    private function lockSettingRow(?int $companyId = null): MaintenanceSetting
    {
        $row = MaintenanceSetting::query()
            ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId), fn ($q) => $q->whereNull('company_id'))
            ->lockForUpdate()
            ->first();

        if (!$row) {
            return $this->getOrCreateSettingRow($companyId);
        }

        return $row;
    }

    private function recordAudit(
        string $event,
        ?string $previousMode,
        ?string $newMode,
        string $actionPerformed,
        ?User $actor,
        ?Request $request,
        ?int $companyId = null,
        ?Carbon $scheduledStart = null,
        ?Carbon $scheduledEnd = null,
        ?string $reason = null,
        array $metadata = []
    ): void {
        $req = $request ?? (app()->bound('request') ? request() : null);
        $requestId = $req?->header('X-Request-Id') ?: (string) Str::uuid();
        $ip = $req?->ip() ?? '127.0.0.1';

        if (Schema::hasTable('maintenance_audit_logs')) {
            MaintenanceAuditLog::create([
                'company_id'         => $companyId,
                'event'              => $event,
                'previous_mode'      => $previousMode,
                'new_mode'           => $newMode,
                'action_performed'   => $actionPerformed,
                'user_id'            => $actor?->id,
                'user_name'          => $actor?->name ?? 'System',
                'user_email'         => $actor?->email,
                'scheduled_start_at' => $scheduledStart,
                'scheduled_end_at'   => $scheduledEnd,
                'reason'             => $reason ? mb_substr($reason, 0, 500) : null,
                'ip_address'         => $ip,
                'request_id'         => $requestId,
                'metadata'           => empty($metadata) ? null : $metadata,
                'created_at'         => now(),
            ]);
        }

        if (Schema::hasTable('audit_logs')) {
            try {
                AuditLogger::log(
                    module: 'maintenance',
                    action: "maintenance.{$event}",
                    status: $event === 'unauthorized_access_blocked' ? 'denied' : 'success',
                    message: $actionPerformed,
                    resourceType: 'MaintenanceSetting',
                    resourceId: $companyId ?? 'global',
                    previousValues: ['mode' => $previousMode],
                    changedValues: ['mode' => $newMode],
                    reason: $reason,
                    actor: $actor,
                    request: $req
                );
            } catch (\Throwable) {
                // Non-fatal
            }
        }
    }

    private function resolveTimezone(?string $tz): string
    {
        $candidate = trim((string) ($tz ?: 'Asia/Kolkata'));
        return in_array($candidate, timezone_identifiers_list(), true) ? $candidate : 'Asia/Kolkata';
    }

    private function sanitizeText(string $value): string
    {
        return trim(strip_tags($value));
    }

    private function sanitizeUrl(mixed $value): ?string
    {
        if (!is_string($value) || trim($value) === '') {
            return null;
        }
        $clean = trim($value);
        if (str_starts_with($clean, '/')) {
            return $clean;
        }
        if (preg_match('/^https?:\/\//i', $clean)) {
            return filter_var($clean, FILTER_VALIDATE_URL) ? $clean : null;
        }
        return null;
    }
}
