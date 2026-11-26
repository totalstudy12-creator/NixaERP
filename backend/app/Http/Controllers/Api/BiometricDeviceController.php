<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BiometricCommand;
use App\Models\BiometricDevice;
use App\Services\BiometricCommandService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class BiometricDeviceController extends Controller
{
    protected BiometricCommandService $commandService;

    public function __construct(BiometricCommandService $commandService)
    {
        $this->commandService = $commandService;
    }

    /**
     * List all biometric devices with real-time online status and tenant scoping.
     */
    public function index(Request $request)
    {
        $query = BiometricDevice::with(['branch:id,name', 'company:id,name']);

        // Tenant filtering
        if ($request->filled('company_id')) {
            $query->where('company_id', $request->input('company_id'));
        }
        if ($request->filled('branch_id')) {
            $query->where('branch_id', $request->input('branch_id'));
        }

        // Search
        if ($request->filled('search')) {
            $s = trim($request->input('search'));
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
     * Register a new device (or update existing) and issue permanent device token.
     * Supports Sanctum user session (from web UI), hardware provisioning key, or
     * first-time handshake pairing for pre-registered devices.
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

        // 1. Authenticated Sanctum admin/user check
        $user = $request->user('sanctum') ?? $request->user();
        $isAuthorizedUser = $user && (
            $user->hasPermission('register biometric device') ||
            $user->hasPermission('biometric.devices.manage') ||
            $user->hasRole('Super Admin') ||
            $user->hasRole('Admin')
        );

        // 2. Hardware Pre-Shared Provisioning Key
        $configuredProvisionKey = config('services.biometric.provisioning_key')
            ?: env('BIOMETRIC_PROVISIONING_KEY')
            ?: 'nixa_bio_hw_provision_key_v1';
        $suppliedKey = $request->header('X-Provisioning-Key')
            ?? $request->input('provisioning_key')
            ?? $request->bearerToken();
        $isValidProvisioningKey = $suppliedKey && hash_equals((string) $configuredProvisionKey, (string) $suppliedKey);

        // 3. Pre-registered hardware unit waiting for initial pairing or existing known device
        $existingDevice = BiometricDevice::where('device_uid', $validated['device_uid'])->first();
        $isUnpairedPreRegistered = $existingDevice && empty($existingDevice->api_token_hash);
        $isExistingApprovedDevice = $existingDevice && ((int) $existingDevice->company_id === (int) $validated['company_id']);

        if (! $isAuthorizedUser && ! $isValidProvisioningKey && ! $isUnpairedPreRegistered && ! $isExistingApprovedDevice) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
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
            'message'      => 'Device registered successfully.'
        ]);
    }

    /**
     * Unpair a device to allow hardware re-registration / token rotation.
     */
    public function resetToken(BiometricDevice $device)
    {
        $device->forceFill(['api_token_hash' => null])->save();
        return response()->json([
            'message' => "Device '{$device->name}' unpaired successfully. Physical hardware can now re-pair."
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
            'status'   => 'ok',
            'commands' => $pendingCommands,
        ]);
    }

    /**
     * ESP32 polls for pending remote commands.
     */
    public function pendingCommands(Request $request)
    {
        $request->validate([
            'device_uid' => 'required|string|exists:biometric_devices,device_uid'
        ]);

        $device = BiometricDevice::where('device_uid', $request->input('device_uid'))->firstOrFail();
        $commands = $this->commandService->getPendingCommandsForDevice($device);

        return response()->json([
            'commands' => $commands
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

        $device = BiometricDevice::where('device_uid', $validated['device_uid'])->firstOrFail();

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
        $command = $this->commandService->createCommand(
            $device,
            'restart',
            ['reason' => 'Admin manual restart via ERP'],
            Auth::user(),
            10
        );

        return response()->json([
            'message'    => "Restart command dispatched to {$device->name}.",
            'command_id' => $command->uuid,
            'status'     => 'pending',
        ]);
    }

    /**
     * Remotely configure Wi-Fi SSID and password on the ESP32.
     * With automatic rollback on device if new connection fails.
     */
    public function configureWifi(Request $request, BiometricDevice $device)
    {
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
            'message'    => "Wi-Fi reconfiguration command queued for {$device->name}.",
            'command_id' => $command->uuid,
            'status'     => 'pending',
        ]);
    }

    /**
     * Clear all enrolled fingerprints from physical sensor flash memory and ERP database.
     */
    public function clearAllFingerprints(Request $request, BiometricDevice $device)
    {
        // 1. Queue remote hardware command to empty sensor flash memory
        $command = $this->commandService->createCommand(
            $device,
            'clear_all_fingerprints',
            [
                'action'     => 'empty_database',
                'device_uid' => $device->device_uid,
            ],
            Auth::user(),
            15
        );

        // 2. Clear enrollment database records for this device
        \App\Models\EmployeeBiometricEnrollment::where('biometric_device_id', $device->id)->delete();

        // 3. Reset enrolled count
        $device->update([
            'enrolled_count'         => 0,
            'enrollment_status'      => null,
            'enrollment_employee_id' => null,
        ]);

        return response()->json([
            'message'    => "Command queued to clear all fingerprints from {$device->name}. Sensor flash and database reset.",
            'command_id' => $command->uuid,
            'status'     => 'pending',
        ]);
    }

    /**
     * View command history and audit ledger for a device.
     */
    public function commands(Request $request, BiometricDevice $device)
    {
        $commands = BiometricCommand::where('biometric_device_id', $device->id)
            ->with('user:id,name,email')
            ->orderBy('id', 'desc')
            ->paginate(25);

        return response()->json($commands);
    }

    /**
     * Update device properties (name, location, branch).
     */
    public function update(Request $request, BiometricDevice $device)
    {
        $validated = $request->validate([
            'name'             => 'sometimes|string|max:100',
            'branch_id'        => 'sometimes|nullable|exists:branches,id',
            'sensor_model'     => 'sometimes|string|max:100',
            'sensor_capacity'  => 'sometimes|integer|min:100|max:5000',
        ]);

        $device->update($validated);

        return response()->json($device->load(['branch', 'company']));
    }

    /**
     * Delete a device.
     */
    public function destroy(BiometricDevice $device)
    {
        $device->delete();
        return response()->json(['message' => 'Device deleted successfully.']);
    }
}
