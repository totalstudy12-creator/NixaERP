<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BiometricCommand;
use App\Models\BiometricDevice;
use App\Models\BiometricFirmware;
use App\Services\BiometricCommandService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;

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
        $firmwares = BiometricFirmware::with('uploader:id,name,email')
            ->orderBy('id', 'desc')
            ->get();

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
        $request->validate([
            'firmware_file' => 'required|file|max:4096', // Max 4MB binary
            'version'       => 'required|string|max:50',
            'model'         => 'sometimes|string|max:50',
            'chip_family'   => 'sometimes|string|max:50',
            'release_notes' => 'nullable|string|max:2000',
        ]);

        $file = $request->file('firmware_file');
        $sha256 = hash_file('sha256', $file->getRealPath());

        $fileName = 'firmware_' . preg_replace('/[^a-zA-Z0-9_\-\.]/', '_', $request->input('version')) . '_' . time() . '.bin';
        $path = $file->storeAs('firmware', $fileName);

        $firmware = BiometricFirmware::create([
            'company_id'          => Auth::user()?->company_id,
            'version'             => $request->input('version'),
            'model'               => $request->input('model', 'ESP32-S3'),
            'chip_family'         => $request->input('chip_family', 'ESP32-S3'),
            'file_path'           => $path,
            'file_size'           => $file->getSize(),
            'sha256_hash'         => $sha256,
            'release_notes'       => $request->input('release_notes'),
            'is_active'           => true,
            'uploaded_by_user_id' => Auth::id(),
        ]);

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
        $validated = $request->validate([
            'firmware_id' => 'required|exists:biometric_firmwares,id',
        ]);

        $firmware = BiometricFirmware::findOrFail($validated['firmware_id']);

        if (!$firmware->is_active) {
            return response()->json(['message' => 'The selected firmware is inactive.'], 422);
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
            'message'    => "OTA update command dispatched for {$device->name} (Target version: {$firmware->version}).",
            'command_id' => $command->uuid,
            'status'     => 'pending',
        ]);
    }

    /**
     * Binary streaming endpoint for device OTA client.
     * Authenticated via device bearer token (biometric.device middleware).
     */
    public function downloadBinary(Request $request, $id)
    {
        $firmware = BiometricFirmware::findOrFail($id);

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
