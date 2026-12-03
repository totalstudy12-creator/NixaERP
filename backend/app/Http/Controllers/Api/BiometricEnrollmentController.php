<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BiometricDevice;
use App\Models\Employee;
use App\Models\EmployeeBiometricEnrollment;
use App\Services\BiometricCommandService;
use App\Services\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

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
        TenantContext::authorize($device);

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
        TenantContext::authorize($device);

        $maxCap = (int) ($device->sensor_capacity ?? 1000);
        $validated = $request->validate([
            'employee_id'  => 'required|exists:employees,id',
            'finger_label' => 'nullable|string|max:50',
            'slot_id'      => "nullable|integer|min:1|max:{$maxCap}",
        ]);

        $employee = Employee::findOrFail($validated['employee_id']);
        TenantContext::authorize($employee);

        if ((int) $employee->company_id !== (int) $device->company_id) {
            return response()->json([
                'message' => 'Cannot enroll an employee belonging to a different company on this biometric device.',
            ], 422);
        }

        if ($device->branch_id !== null && $employee->branch_id !== null && (int) $employee->branch_id !== (int) $device->branch_id) {
            return response()->json([
                'message' => 'Cannot enroll an employee belonging to a different branch on this branch-bound biometric device.',
            ], 422);
        }

        $fingerLabel = $validated['finger_label'] ?? 'Right Thumb';

        $result = DB::transaction(function () use ($device, $employee, $validated, $fingerLabel, $maxCap) {
            $lockedDevice = BiometricDevice::where('id', $device->id)->lockForUpdate()->firstOrFail();

            $slotId = $validated['slot_id'] ?? null;
            if ($slotId !== null) {
                $occupiedByOther = EmployeeBiometricEnrollment::where('biometric_device_id', $lockedDevice->id)
                    ->where('finger_slot_id', $slotId)
                    ->where('employee_id', '!=', $employee->id)
                    ->exists();
                if ($occupiedByOther) {
                    return ['error' => "Fingerprint slot #{$slotId} is already assigned to another employee on this device."];
                }
            } else {
                $occupiedMap = array_flip(
                    EmployeeBiometricEnrollment::where('biometric_device_id', $lockedDevice->id)
                        ->pluck('finger_slot_id')
                        ->all()
                );

                for ($i = 1; $i <= $maxCap; $i++) {
                    if (!isset($occupiedMap[$i])) {
                        $slotId = $i;
                        break;
                    }
                }
            }

            if (!$slotId) {
                return ['error' => 'Sensor storage is full. Cannot allocate slot.'];
            }

            $lockedDevice->update([
                'enrollment_status'      => 'pending',
                'enrollment_employee_id' => $employee->id,
            ]);

            $command = $this->commandService->createCommand(
                $lockedDevice,
                'enroll_fingerprint',
                [
                    'employee_id'   => $employee->id,
                    'employee_name' => trim("{$employee->first_name} {$employee->last_name}"),
                    'slot_id'       => $slotId,
                    'finger_label'  => $fingerLabel,
                ],
                Auth::user(),
                10
            );

            return [
                'command' => $command,
                'slot_id' => $slotId,
            ];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], 422);
        }

        $command = $result['command'];
        $slotId = $result['slot_id'];

        return response()->json([
            'message'      => "Enrollment command dispatched for {$employee->first_name} {$employee->last_name} at slot #{$slotId}.",
            'command_id'   => $command->uuid,
            'command_uuid' => $command->uuid,
            'slot_id'      => $slotId,
            'finger_label' => $fingerLabel,
            'status'       => 'pending',
        ]);
    }

    /**
     * Remotely delete an employee's fingerprint from the physical sensor.
     */
    public function destroy(Request $request, BiometricDevice $device, $enrollmentId)
    {
        TenantContext::authorize($device);

        $enrollment = EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)
            ->findOrFail($enrollmentId);

        $slotId = $enrollment->finger_slot_id;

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

        $enrollment->update(['status' => 'pending_deletion']);

        return response()->json([
            'message'      => "Deletion command queued for slot #{$slotId}.",
            'command_id'   => $command->uuid,
            'command_uuid' => $command->uuid,
            'slot_id'      => $slotId,
            'status'       => 'pending',
        ]);
    }

    /**
     * Replace/re-enroll an existing fingerprint registration.
     */
    public function replace(Request $request, BiometricDevice $device, $enrollmentId)
    {
        TenantContext::authorize($device);

        $enrollment = EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)
            ->findOrFail($enrollmentId);

        $employee = $enrollment->employee;
        if (!$employee) {
            return response()->json([
                'message' => 'Cannot re-enroll because the associated employee record no longer exists.',
            ], 422);
        }
        TenantContext::authorize($employee);

        $command = $this->commandService->createCommand(
            $device,
            'enroll_fingerprint',
            [
                'employee_id'   => $employee->id,
                'employee_name' => trim("{$employee->first_name} {$employee->last_name}"),
                'slot_id'       => $enrollment->finger_slot_id,
                'finger_label'  => $enrollment->finger_label,
                'is_replace'    => true,
            ],
            Auth::user(),
            10
        );

        return response()->json([
            'message'      => "Re-enrollment command dispatched for slot #{$enrollment->finger_slot_id}.",
            'command_id'   => $command->uuid,
            'command_uuid' => $command->uuid,
            'slot_id'      => $enrollment->finger_slot_id,
            'finger_label' => $enrollment->finger_label,
            'status'       => 'pending',
        ]);
    }
}
