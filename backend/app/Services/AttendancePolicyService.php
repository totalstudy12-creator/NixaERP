<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\Setting;
use Carbon\Carbon;
use Illuminate\Support\Facades\Schema;

/**
 * Single source of truth for employee shift schedules, grace periods,
 * half-day thresholds, working hours, and overnight duration math.
 *
 * Precedence order:
 *  1. Employee-level override columns (`shift_start_time`, `shift_end_time`, `grace_period_minutes`)
 *  2. Company/global `settings` table keys
 *  3. Production defaults matching biometric enforcement (`09:30:00` - `18:30:00`, 15m grace, 4.0h half-day)
 */
class AttendancePolicyService
{
    public const DEFAULT_SHIFT_START = '09:30:00';
    public const DEFAULT_SHIFT_END = '18:30:00';
    public const DEFAULT_GRACE_MINUTES = 15;
    public const DEFAULT_HALF_DAY_HOURS = 4.0;

    /**
     * Resolve effective shift and attendance policy values for an employee.
     *
     * @return array{
     *   shift_start: string,
     *   shift_end: string,
     *   is_overnight: bool,
     *   grace_minutes: int,
     *   half_day_hours: float,
     *   half_day_minutes: int,
     *   working_hours_per_day: float
     * }
     */
    public function resolveForEmployee(?Employee $employee = null): array
    {
        $companyId = $employee?->company_id ? (int) $employee->company_id : null;

        $rawStart = ($employee && !empty($employee->shift_start_time))
            ? $employee->shift_start_time
            : $this->getSetting('default_shift_start', self::DEFAULT_SHIFT_START, $companyId);

        $rawEnd = ($employee && !empty($employee->shift_end_time))
            ? $employee->shift_end_time
            : $this->getSetting('default_shift_end', self::DEFAULT_SHIFT_END, $companyId);

        $shiftStart = self::normalizeTime((string) $rawStart) ?? self::DEFAULT_SHIFT_START;
        $shiftEnd = self::normalizeTime((string) $rawEnd) ?? self::DEFAULT_SHIFT_END;

        $graceMinutes = ($employee && $employee->grace_period_minutes !== null)
            ? max(0, (int) $employee->grace_period_minutes)
            : max(0, (int) $this->getSetting('grace_period_minutes', self::DEFAULT_GRACE_MINUTES, $companyId));

        $halfDayHours = max(0.5, (float) $this->getSetting('half_day_hours', self::DEFAULT_HALF_DAY_HOURS, $companyId));
        $halfDayMinutes = (int) round($halfDayHours * 60);

        $configuredDailyHours = $this->getSetting('working_hours_per_day', null, $companyId);
        if ($configuredDailyHours !== null && (float) $configuredDailyHours > 0) {
            $workingHoursPerDay = (float) $configuredDailyHours;
        } else {
            $shiftMinutes = $this->calculateDurationMinutes('2000-01-01', $shiftStart, $shiftEnd) ?? 540;
            $workingHoursPerDay = $shiftMinutes > 0 ? round($shiftMinutes / 60, 4) : 9.0;
        }

        return [
            'shift_start' => $shiftStart,
            'shift_end' => $shiftEnd,
            'is_overnight' => self::isOvernightShift($shiftStart, $shiftEnd),
            'grace_minutes' => $graceMinutes,
            'half_day_hours' => $halfDayHours,
            'half_day_minutes' => $halfDayMinutes,
            'working_hours_per_day' => $workingHoursPerDay,
        ];
    }

    /**
     * Normalize `H:i` or `H:i:s` time strings to `H:i:s`.
     */
    public static function normalizeTime(?string $time): ?string
    {
        if ($time === null) {
            return null;
        }

        $trimmed = trim($time);
        if ($trimmed === '') {
            return null;
        }

        if (preg_match('/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/', $trimmed, $m)) {
            $h = (int) $m[1];
            $i = (int) $m[2];
            $s = isset($m[3]) ? (int) $m[3] : 0;
            if ($h >= 0 && $h <= 23 && $i >= 0 && $i <= 59 && $s >= 0 && $s <= 59) {
                return sprintf('%02d:%02d:%02d', $h, $i, $s);
            }
        }

        return null;
    }

    /**
     * Determine whether a shift wraps across midnight.
     */
    public static function isOvernightShift(string $shiftStart, string $shiftEnd): bool
    {
        $start = self::normalizeTime($shiftStart) ?? self::DEFAULT_SHIFT_START;
        $end = self::normalizeTime($shiftEnd) ?? self::DEFAULT_SHIFT_END;

        return $end <= $start;
    }

    /**
     * Build start and end Carbon instances for a shift starting on `$shiftDate`.
     * Automatically advances `$end` by 1 day for overnight shifts.
     *
     * @return array{start: Carbon, end: Carbon}
     */
    public static function shiftWindowForDate(string $shiftDate, string $shiftStart, string $shiftEnd): array
    {
        $startNorm = self::normalizeTime($shiftStart) ?? self::DEFAULT_SHIFT_START;
        $endNorm = self::normalizeTime($shiftEnd) ?? self::DEFAULT_SHIFT_END;

        $start = Carbon::parse($shiftDate . ' ' . $startNorm);
        $end = Carbon::parse($shiftDate . ' ' . $endNorm);

        if ($end->lessThanOrEqualTo($start)) {
            $end->addDay();
        }

        return ['start' => $start, 'end' => $end];
    }

    /**
     * Calculate total duration in whole minutes between check-in and check-out on a shift date.
     * Supports both `H:i` and `H:i:s` formats as well as overnight check-outs.
     */
    public static function calculateDurationMinutes(string $date, ?string $checkIn, ?string $checkOut): ?int
    {
        $inNorm = self::normalizeTime($checkIn);
        $outNorm = self::normalizeTime($checkOut);

        if ($inNorm === null || $outNorm === null) {
            return null;
        }

        try {
            $in = Carbon::parse($date . ' ' . $inNorm);
            $out = Carbon::parse($date . ' ' . $outNorm);
            if ($out->lessThan($in)) {
                $out->addDay();
            }

            return (int) $in->diffInMinutes($out, true);
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * Calculate duration in seconds between check-in and check-out (including overnight shifts).
     */
    public static function calculateDurationSeconds(string $date, ?string $checkIn, ?string $checkOut): int
    {
        $inNorm = self::normalizeTime($checkIn);
        $outNorm = self::normalizeTime($checkOut);

        if ($inNorm === null || $outNorm === null) {
            return 0;
        }

        try {
            $in = Carbon::parse($date . ' ' . $inNorm);
            $out = Carbon::parse($date . ' ' . $outNorm);
            if ($out->lessThan($in)) {
                $out->addDay();
            }

            return max(0, (int) $in->diffInSeconds($out, false));
        } catch (\Throwable) {
            return 0;
        }
    }

    /**
     * Format total minutes as `HH:MM`.
     */
    public static function formatDurationHHMM(int $totalMinutes): string
    {
        $safeMinutes = max(0, $totalMinutes);
        $hours = intdiv($safeMinutes, 60);
        $minutes = $safeMinutes % 60;

        return sprintf('%02d:%02d', $hours, $minutes);
    }

    /**
     * Read a policy value from the `settings` table (company-scoped first, then global).
     */
    public function getSetting(string $key, mixed $default = null, ?int $companyId = null): mixed
    {
        try {
            if (!Schema::hasTable('settings')) {
                return $default;
            }

            $query = Setting::where('key', $key);

            if ($companyId !== null) {
                $query->where(function ($q) use ($companyId) {
                    $q->where(function ($sub) use ($companyId) {
                        $sub->where('scope', 'company')->where('scope_id', $companyId);
                    })->orWhereNull('scope_id');
                })->orderByRaw('CASE WHEN scope_id IS NOT NULL THEN 0 ELSE 1 END');
            } else {
                $query->orderByRaw('CASE WHEN scope_id IS NULL THEN 0 ELSE 1 END');
            }

            $setting = $query->first();
            if ($setting && $setting->value !== null && $setting->value !== '') {
                return $setting->value;
            }
        } catch (\Throwable) {
            return $default;
        }

        return $default;
    }
}
