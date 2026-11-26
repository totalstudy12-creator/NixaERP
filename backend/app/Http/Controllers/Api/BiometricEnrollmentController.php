<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BiometricDevice;
use App\Models\Employee;
use App\Models\EmployeeBiometricEnrollment;
use App\Services\BiometricCommandService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class BiometricEnrollmentController extends Controller
{
    protected BiometricCommandService $commandService;

    public function __construct(BiometricCommandService $commandService)
    {
        $this->commandService = $commandService;
    }

    /**
     * List all enrolled employee fingerprints for a biometric device.
     */
    public function index(Request $request, BiometricDevice $device)
    {
        $enrollments = EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)
            ->with(['employee:id,first_name,last_name,employee_code,department_id', 'employee.department:id,name'])
            ->orderBy('finger_slot_id', 'asc')
            ->get();

        return response()->json([
            'device_id'       => $device->id,
            'device_name'     => $device->name,
            'sensor_capacity' => $device->sensor_capacity ?? 1000,
            'enrolled_count'  => $enrollments->count(),
            'enrollments'     => $enrollments->map(function ($enr) {
                return [
                    'id'               => $enr->id,
                    'finger_slot_id'   => $enr->finger_slot_id,
                    'finger_label'     => $enr->finger_label,
                    'status'           => $enr->status,
                    'enrolled_at'      => $enr->enrolled_at?->toIso8601String(),
                    'last_verified_at' => $enr->last_verified_at?->toIso8601String(),
                    'employee_id'      => $enr->employee_id,
                    'employee_name'    => $enr->employee ? "{$enr->employee->first_name} {$enr->employee->last_name}" : 'Unknown',
                    'employee_code'    => $enr->employee?->employee_code ?? '—',
                    'department'       => $enr->employee?->department?->name ?? '—',
                ];
            }),
        ]);
    }

    /**
     * Start live fingerprint enrollment for an employee on the physical sensor.
     */
    public function enroll(Request $request, BiometricDevice $device)
    {
        $validated = $request->validate([
            'employee_id'  => 'required|exists:employees,id',
            'finger_label' => 'nullable|string|max:50',
            'slot_id'      => 'nullable|integer|min:1|max:1000',
        ]);

        $employee = Employee::findOrFail($validated['employee_id']);
        $fingerLabel = $validated['finger_label'] ?? 'Right Thumb';

        // Find next free slot in sensor if not explicitly specified
        $slotId = $validated['slot_id'] ?? null;
        if (!$slotId) {
            $occupiedSlots = EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)
                ->pluck('finger_slot_id')
                ->toArray();

            $maxCapacity = $device->sensor_capacity ?? 1000;
            for ($i = 1; $i <= $maxCapacity; $i++) {
                if (!in_array($i, $occupiedSlots, true)) {
                    $slotId = $i;
                    break;
                }
            }
        }

        if (!$slotId) {
            return response()->json(['message' => 'Sensor storage is full. Cannot allocate slot.'], 422);
        }

        // Set device pending enrollment flags (for legacy polling compatibility)
        $device->update([
            'enrollment_status'      => 'pending',
            'enrollment_employee_id' => $employee->id,
        ]);

        // Queue secure remote enrollment command
        $command = $this->commandService->createCommand(
            $device,
            'enroll_fingerprint',
            [
                'employee_id'   => $employee->id,
                'employee_name' => "{$employee->first_name} {$employee->last_name}",
                'slot_id'       => $slotId,
                'finger_label'  => $fingerLabel,
            ],
            Auth::user(),
            10
        );

        return response()->json([
            'message'        => "Enrollment command dispatched for {$employee->first_name} {$employee->last_name} at slot #{$slotId}.",
            'command_id'     => $command->uuid,
            'slot_id'        => $slotId,
            'finger_label'   => $fingerLabel,
            'status'         => 'pending',
        ]);
    }

    /**
     * Remotely delete an employee's fingerprint from the physical sensor.
     */
    public function destroy(Request $request, BiometricDevice $device, $enrollmentId)
    {
        $enrollment = EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)
            ->findOrFail($enrollmentId);

        $slotId = $enrollment->finger_slot_id;

        // Queue command to delete template from sensor
        $command = $this->commandService->createCommand(
            $device,
            'delete_fingerprint',
            [
                'slot_id'       => $slotId,
                'employee_id'   => $enrollment->employee_id,
                'enrollment_id' => $enrollment->id,
            ],
            Auth::user(),
            10
        );

        // Mark enrollment as pending deletion
        $enrollment->update(['status' => 'pending_deletion']);

        return response()->json([
            'message'    => "Deletion command queued for slot #{$slotId}.",
            'command_id' => $command->uuid,
            'status'     => 'pending',
        ]);
    }

    /**
     * Replace/re-enroll an existing fingerprint registration.
     */
    public function replace(Request $request, BiometricDevice $device, $enrollmentId)
    {
        $enrollment = EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)
            ->findOrFail($enrollmentId);

        $employee = $enrollment->employee;

        $command = $this->commandService->createCommand(
            $device,
            'enroll_fingerprint',
            [
                'employee_id'   => $employee->id,
                'employee_name' => "{$employee->first_name} {$employee->last_name}",
                'slot_id'       => $enrollment->finger_slot_id,
                'finger_label'  => $enrollment->finger_label,
                'is_replace'    => true,
            ],
            Auth::user(),
            10
        );

        return response()->json([
            'message'    => "Re-enrollment command dispatched for slot #{$enrollment->finger_slot_id}.",
            'command_id' => $command->uuid,
            'slot_id'    => $enrollment->finger_slot_id,
        ]);
    }
}
