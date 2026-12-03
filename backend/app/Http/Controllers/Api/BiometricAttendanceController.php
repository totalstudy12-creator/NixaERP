<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Attendance;
use App\Models\BiometricDevice;
use App\Models\BiometricScan;
use App\Models\Employee;
use App\Models\EmployeeBiometricEnrollment;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;

class BiometricAttendanceController extends Controller
{
    /**
     * Process biometric attendance scan from hardware terminal.
     * Implements enterprise rules & regulations:
     *   - Strict device-to-employee company & branch tenant isolation (no global slot fallback)
     *   - Client event ID idempotency for reliable offline queue retries
     *   - True offline scan_time evaluation for punch date, late marks, debounce & overtime
     *   - Strict 3-minute duplicate punch prevention (no duplicate rows, no audio beep)
     *   - Intelligent punch IN vs OUT state machine (minimum 5-minute gap)
     *   - Audit trail logging in biometric_scans
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'device_uid'      => 'required|string|exists:biometric_devices,device_uid',
            'scan_time'       => 'nullable|string|max:64',
            'employee_id'     => 'required|integer|min:1', // Sensor slot ID
            'client_event_id' => 'nullable|string|max:128',
        ]);

        $device = $request->attributes->get('biometric_device')
            ?? BiometricDevice::where('device_uid', $validated['device_uid'])->firstOrFail();

        $outcome = $this->processAttendanceScan(
            $device,
            (int) $validated['employee_id'],
            $validated['scan_time'] ?? null,
            $validated['client_event_id'] ?? null
        );

        return response()->json($outcome['payload'], $outcome['status']);
    }

    /**
     * Process a single attendance punch cleanly (shared by live & offline sync endpoints).
     *
     * @return array{status:int, payload:array<string,mixed>}
     */
    public function processAttendanceScan(
        BiometricDevice $device,
        int $slotId,
        ?string $rawScanTime = null,
        ?string $clientEventId = null
    ): array {
        $serverNow = now();
        $effectiveTime = $serverNow->copy();

        if (!empty($rawScanTime) && $rawScanTime !== '1970-01-01T00:00:00' && strtotime($rawScanTime) !== false) {
            $parsed = Carbon::parse($rawScanTime)->timezone(config('app.timezone', 'Asia/Kolkata'));
            // Guard against clocks stuck in 1970 or far in the future (>15m)
            if ($parsed->year >= 2020 && $parsed->lessThanOrEqualTo($serverNow->copy()->addMinutes(15))) {
                $effectiveTime = $parsed;
            }
        }
        $scanTimeStr = $effectiveTime->toDateTimeString();

        $hasClientEventCol = Schema::hasColumn('biometric_scans', 'client_event_id');

        // 0. Idempotency protection for offline replay retries
        if (!empty($clientEventId) && $hasClientEventCol) {
            $prior = BiometricScan::where('biometric_device_id', $device->id)
                ->where('client_event_id', $clientEventId)
                ->with('employee')
                ->first();

            if ($prior) {
                $priorEmp = $prior->employee;
                $priorName = $priorEmp
                    ? trim(($priorEmp->first_name ?? '') . ' ' . ($priorEmp->last_name ?? ''))
                    : 'Employee';

                return [
                    'status' => 200,
                    'payload' => [
                        'match'             => $prior->result !== 'unknown',
                        'success'           => $prior->result === 'success',
                        'punch_type'        => $prior->scan_type,
                        'status'            => 'already_synced',
                        'is_duplicate'      => false,
                        'idempotent_replay' => true,
                        'employee_name'     => $priorName ?: 'Employee',
                        'message'           => 'Scan already synchronized.',
                    ],
                ];
            }
        }

        // 1. Resolve Employee strictly from this device's enrolled slot mapping (no global fallback)
        $enrollment = EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)
            ->where('finger_slot_id', $slotId)
            ->where('status', 'enrolled')
            ->with('employee')
            ->first();

        $employee = $enrollment?->employee;

        if (!$employee) {
            $this->recordScan($device->id, null, $scanTimeStr, 'REJECTED', 'unknown', $clientEventId, null, $hasClientEventCol);

            return [
                'status' => 422,
                'payload' => [
                    'match'        => false,
                    'success'      => false,
                    'is_duplicate' => false,
                    'message'      => "Unrecognized finger (Slot #{$slotId})",
                ],
            ];
        }

        // Strict Company & Branch Isolation
        $companyMismatch = (int) $employee->company_id !== (int) $device->company_id;
        $branchMismatch = $device->branch_id !== null
            && $employee->branch_id !== null
            && (int) $employee->branch_id !== (int) $device->branch_id;

        if ($companyMismatch || $branchMismatch) {
            $this->recordScan(
                $device->id,
                $employee->id,
                $scanTimeStr,
                'REJECTED',
                'tenant_mismatch',
                null,
                json_encode([
                    'device_company_id'   => $device->company_id,
                    'device_branch_id'    => $device->branch_id,
                    'employee_company_id' => $employee->company_id,
                    'employee_branch_id'  => $employee->branch_id,
                ]),
                $hasClientEventCol
            );

            return [
                'status' => 403,
                'payload' => [
                    'match'        => false,
                    'success'      => false,
                    'is_duplicate' => false,
                    'message'      => 'Unauthorized tenant assignment: employee belongs to another company or branch.',
                ],
            ];
        }

        if ($employee->status === 'inactive' || $employee->status === 'terminated') {
            $this->recordScan($device->id, $employee->id, $scanTimeStr, 'REJECTED', 'unknown', $clientEventId, null, $hasClientEventCol);

            return [
                'status' => 422,
                'payload' => [
                    'match'        => false,
                    'success'      => false,
                    'is_duplicate' => false,
                    'message'      => "Employee account is {$employee->status}",
                ],
            ];
        }

        $punchDate = $effectiveTime->toDateString();
        $punchTime = $effectiveTime->format('H:i:s');

        $empName = trim(($employee->first_name ?? '') . ' ' . ($employee->last_name ?? ''));
        if (empty($empName)) {
            $empName = $employee->name ?? "Employee #{$employee->id}";
        }

        $policy = app(\App\Services\AttendancePolicyService::class)->resolveForEmployee($employee);
        $shiftStart     = $policy['shift_start'];
        $shiftEnd       = $policy['shift_end'];
        $graceMins      = $policy['grace_minutes'];
        $halfDayMinutes = $policy['half_day_minutes'];

        $shiftDate = $punchDate;
        $existingAttendance = Attendance::where('employee_id', $employee->id)
            ->whereDate('date', $punchDate)
            ->first();

        // Support overnight shifts and post-midnight check-outs by closing
        // yesterday's still-open check-in before starting a new shift record.
        if (!$existingAttendance) {
            $yesterdayDate = $effectiveTime->copy()->subDay()->toDateString();
            $yesterdayAttendance = Attendance::where('employee_id', $employee->id)
                ->whereDate('date', $yesterdayDate)
                ->first();

            if ($yesterdayAttendance && $yesterdayAttendance->check_in && !$yesterdayAttendance->check_out) {
                $yesterdayIn = Carbon::parse($yesterdayDate . ' ' . $yesterdayAttendance->check_in);
                $hoursSinceYesterdayIn = $yesterdayIn->diffInMinutes($effectiveTime, false) / 60;
                $todayShiftStart = Carbon::parse($punchDate . ' ' . $shiftStart);
                $cutoffHours = $policy['is_overnight'] ? 2 : 3;

                if (
                    $hoursSinceYesterdayIn > 0
                    && $hoursSinceYesterdayIn <= 16
                    && $effectiveTime->lessThan($todayShiftStart->copy()->subHours($cutoffHours))
                ) {
                    $existingAttendance = $yesterdayAttendance;
                    $shiftDate = $yesterdayDate;
                }
            }
        }

        // 2. DUPLICATE DEFENSE (3-minute window relative to scan timestamp)
        $recentScan = BiometricScan::where('biometric_device_id', $device->id)
            ->where('employee_id', $employee->id)
            ->where('result', 'success')
            ->whereBetween('scan_time', [
                $effectiveTime->copy()->subMinutes(3)->toDateTimeString(),
                $effectiveTime->copy()->addMinutes(3)->toDateTimeString(),
            ])
            ->orderBy('id', 'desc')
            ->first();

        if ($recentScan) {
            $lastPunchType = $recentScan->scan_type ?? ($existingAttendance?->check_out ? 'OUT' : 'IN');

            $this->recordScan($device->id, $employee->id, $scanTimeStr, $lastPunchType, 'duplicate', $clientEventId, null, $hasClientEventCol);

            return [
                'status' => 200,
                'payload' => [
                    'match'         => true,
                    'success'       => false, // Marked false so hardware does NOT beep
                    'punch_type'    => $lastPunchType,
                    'status'        => 'duplicate',
                    'is_duplicate'  => true,
                    'employee_name' => $empName,
                    'message'       => "Already recorded {$lastPunchType}. Please wait 3 minutes.",
                    'attendance_id' => $existingAttendance?->id,
                ],
            ];
        }

        // Shift configuration & regulations resolved earlier via AttendancePolicyService.

        // 3. INTELLIGENT PUNCH IN / OUT STATE MACHINE
        if (!$existingAttendance || empty($existingAttendance->check_in)) {
            $shiftStartTimeWithGrace = Carbon::parse($punchDate . ' ' . $shiftStart)->addMinutes($graceMins);
            $isLate = $effectiveTime->greaterThan($shiftStartTimeWithGrace);

            $status = $isLate ? 'late' : 'present';
            $notes = $isLate
                ? 'Late by ' . $effectiveTime->diffInMinutes(Carbon::parse($punchDate . ' ' . $shiftStart), true) . " mins (Shift: {$shiftStart})"
                : "On time check-in (Shift: {$shiftStart})";

            $attendanceData = [
                'check_in' => $punchTime,
                'status'   => $status,
                'shift'    => "{$shiftStart} - {$shiftEnd}",
                'notes'    => $notes,
                'device'   => $device->name,
                'location' => $device->branch?->name ?? 'Office',
            ];

            if ($existingAttendance) {
                $existingAttendance->update($attendanceData);
                $attendance = $existingAttendance;
            } else {
                $attendance = Attendance::create(array_merge([
                    'employee_id' => $employee->id,
                    'date'        => $punchDate,
                ], $attendanceData));
            }
            $punchType = 'IN';
        } else {
            $checkInDateTime = Carbon::parse($shiftDate . ' ' . $existingAttendance->check_in);

            // Prevent Check-OUT earlier than Check-IN (e.g. out-of-order offline batch)
            if ($effectiveTime->lessThan($checkInDateTime)) {
                return [
                    'status' => 200,
                    'payload' => [
                        'match'         => true,
                        'success'       => false,
                        'punch_type'    => 'IN',
                        'status'        => 'out_of_order_ignored',
                        'is_duplicate'  => true,
                        'employee_name' => $empName,
                        'message'       => 'Earlier punch ignored because a later Check-IN already exists.',
                        'attendance_id' => $existingAttendance->id,
                    ],
                ];
            }

            $workingMinutes = (int) $checkInDateTime->diffInMinutes($effectiveTime, true);
            if ($workingMinutes < 5) {
                return [
                    'status' => 200,
                    'payload' => [
                        'match'         => true,
                        'success'       => false, // Mispunch protection -> no beep
                        'punch_type'    => 'IN',
                        'status'        => 'mispunch_prevented',
                        'is_duplicate'  => true,
                        'employee_name' => $empName,
                        'message'       => 'Check-IN already recorded. Minimum 5 mins required before Check-OUT.',
                        'attendance_id' => $existingAttendance->id,
                    ],
                ];
            }

            $hours = intdiv($workingMinutes, 60);
            $mins  = $workingMinutes % 60;
            $durationStr = sprintf('%dh %02dm', $hours, $mins);

            $overtimeMinutes = 0;
            $shiftWindow = \App\Services\AttendancePolicyService::shiftWindowForDate($shiftDate, $shiftStart, $shiftEnd);
            if ($effectiveTime->greaterThan($shiftWindow['end'])) {
                $overtimeMinutes = (int) $shiftWindow['end']->diffInMinutes($effectiveTime, true);
            }

            $status = $existingAttendance->status;
            if ($workingMinutes < $halfDayMinutes) {
                $status = 'half_day';
            } elseif ($status === 'late') {
                $status = 'late';
            } else {
                $status = 'present';
            }

            $existingAttendance->update([
                'check_out' => $punchTime,
                'status'    => $status,
                'overtime'  => $overtimeMinutes,
                'device'    => $device->name,
                'notes'     => "Duration: {$durationStr}" . ($overtimeMinutes > 0 ? " | OT: {$overtimeMinutes}m" : ''),
            ]);

            $punchType = 'OUT';
            $attendance = $existingAttendance;
        }

        // 4. Audit scan + update slot verification timestamp
        $this->recordScan($device->id, $employee->id, $scanTimeStr, $punchType, 'success', $clientEventId, null, $hasClientEventCol);
        try {
            $enrollment->update(['last_verified_at' => $effectiveTime]);
        } catch (\Throwable) {
        }

        return [
            'status' => 200,
            'payload' => [
                'match'         => true,
                'success'       => true, // Tells hardware: PUNCH SUCCESSFUL -> DOUBLE BEEP!
                'punch_type'    => $punchType,
                'status'        => $attendance->status ?? 'recorded',
                'is_duplicate'  => false,
                'employee_name' => $empName,
                'message'       => "Punch {$punchType} recorded successfully.",
                'attendance_id' => $attendance->id ?? null,
            ],
        ];
    }

    /**
     * Persist a biometric_scans audit record safely across schema revisions.
     */
    private function recordScan(
        int $deviceId,
        ?int $employeeId,
        string $scanTimeStr,
        string $scanType,
        string $result,
        ?string $clientEventId,
        ?string $rawData,
        bool $includeClientEventCol
    ): void {
        try {
            $data = [
                'biometric_device_id' => $deviceId,
                'employee_id'         => $employeeId,
                'scan_time'           => $scanTimeStr,
                'scan_type'           => $scanType,
                'result'              => $result,
            ];
            if ($rawData !== null) {
                $data['raw_data'] = $rawData;
            }
            if ($includeClientEventCol && $clientEventId !== null) {
                $data['client_event_id'] = $clientEventId;
            }
            BiometricScan::create($data);
        } catch (\Throwable) {
        }
    }
}