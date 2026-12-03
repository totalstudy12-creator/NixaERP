<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BiometricCommand;
use App\Models\BiometricDevice;
use App\Models\BiometricFirmware;
use App\Services\BiometricCommandService;
use App\Services\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class BiometricFirmwareController extends Controller
{
    protected BiometricCommandService $commandService;

    public function __construct(BiometricCommandService $commandService)
    {
        $this->commandService = $commandService;
    }

    /**
     * List all firmware releases available in the ERP.
     */
    public function index(Request $request)
    {
        [$scopedCompanyId] = TenantContext::resolveScope();
        $query = BiometricFirmware::with('uploader:id,name,email');
        if ($scopedCompanyId !== null) {
            $query->where(function ($q) use ($scopedCompanyId) {
                $q->whereNull('company_id')->orWhere('company_id', $scopedCompanyId);
            });
        }
        $firmwares = $query->orderBy('id', 'desc')->get();

        return response()->json($firmwares->map(function ($fw) {
            return [
                'id'            => $fw->id,
                'version'       => $fw->version,
                'model'         => $fw->model,
                'chip_family'   => $fw->chip_family,
                'file_size'     => $fw->file_size,
                'sha256_hash'   => $fw->sha256_hash,
                'release_notes' => $fw->release_notes,
                'is_active'     => $fw->is_active,
                'uploaded_by'   => $fw->uploader?->name ?? 'System',
                'created_at'    => $fw->created_at->toIso8601String(),
            ];
        }));
    }

    /**
     * Upload a new ESP32 firmware binary file (.bin).
     */
    public function upload(Request $request)
    {
        [$scopedCompanyId] = TenantContext::resolveScope();

        $request->validate([
            'firmware_file' => 'required|file|max:8192', // Max 8MB binary
            'version'       => 'required|string|max:50',
            'model'         => 'sometimes|string|max:50',
            'chip_family'   => 'sometimes|string|max:50',
            'release_notes' => 'nullable|string|max:2000',
        ]);

        $file = $request->file('firmware_file');
        if (strtolower((string) $file->getClientOriginalExtension()) !== 'bin') {
            return response()->json([
                'message' => 'Invalid firmware file format. Only compiled .bin binaries are accepted.',
            ], 422);
        }

        $sha256 = hash_file('sha256', $file->getRealPath());
        $fileName = 'firmware_' . preg_replace('/[^a-zA-Z0-9_\-\.]/', '_', $request->input('version')) . '_' . Str::lower(Str::random(10)) . '.bin';
        $path = $file->storeAs('firmware', $fileName);

        try {
            $firmware = BiometricFirmware::create([
                'company_id'          => $scopedCompanyId ?? Auth::user()?->company_id,
                'version'             => trim((string) $request->input('version')),
                'model'               => $request->input('model', 'ESP32-S3'),
                'chip_family'         => $request->input('chip_family', 'ESP32-S3'),
                'file_path'           => $path,
                'file_size'           => $file->getSize(),
                'sha256_hash'         => $sha256,
                'release_notes'       => $request->input('release_notes'),
                'is_active'           => true,
                'uploaded_by_user_id' => Auth::id(),
            ]);
        } catch (\Throwable $e) {
            Storage::delete($path);
            throw $e;
        }

        return response()->json([
            'message'  => 'Firmware binary uploaded and registered successfully.',
            'firmware' => [
                'id'          => $firmware->id,
                'version'     => $firmware->version,
                'sha256_hash' => $firmware->sha256_hash,
                'file_size'   => $firmware->file_size,
            ],
        ], 201);
    }

    /**
     * Trigger remote OTA update command to an ESP32 device.
     */
    public function triggerOta(Request $request, BiometricDevice $device)
    {
        TenantContext::authorize($device);

        $validated = $request->validate([
            'firmware_id' => 'required|exists:biometric_firmwares,id',
        ]);

        $firmware = BiometricFirmware::findOrFail($validated['firmware_id']);
        if ($firmware->company_id !== null && (int) $firmware->company_id !== (int) $device->company_id) {
            return response()->json(['message' => 'Firmware does not belong to this device company.'], 403);
        }

        if (!$firmware->is_active) {
            return response()->json(['message' => 'The selected firmware is inactive.'], 422);
        }

        if (!Storage::exists($firmware->file_path)) {
            return response()->json(['message' => 'Firmware binary is missing from server storage.'], 404);
        }

        // Build absolute or relative binary stream URL for device
        $downloadUrl = url("/api/biometric/device/ota/binary/{$firmware->id}");

        $command = $this->commandService->createCommand(
            $device,
            'ota_update',
            [
                'firmware_id' => $firmware->id,
                'version'     => $firmware->version,
                'url'         => $downloadUrl,
                'sha256'      => $firmware->sha256_hash,
                'file_size'   => $firmware->file_size,
            ],
            Auth::user(),
            30 // 30 minutes expiry for OTA download & flash
        );

        return response()->json([
            'message'      => "OTA update command dispatched for {$device->name} (Target version: {$firmware->version}).",
            'command_id'   => $command->uuid,
            'command_uuid' => $command->uuid,
            'status'       => 'pending',
        ]);
    }

    /**
     * Binary streaming endpoint for device OTA client.
     * Authenticated via device bearer token (biometric.device middleware).
     */
    public function downloadBinary(Request $request, $id)
    {
        $firmware = BiometricFirmware::findOrFail($id);
        $device = $request->attributes->get('biometric_device');
        if ($device && $firmware->company_id !== null && (int) $firmware->company_id !== (int) $device->company_id) {
            return response()->json(['message' => 'Firmware does not belong to this device company.'], 403);
        }

        if (!Storage::exists($firmware->file_path)) {
            return response()->json(['message' => 'Firmware file missing from storage.'], 404);
        }

        $headers = [
            'Content-Type'        => 'application/octet-stream',
            'Content-Disposition' => "attachment; filename=\"firmware-{$firmware->version}.bin\"",
            'X-Firmware-SHA256'   => $firmware->sha256_hash,
            'X-Firmware-Version'  => $firmware->version,
            'Content-Length'      => $firmware->file_size,
        ];

        return response()->file(Storage::path($firmware->file_path), $headers);
    }
}
