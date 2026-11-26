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

class BiometricAttendanceController extends Controller
{
    /**
     * Process biometric attendance scan from hardware terminal.
     * Implements enterprise rules & regulations:
     *   - Shift schedule & grace period late-mark evaluation
     *   - Strict 3-minute duplicate punch prevention (no duplicate rows, no audio beep)
     *   - Intelligent punch IN vs OUT state machine (minimum 5-minute gap)
     *   - Automated working hours, half-day, and overtime calculations
     *   - Audit trail logging in biometric_scans
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'device_uid'   => 'required|string|exists:biometric_devices,device_uid',
            'scan_time'    => 'nullable|string',
            'employee_id'  => 'required|integer', // Sensor slot ID or Employee ID
        ]);

        $now = now();
        $rawScanTime = $validated['scan_time'] ?? null;
        $scanTime = (!empty($rawScanTime) && $rawScanTime !== '1970-01-01T00:00:00' && strtotime($rawScanTime) !== false)
            ? Carbon::parse($rawScanTime)->toDateTimeString()
            : $now->toDateTimeString();

        $device = $request->attributes->get('biometric_device')
            ?? BiometricDevice::where('device_uid', $validated['device_uid'])->firstOrFail();
        $slotId = (int) $validated['employee_id'];

        // 1. Resolve Employee: check slot mapping in employee_biometric_enrollments first
        $enrollment = EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)
            ->where('finger_slot_id', $slotId)
            ->where('status', 'enrolled')
            ->with('employee')
            ->first();

        $employee = $enrollment?->employee ?? Employee::find($slotId);

        if (!$employee || $employee->status === 'inactive' || $employee->status === 'terminated') {
            // Unrecognized or inactive employee -> WRONG PUNCH (no beep)
            try {
                BiometricScan::create([
                    'biometric_device_id' => $device->id,
                    'employee_id'         => $employee?->id,
                    'scan_time'           => $scanTime,
                    'scan_type'           => 'REJECTED',
                    'result'              => 'unknown',
                ]);
            } catch (\Exception $e) {}

            return response()->json([
                'match'        => false,
                'success'      => false,
                'is_duplicate' => false,
                'message'      => $employee ? "Employee account is {$employee->status}" : "Unrecognized finger (Slot #{$slotId})",
            ], 422);
        }

        $now = now();
        $today = $now->toDateString();
        $currentTime = $now->format('H:i:s');

        $empName = trim(($employee->first_name ?? '') . ' ' . ($employee->last_name ?? ''));
        if (empty($empName)) {
            $empName = $employee->name ?? "Employee #{$employee->id}";
        }

        $existingAttendance = Attendance::where('employee_id', $employee->id)
            ->whereDate('date', $today)
            ->first();

        // 2. DUPLICATE DEFENSE (3-minute debounce window)
        // Check if employee scanned within the last 3 minutes (180 seconds)
        $recentScan = BiometricScan::where('biometric_device_id', $device->id)
            ->where('employee_id', $employee->id)
            ->where('scan_time', '>=', $now->copy()->subMinutes(3))
            ->orderBy('id', 'desc')
            ->first();

        if ($recentScan) {
            $lastPunchType = $recentScan->scan_type ?? ($existingAttendance?->check_out ? 'OUT' : 'IN');

            // Log duplicate attempt for audit visibility without altering attendance row
            try {
                BiometricScan::create([
                    'biometric_device_id' => $device->id,
                    'employee_id'         => $employee->id,
                    'scan_time'           => $scanTime,
                    'scan_type'           => $lastPunchType,
                    'result'              => 'duplicate',
                ]);
            } catch (\Exception $e) {}

            return response()->json([
                'match'         => true,
                'success'       => false, // Marked false so hardware does NOT beep
                'punch_type'    => $lastPunchType,
                'status'        => 'duplicate',
                'is_duplicate'  => true,
                'employee_name' => $empName,
                'message'       => "Already recorded {$lastPunchType}. Please wait 3 minutes.",
                'attendance_id' => $existingAttendance?->id,
            ]);
        }

        // Shift configuration & regulations
        $shiftStart = $employee->shift_start_time ?? '09:30:00';
        $shiftEnd   = $employee->shift_end_time ?? '18:30:00';
        $graceMins  = (int) ($employee->grace_period_minutes ?? 15);

        // 3. INTELLIGENT PUNCH IN / OUT STATE MACHINE
        if (!$existingAttendance || empty($existingAttendance->check_in)) {
            // ==================== PUNCH IN ====================
            $shiftStartTimeWithGrace = Carbon::parse($today . ' ' . $shiftStart)->addMinutes($graceMins);
            $isLate = $now->greaterThan($shiftStartTimeWithGrace);

            $status = $isLate ? 'late' : 'present';
            $notes = $isLate
                ? "Late by " . $now->diffInMinutes(Carbon::parse($today . ' ' . $shiftStart)) . " mins (Shift: {$shiftStart})"
                : "On time check-in (Shift: {$shiftStart})";

            $attendanceData = [
                'company_id' => $device->company_id ?? $employee->company_id,
                'branch_id'  => $device->branch_id ?? $employee->branch_id,
                'check_in'   => $currentTime,
                'status'     => $status,
                'shift'      => "{$shiftStart} - {$shiftEnd}",
                'notes'      => $notes,
                'device'     => $device->name,
                'location'   => $device->branch?->name ?? 'Office',
            ];

            if ($existingAttendance) {
                $existingAttendance->update($attendanceData);
                $attendance = $existingAttendance;
            } else {
                $attendance = Attendance::create(array_merge([
                    'employee_id' => $employee->id,
                    'date'        => $today,
                ], $attendanceData));
            }
            $punchType = 'IN';
        } else {
            // ==================== PUNCH OUT ====================
            // Protect against immediate check out (< 5 minutes from check_in)
            $checkInDateTime = Carbon::parse($today . ' ' . $existingAttendance->check_in);
            $elapsedMinutes = (int) $checkInDateTime->diffInMinutes($now, true);
            if ($elapsedMinutes < 5) {
                return response()->json([
                    'match'         => true,
                    'success'       => false, // Mispunch protection -> no beep
                    'punch_type'    => 'IN',
                    'status'        => 'mispunch_prevented',
                    'is_duplicate'  => true,
                    'employee_name' => $empName,
                    'message'       => 'Check-IN already recorded. Minimum 5 mins required before Check-OUT.',
                    'attendance_id' => $existingAttendance->id,
                ]);
            }

            // Calculate total working minutes
            $workingMinutes = (int) $checkInDateTime->diffInMinutes($now, true);
            $hours = floor($workingMinutes / 60);
            $mins  = $workingMinutes % 60;
            $durationStr = sprintf('%dh %02dm', $hours, $mins);

            // Overtime & Half-day regulation rules
            $overtimeMinutes = 0;
            $shiftEndTime = Carbon::parse($today . ' ' . $shiftEnd);
            if ($now->greaterThan($shiftEndTime)) {
                $overtimeMinutes = (int) $shiftEndTime->diffInMinutes($now, true);
            }

            // If worked less than 4 hours (240 mins), mark half_day
            $status = $existingAttendance->status;
            if ($workingMinutes < 240) {
                $status = 'half_day';
            } elseif ($status === 'late') {
                $status = 'late';
            } else {
                $status = 'present';
            }

            $existingAttendance->update([
                'check_out' => $currentTime,
                'status'    => $status,
                'overtime'  => $overtimeMinutes,
                'device'    => $device->name,
                'notes'     => "Duration: {$durationStr}" . ($overtimeMinutes > 0 ? " | OT: {$overtimeMinutes}m" : ""),
            ]);

            $punchType = 'OUT';
            $attendance = $existingAttendance;
        }

        // 4. Log successful biometric scan in audit trail
        try {
            BiometricScan::create([
                'biometric_device_id' => $device->id,
                'employee_id'         => $employee->id,
                'scan_time'           => $scanTime,
                'scan_type'           => $punchType,
                'result'              => 'success',
            ]);
        } catch (\Exception $e) {}

        return response()->json([
            'match'         => true,
            'success'       => true, // Tells hardware: PUNCH SUCCESSFUL -> DOUBLE BEEP!
            'punch_type'    => $punchType,
            'status'        => $attendance->status ?? 'recorded',
            'is_duplicate'  => false,
            'employee_name' => $empName,
            'message'       => "Punch {$punchType} recorded successfully.",
            'attendance_id' => $attendance->id ?? null,
        ]);
    }
}