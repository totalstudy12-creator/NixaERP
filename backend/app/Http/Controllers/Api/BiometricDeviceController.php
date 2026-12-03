<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BiometricCommand;
use App\Models\BiometricDevice;
use App\Models\Branch;
use App\Models\Employee;
use App\Models\EmployeeBiometricEnrollment;
use App\Services\AuditLogger;
use App\Services\BiometricCommandService;
use App\Services\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class BiometricDeviceController extends Controller
{
    protected BiometricCommandService $commandService;

    public function __construct(BiometricCommandService $commandService)
    {
        $this->commandService = $commandService;
    }

    /**
     * List all biometric devices with real-time online status and strict tenant scoping.
     */
    public function index(Request $request)
    {
        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            $request->filled('company_id') ? (int) $request->input('company_id') : null,
            ($request->filled('branch_id') && $request->input('branch_id') !== 'all') ? (int) $request->input('branch_id') : null
        );

        $query = BiometricDevice::with(['branch:id,name', 'company:id,name']);

        // Authoritative tenant filtering
        if ($scopedCompanyId !== null) {
            $query->where('company_id', $scopedCompanyId);
        }
        if ($scopedBranchId !== null) {
            $query->where('branch_id', $scopedBranchId);
        }

        // Search
        if ($request->filled('search')) {
            $s = str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], trim((string) $request->input('search')));
            $query->where(function ($q) use ($s) {
                $q->where('name', 'like', "%{$s}%")
                    ->orWhere('device_uid', 'like', "%{$s}%")
                    ->orWhere('ip_address', 'like', "%{$s}%")
                    ->orWhere('firmware_version', 'like', "%{$s}%");
            });
        }

        // Status filter
        if ($request->filled('status')) {
            $st = $request->input('status');
            if ($st === 'online') {
                $query->where('last_sync_at', '>=', now()->subSeconds(90));
            } elseif ($st === 'offline') {
                $query->where(function ($q) {
                    $q->whereNull('last_sync_at')->orWhere('last_sync_at', '<', now()->subSeconds(90));
                });
            }
        }

        $devices = $query->orderBy('name', 'asc')->get();

        return response()->json($devices->map(function ($device) {
            $isOnline = $device->is_online;
            return [
                'id'                     => $device->id,
                'numericId'              => $device->id,
                'device_uid'             => $device->device_uid,
                'name'                   => $device->name,
                'model'                  => $device->model ?? 'ESP32-S3',
                'sensor_model'           => $device->sensor_model ?? 'R307 Optical UART',
                'sensor_capacity'        => $device->sensor_capacity ?? 1000,
                'enrolled_count'         => $device->enrolled_count ?? 0,
                'company_id'             => $device->company_id,
                'company_name'           => $device->company?->name ?? '—',
                'branch_id'              => $device->branch_id,
                'branch'                 => $device->branch?->name ?? 'All Branches',
                'ip_address'             => $device->ip_address,
                'ip'                     => $device->ip_address ?? '—',
                'status'                 => $isOnline ? 'online' : 'offline',
                'is_online'              => $isOnline,
                'is_paired'              => !empty($device->api_token_hash),
                'firmware_version'       => $device->firmware_version ?? 'v1.0.0',
                'last_sync_at'           => $device->last_sync_at?->toIso8601String(),
                'lastSync'               => $device->last_sync_at ? $device->last_sync_at->diffForHumans() : 'Never',
                'wifi'                   => $device->wifi ?? 'Disconnected',
                'signal'                 => $device->signal ?? 0,
                'power'                  => $device->power ?? 'External',
                'cpu'                    => $device->cpu ?? 0,
                'memory'                 => $device->memory ?? 0,
                'flash'                  => $device->flash ?? 0,
                'free_heap'              => $device->free_heap ?? 0,
                'temperature'            => $device->temperature ?? 0,
                'uptime'                 => $device->uptime ?? '—',
                'restart_count'          => $device->restart_count ?? 0,
                'last_restart_reason'    => $device->last_restart_reason ?? '—',
                'enrollment_status'      => $device->enrollment_status,
                'enrollment_employee_id' => $device->enrollment_employee_id,
            ];
        }));
    }

    /**
     * Get detailed hardware and telemetry status for a single device.
     */
    public function show(Request $request, $id)
    {
        $device = BiometricDevice::with(['branch', 'company'])->findOrFail($id);
        TenantContext::authorize($device);

        $recentCommands = BiometricCommand::where('biometric_device_id', $device->id)
            ->with('user:id,name,email')
            ->orderBy('id', 'desc')
            ->limit(20)
            ->get();

        $recentScans = $device->scans()
            ->with('employee:id,first_name,last_name,employee_code')
            ->orderBy('scan_time', 'desc')
            ->limit(20)
            ->get();

        return response()->json([
            'device' => [
                'id'                  => $device->id,
                'device_uid'          => $device->device_uid,
                'name'                => $device->name,
                'model'               => $device->model ?? 'ESP32-S3',
                'sensor_model'        => $device->sensor_model ?? 'R307 Optical UART',
                'sensor_capacity'     => $device->sensor_capacity ?? 1000,
                'enrolled_count'      => $device->enrolled_count ?? 0,
                'company_id'          => $device->company_id,
                'company_name'        => $device->company?->name ?? '—',
                'branch_id'           => $device->branch_id,
                'branch_name'         => $device->branch?->name ?? 'All Branches',
                'ip_address'          => $device->ip_address,
                'firmware_version'    => $device->firmware_version ?? 'v1.0.0',
                'status'              => $device->is_online ? 'online' : 'offline',
                'is_online'           => $device->is_online,
                'is_paired'           => !empty($device->api_token_hash),
                'last_sync_at'        => $device->last_sync_at?->toIso8601String(),
                'last_sync_human'     => $device->last_sync_at ? $device->last_sync_at->diffForHumans() : 'Never',
                'wifi'                => $device->wifi ?? 'Disconnected',
                'signal'              => $device->signal ?? 0,
                'power'               => $device->power ?? 'External',
                'cpu'                 => $device->cpu ?? 0,
                'memory'              => $device->memory ?? 0,
                'flash'               => $device->flash ?? 0,
                'free_heap'           => $device->free_heap ?? 0,
                'temperature'         => $device->temperature ?? 0,
                'uptime'              => $device->uptime ?? '—',
                'restart_count'       => $device->restart_count ?? 0,
                'last_restart_reason' => $device->last_restart_reason ?? '—',
            ],
            'recent_commands' => $recentCommands,
            'recent_scans'    => $recentScans,
        ]);
    }

    /**
     * Register a new device (or securely re-pair/rotate existing) and issue device token.
     * Supports Sanctum admin user (tenant-scoped), hardware provisioning key,
     * unpaired pre-registered devices (api_token_hash == null), or already-paired
     * hardware presenting its valid current Bearer/X-Device-Token.
     */
    public function register(Request $request)
    {
        $validated = $request->validate([
            'device_uid'        => 'required|string|max:100',
            'name'              => 'required|string|max:100',
            'company_id'        => 'required|exists:companies,id',
            'branch_id'         => 'nullable|exists:branches,id',
            'model'             => 'sometimes|string|max:50',
            'sensor_model'      => 'sometimes|string|max:100',
            'sensor_capacity'   => 'sometimes|integer|min:100|max:5000',
            'firmware_version'  => 'required|string|max:30',
            'ip_address'        => 'nullable|ip',
        ]);

        if (!empty($validated['branch_id'])) {
            $branch = Branch::find($validated['branch_id']);
            if (!$branch || (int) $branch->company_id !== (int) $validated['company_id']) {
                return response()->json([
                    'message' => 'Selected branch does not belong to the specified company.',
                ], 422);
            }
        }

        $existingDevice = BiometricDevice::where('device_uid', $validated['device_uid'])->first();

        // 1. Authenticated Sanctum admin/user check (strictly tenant-scoped)
        $user = $request->user('sanctum') ?? $request->user();
        $isAuthorizedUser = $user && (
            $user->hasPermission('register biometric device') ||
            $user->hasPermission('biometric.devices.manage') ||
            $user->hasRole('Super Admin') ||
            $user->hasRole('Admin')
        );

        if ($isAuthorizedUser) {
            TenantContext::resolveScope(
                (int) $validated['company_id'],
                !empty($validated['branch_id']) ? (int) $validated['branch_id'] : null,
                $user
            );
            if ($existingDevice) {
                TenantContext::authorize($existingDevice, $user);
            }
        }

        // 2. Hardware Pre-Shared Provisioning Key
        $configuredProvisionKey = (string) (config('services.biometric.provisioning_key') ?? '');
        $suppliedKey = $request->header('X-Provisioning-Key')
            ?? $request->input('provisioning_key')
            ?? $request->bearerToken();
        $isValidProvisioningKey = $configuredProvisionKey !== ''
            && $suppliedKey !== null
            && $suppliedKey !== ''
            && hash_equals($configuredProvisionKey, (string) $suppliedKey);

        // 3. Unpaired pre-registered hardware unit OR device presenting its valid current token
        $isUnpairedPreRegistered = $existingDevice && empty($existingDevice->api_token_hash);
        $suppliedDeviceToken = $request->bearerToken() ?? $request->header('X-Device-Token');
        $isValidExistingDeviceToken = $existingDevice
            && !empty($existingDevice->api_token_hash)
            && !empty($suppliedDeviceToken)
            && hash_equals($existingDevice->api_token_hash, hash('sha256', (string) $suppliedDeviceToken));

        if (! $isAuthorizedUser && ! $isValidProvisioningKey && ! $isUnpairedPreRegistered && ! $isValidExistingDeviceToken) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        // Enforce immutable company & branch binding against firmware payload spoofing
        if ($existingDevice && ! $isAuthorizedUser) {
            if ((int) $existingDevice->company_id !== (int) $validated['company_id']) {
                try {
                    AuditLogger::log(
                        module: 'biometric',
                        action: 'device.tenant_reassignment_blocked',
                        status: 'denied',
                        message: "Blocked company reassignment on {$existingDevice->device_uid} ({$existingDevice->company_id} -> {$validated['company_id']})",
                        resourceType: 'BiometricDevice',
                        resourceId: (string) $existingDevice->id,
                        request: $request
                    );
                } catch (\Throwable) {
                }

                return response()->json([
                    'message' => 'Unauthorized company reassignment: device is permanently assigned to another company.',
                ], 403);
            }

            if ($existingDevice->branch_id !== null && (int) ($validated['branch_id'] ?? 0) !== (int) $existingDevice->branch_id) {
                try {
                    AuditLogger::log(
                        module: 'biometric',
                        action: 'device.branch_reassignment_blocked',
                        status: 'denied',
                        message: "Blocked branch reassignment on {$existingDevice->device_uid} ({$existingDevice->branch_id} -> " . ($validated['branch_id'] ?? 'null') . ')',
                        resourceType: 'BiometricDevice',
                        resourceId: (string) $existingDevice->id,
                        request: $request
                    );
                } catch (\Throwable) {
                }

                return response()->json([
                    'message' => 'Unauthorized branch reassignment: device is bound to another branch.',
                ], 403);
            }

            $validated['company_id'] = $existingDevice->company_id;
            $validated['branch_id']  = $existingDevice->branch_id;
        }

        $device = BiometricDevice::updateOrCreate(
            ['device_uid' => $validated['device_uid']],
            $validated + [
                'status'       => 'online',
                'last_sync_at' => now(),
            ]
        );

        $deviceToken = Str::random(64);
        $device->forceFill(['api_token_hash' => hash('sha256', $deviceToken)])->save();

        return response()->json([
            'device_id'    => $device->id,
            'device_token' => $deviceToken,
            'company_id'   => $device->company_id,
            'branch_id'    => $device->branch_id,
            'message'      => 'Device registered successfully.',
        ]);
    }

    /**
     * Unpair a device to allow hardware re-registration / token rotation.
     */
    public function resetToken(BiometricDevice $device)
    {
        TenantContext::authorize($device);
        $device->forceFill(['api_token_hash' => null])->save();
        return response()->json([
            'message' => "Device '{$device->name}' unpaired successfully. Physical hardware can now re-pair.",
        ]);
    }

    /**
     * Receive heartbeat data from authenticated ESP32 device.
     * Piggybacks any urgent pending commands directly in response.
     */
    public function heartbeat(Request $request)
    {
        $validated = $request->validate([
            'device_uid'      => 'required|string|exists:biometric_devices,device_uid',
            'cpu'             => 'sometimes|integer|min:0|max:100',
            'memory'          => 'sometimes|integer|min:0|max:100',
            'flash'           => 'sometimes|integer|min:0|max:100',
            'free_heap'       => 'sometimes|integer|min:0',
            'enrolled_count'  => 'sometimes|integer|min:0',
            'temperature'     => 'sometimes|numeric|min:-50|max:150',
            'uptime'          => 'sometimes|string|max:255',
            'wifi_signal'     => 'sometimes|integer|min:-100|max:0',
            'power'           => 'sometimes|string|max:255',
            'ip_address'      => 'sometimes|nullable|ip',
            'firmware_version'=> 'sometimes|string|max:30',
        ]);

        $device = $request->attributes->get('biometric_device')
            ?? BiometricDevice::where('device_uid', $validated['device_uid'])->firstOrFail();

        $updateData = [
            'status'       => 'online',
            'last_sync_at' => now(),
        ];

        foreach (['cpu', 'memory', 'flash', 'free_heap', 'enrolled_count', 'temperature', 'uptime', 'power', 'ip_address', 'firmware_version'] as $field) {
            if (array_key_exists($field, $validated)) {
                $updateData[$field] = $validated[$field];
            }
        }

        if (array_key_exists('wifi_signal', $validated)) {
            $updateData['signal'] = $validated['wifi_signal'];
            $updateData['wifi']   = $validated['wifi_signal'] > -70 ? 'Connected' : 'Weak';
        }

        $device->update($updateData);

        // Fetch any commands waiting for this device
        $pendingCommands = $this->commandService->getPendingCommandsForDevice($device);

        return response()->json([
            'status'     => 'ok',
            'company_id' => $device->company_id,
            'branch_id'  => $device->branch_id,
            'commands'   => $pendingCommands,
        ]);
    }

    /**
     * ESP32 polls for pending remote commands.
     */
    public function pendingCommands(Request $request)
    {
        $request->validate([
            'device_uid' => 'required|string|exists:biometric_devices,device_uid',
        ]);

        $device = $request->attributes->get('biometric_device')
            ?? BiometricDevice::where('device_uid', $request->input('device_uid'))->firstOrFail();
        $commands = $this->commandService->getPendingCommandsForDevice($device);

        return response()->json([
            'commands' => $commands,
        ]);
    }

    /**
     * ESP32 acknowledges execution status of a remote command.
     */
    public function acknowledgeCommand(Request $request, string $uuid)
    {
        $validated = $request->validate([
            'device_uid' => 'required|string|exists:biometric_devices,device_uid',
            'status'     => 'required|string|in:accepted,running,completed,failed,cancelled',
            'result'     => 'nullable|array',
            'error'      => 'nullable|string|max:1000',
        ]);

        $device = $request->attributes->get('biometric_device')
            ?? BiometricDevice::where('device_uid', $validated['device_uid'])->firstOrFail();

        $command = $this->commandService->acknowledgeCommand(
            $device,
            $uuid,
            $validated['status'],
            $validated['result'] ?? null,
            $validated['error'] ?? null
        );

        if (!$command) {
            return response()->json(['message' => 'Command not found.'], 404);
        }

        return response()->json([
            'message' => 'Command acknowledged.',
            'status'  => $command->status,
        ]);
    }

    /**
     * Remotely restart an ESP32 biometric device.
     */
    public function restart(Request $request, BiometricDevice $device)
    {
        TenantContext::authorize($device);

        $command = $this->commandService->createCommand(
            $device,
            'restart',
            ['reason' => 'Admin manual restart via ERP'],
            Auth::user(),
            10
        );

        return response()->json([
            'message'      => "Restart command dispatched to {$device->name}.",
            'command_id'   => $command->uuid,
            'command_uuid' => $command->uuid,
            'status'       => 'pending',
        ]);
    }

    /**
     * Remotely configure Wi-Fi SSID and password on the ESP32.
     * With automatic rollback on device if new connection fails.
     */
    public function configureWifi(Request $request, BiometricDevice $device)
    {
        TenantContext::authorize($device);

        $validated = $request->validate([
            'ssid'     => 'required|string|min:1|max:64',
            'password' => 'required|string|min:8|max:64',
        ]);

        $command = $this->commandService->createCommand(
            $device,
            'configure_wifi',
            [
                'ssid'     => $validated['ssid'],
                'password' => $validated['password'],
            ],
            Auth::user(),
            15
        );

        return response()->json([
            'message'      => "Wi-Fi reconfiguration command queued for {$device->name}.",
            'command_id'   => $command->uuid,
            'command_uuid' => $command->uuid,
            'status'       => 'pending',
        ]);
    }

    /**
     * Clear all enrolled fingerprints from physical sensor flash memory and ERP database.
     */
    public function clearAllFingerprints(Request $request, BiometricDevice $device)
    {
        TenantContext::authorize($device);

        $command = DB::transaction(function () use ($device) {
            $cmd = $this->commandService->createCommand(
                $device,
                'clear_all_fingerprints',
                [
                    'action'     => 'empty_database',
                    'device_uid' => $device->device_uid,
                ],
                Auth::user(),
                15
            );

            EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)->delete();

            $device->update([
                'enrolled_count'         => 0,
                'enrollment_status'      => null,
                'enrollment_employee_id' => null,
            ]);

            return $cmd;
        });

        return response()->json([
            'message'      => "Command queued to clear all fingerprints from {$device->name}. Sensor flash and database reset.",
            'command_id'   => $command->uuid,
            'command_uuid' => $command->uuid,
            'status'       => 'pending',
        ]);
    }

    /**
     * View command history and audit ledger for a device.
     */
    public function commands(Request $request, BiometricDevice $device)
    {
        TenantContext::authorize($device);

        $perPage = min(max((int) $request->input('per_page', 25), 5), 100);
        $query = BiometricCommand::where('biometric_device_id', $device->id)
            ->with('user:id,name,email');

        if ($request->filled('status') && $request->input('status') !== 'all') {
            $query->where('status', (string) $request->input('status'));
        }
        if ($request->filled('command_type') && $request->input('command_type') !== 'all') {
            $query->where('command_type', (string) $request->input('command_type'));
        }

        $commands = $query->orderBy('id', 'desc')->paginate($perPage);

        return response()->json($commands);
    }

    /**
     * Poll real-time status for a specific remote command (enrollment, OTA, Wi-Fi, reset).
     */
    public function commandStatus(Request $request, BiometricDevice $device, string $uuid)
    {
        TenantContext::authorize($device);

        $command = BiometricCommand::where('biometric_device_id', $device->id)
            ->where('uuid', $uuid)
            ->with('user:id,name,email')
            ->firstOrFail();

        if (in_array($command->status, ['pending', 'delivered'], true)
            && $command->expires_at
            && $command->expires_at->isPast()) {
            $expired = BiometricCommand::where('id', $command->id)
                ->whereIn('status', ['pending', 'delivered'])
                ->where('expires_at', '<', now())
                ->update([
                    'status'        => 'expired',
                    'error_details' => 'Command expired before hardware finished.',
                ]);
            if ($expired > 0) {
                $command->refresh();
            }
        }

        return response()->json([
            'id'               => $command->id,
            'uuid'             => $command->uuid,
            'command_type'     => $command->command_type,
            'payload'          => $command->payload,
            'status'           => $command->status,
            'device_ack_at'    => $command->device_ack_at?->toIso8601String(),
            'execution_result' => $command->execution_result,
            'error_details'    => $command->error_details,
            'created_at'       => $command->created_at?->toIso8601String(),
            'expires_at'       => $command->expires_at?->toIso8601String(),
            'completed_at'     => $command->completed_at?->toIso8601String(),
            'device_online'    => $device->is_online,
            'enrolled_count'   => $device->enrolled_count,
        ]);
    }

    /**
     * Update device properties (name, location, branch).
     */
    public function update(Request $request, BiometricDevice $device)
    {
        TenantContext::authorize($device);

        $validated = $request->validate([
            'name'             => 'sometimes|string|max:100',
            'branch_id'        => 'sometimes|nullable|exists:branches,id',
            'sensor_model'     => 'sometimes|string|max:100',
            'sensor_capacity'  => 'sometimes|integer|min:100|max:5000',
        ]);

        if (array_key_exists('branch_id', $validated) && $validated['branch_id'] !== null) {
            $branch = Branch::find($validated['branch_id']);
            if (!$branch || (int) $branch->company_id !== (int) $device->company_id) {
                return response()->json(['message' => 'Selected branch does not belong to this device company.'], 422);
            }
        }

        $device->update($validated);

        return response()->json($device->load(['branch', 'company']));
    }

    /**
     * Delete a device and cascade its enrollments/commands safely.
     */
    public function destroy(Request $request, BiometricDevice $device)
    {
        TenantContext::authorize($device);
        $name = $device->name;
        $uid = $device->device_uid;
        $devId = $device->id;

        DB::transaction(function () use ($device) {
            EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)->delete();
            BiometricCommand::where('biometric_device_id', $device->id)->delete();
            $device->delete();
        });

        try {
            AuditLogger::log(
                module: 'biometric',
                action: 'device.deleted',
                status: 'success',
                message: "Deleted biometric device {$name} ({$uid})",
                resourceType: 'BiometricDevice',
                resourceId: (string) $devId,
                actor: Auth::user(),
                request: $request
            );
        } catch (\Throwable) {
        }

        return response()->json(['message' => "Device '{$name}' deleted successfully."]);
    }

    /**
     * Request a manual device status/enrollment refresh (tenant-scoped).
     */
    public function sync(BiometricDevice $device)
    {
        TenantContext::authorize($device);

        return response()->json([
            'message' => "Device '{$device->name}' sync acknowledged.",
            'status'  => $device->is_online ? 'online' : 'offline',
        ]);
    }

    /**
     * Update device settings JSON cleanly (tenant-scoped).
     */
    public function updateSettings(Request $request, BiometricDevice $device)
    {
        TenantContext::authorize($device);
        $validated = $request->validate([
            'settings' => 'required|array',
        ]);
        $device->update(['settings' => $validated['settings']]);

        return response()->json([
            'message'  => 'Device settings updated.',
            'settings' => $device->settings,
        ]);
    }

    /**
     * Legacy admin enroll endpoint bridged safely to enroll_fingerprint command.
     */
    public function startEnrollment(Request $request, BiometricDevice $device)
    {
        return app(BiometricEnrollmentController::class)->enroll($request, $device);
    }

    /**
     * Legacy device polling endpoint fallback (returns safe JSON instead of 500).
     */
    public function pendingEnrollment()
    {
        return response()->json([
            'enrollment' => false,
            'deprecated' => true,
            'message'    => 'Use GET /api/biometric/device/commands instead.',
        ]);
    }

    /**
     * Legacy device enrollment status fallback (returns 410 Gone instead of 500).
     */
    public function updateEnrollmentStatus()
    {
        return response()->json([
            'deprecated' => true,
            'message'    => 'Use POST /api/biometric/device/commands/{uuid}/ack instead.',
        ], 410);
    }
}
