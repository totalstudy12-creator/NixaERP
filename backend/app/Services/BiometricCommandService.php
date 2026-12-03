<?php

namespace App\Services;

use App\Models\BiometricCommand;
use App\Models\BiometricDevice;
use App\Models\Employee;
use App\Models\EmployeeBiometricEnrollment;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class BiometricCommandService
{
    /**
     * Create and queue a new remote command for an ESP32 device.
     */
    public function createCommand(
        BiometricDevice $device,
        string $type,
        ?array $payload = null,
        ?User $user = null,
        int $expiryMinutes = 15
    ): BiometricCommand {
        // Expire any stale pending commands for this device
        BiometricCommand::where('biometric_device_id', $device->id)
            ->where('status', 'pending')
            ->where('expires_at', '<', now())
            ->update([
                'status'        => 'expired',
                'error_details' => 'Command expired before device delivery.',
            ]);

        // Duplicate prevention: if an identical pending command already exists, cancel it first
        BiometricCommand::where('biometric_device_id', $device->id)
            ->where('command_type', $type)
            ->whereIn('status', ['pending', 'delivered'])
            ->update([
                'status'        => 'cancelled',
                'error_details' => 'Superseded by newer command.',
            ]);

        return BiometricCommand::create([
            'biometric_device_id' => $device->id,
            'user_id'             => $user?->id,
            'command_type'        => $type,
            'payload'             => $payload,
            'status'              => 'pending',
            'expires_at'          => now()->addMinutes($expiryMinutes),
        ]);
    }

    /**
     * Retrieve pending commands for an authenticated ESP32 device and mark as delivered.
     */
    public function getPendingCommandsForDevice(BiometricDevice $device): array
    {
        return DB::transaction(function () use ($device) {
            // Auto-expire outdated commands
            BiometricCommand::where('biometric_device_id', $device->id)
                ->whereIn('status', ['pending', 'delivered'])
                ->where('expires_at', '<', now())
                ->update([
                    'status'        => 'expired',
                    'error_details' => 'Command expired before execution.',
                ]);

            $commands = BiometricCommand::where('biometric_device_id', $device->id)
                ->where('status', 'pending')
                ->where(function ($q) {
                    $q->whereNull('expires_at')->orWhere('expires_at', '>', now());
                })
                ->orderBy('id', 'asc')
                ->lockForUpdate()
                ->get();

            if ($commands->isEmpty()) {
                return [];
            }

            $now = now();
            BiometricCommand::whereIn('id', $commands->pluck('id'))
                ->update([
                    'status'        => 'delivered',
                    'device_ack_at' => $now,
                ]);

            return $commands->map(function ($cmd) {
                return [
                    'command_id'   => $cmd->uuid,
                    'command_type' => $cmd->command_type,
                    'payload'      => $cmd->payload ?? (object)[],
                    'created_at'   => $cmd->created_at?->toIso8601String(),
                    'expires_at'   => $cmd->expires_at?->toIso8601String(),
                ];
            })->all();
        });
    }

    /**
     * Acknowledge command progress or final completion from the ESP32.
     */
    public function acknowledgeCommand(
        BiometricDevice $device,
        string $uuid,
        string $status,
        ?array $result = null,
        ?string $error = null
    ): ?BiometricCommand {
        return DB::transaction(function () use ($device, $uuid, $status, $result, $error) {
            $command = BiometricCommand::where('uuid', $uuid)
                ->where('biometric_device_id', $device->id)
                ->lockForUpdate()
                ->first();

            if (!$command) {
                Log::warning("BiometricCommand [{$uuid}] not found for device [{$device->device_uid}]");
                return null;
            }

            $validStatuses = ['accepted', 'running', 'completed', 'failed', 'cancelled'];
            if (!in_array($status, $validStatuses, true)) {
                $reportedStatus = $status;
                $status = 'failed';
                $error = "Invalid status reported by device: {$reportedStatus}";
            }

            $updateData = [
                'status'        => $status,
                'device_ack_at' => now(),
            ];

            if ($result !== null) {
                $updateData['execution_result'] = $result;
            }

            if ($error !== null) {
                $updateData['error_details'] = $error;
            }

            if (in_array($status, ['completed', 'failed', 'cancelled'], true)) {
                $updateData['completed_at'] = now();
            }

            $command->update($updateData);

            // Side-effects on device state based on command type and outcome
            if ($status === 'completed') {
                if ($command->command_type === 'restart') {
                    $device->increment('restart_count');
                    $device->update([
                        'last_restart_reason' => $result['reason'] ?? 'Remote restart from admin',
                    ]);
                } elseif ($command->command_type === 'ota_update' && !empty($result['firmware_version'])) {
                    $device->update([
                        'firmware_version' => $result['firmware_version'],
                    ]);
                } elseif ($command->command_type === 'enroll_fingerprint') {
                    $slotId = $result['slot_id'] ?? ($command->payload['slot_id'] ?? null);
                    $employeeId = $command->payload['employee_id'] ?? null;
                    $fingerLabel = $command->payload['finger_label'] ?? 'Right Thumb';

                    if ($slotId && $employeeId) {
                        $emp = Employee::find($employeeId);
                        $branchOk = $emp && (
                            $device->branch_id === null
                            || $emp->branch_id === null
                            || (int) $emp->branch_id === (int) $device->branch_id
                        );
                        if ($emp && (int) $emp->company_id === (int) $device->company_id && $branchOk) {
                            EmployeeBiometricEnrollment::updateOrCreate(
                                [
                                    'biometric_device_id' => $device->id,
                                    'finger_slot_id'      => $slotId,
                                ],
                                [
                                    'company_id'       => $device->company_id,
                                    'branch_id'        => $device->branch_id,
                                    'employee_id'      => $employeeId,
                                    'finger_label'     => $fingerLabel,
                                    'status'           => 'enrolled',
                                    'enrolled_at'      => now(),
                                    'last_verified_at' => now(),
                                ]
                            );
                        }

                        $device->update([
                            'enrolled_count' => EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)
                                ->where('status', 'enrolled')
                                ->count(),
                            'enrollment_status'      => null,
                            'enrollment_employee_id' => null,
                        ]);
                    }
                } elseif ($command->command_type === 'delete_fingerprint') {
                    $slotId = $command->payload['slot_id'] ?? null;
                    if ($slotId) {
                        EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)
                            ->where('finger_slot_id', $slotId)
                            ->delete();

                        $device->update([
                            'enrolled_count' => EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)
                                ->where('status', 'enrolled')
                                ->count(),
                        ]);
                    }
                } elseif ($command->command_type === 'clear_all_fingerprints') {
                    EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)->delete();
                    $device->update([
                        'enrolled_count'         => 0,
                        'enrollment_status'      => null,
                        'enrollment_employee_id' => null,
                    ]);
                }
            } elseif (in_array($status, ['failed', 'cancelled', 'expired'], true) && $command->command_type === 'enroll_fingerprint') {
                $device->update([
                    'enrollment_status'      => null,
                    'enrollment_employee_id' => null,
                ]);
            }

            return $command;
        });
    }
}
