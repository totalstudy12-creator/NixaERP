<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BiometricDevice;
use App\Models\OfflineSyncQueue;
use Illuminate\Http\Request;

class OfflineSyncController extends Controller
{
    public function batchSync(Request $request, BiometricAttendanceController $attendanceController)
    {
        $validated = $request->validate([
            'device_uid'               => 'required|string|exists:biometric_devices,device_uid',
            'scans'                    => 'required|array|max:500',
            'scans.*.scan_time'        => 'required|date',
            'scans.*.scan_type'        => 'sometimes|in:fingerprint,face,rfid',
            'scans.*.employee_id'      => 'nullable|integer|min:1',
            'scans.*.finger_index'     => 'nullable|integer',
            'scans.*.client_event_id'  => 'nullable|string|max:128',
            'scans.*.template_data'    => 'nullable|string',
        ]);

        $device = $request->attributes->get('biometric_device')
            ?? BiometricDevice::where('device_uid', $validated['device_uid'])->firstOrFail();

        $scans = $validated['scans'];
        // Replay offline events chronologically so Punch-IN is recorded before Punch-OUT
        usort($scans, static fn (array $a, array $b): int => strtotime($a['scan_time']) <=> strtotime($b['scan_time']));

        $synced = 0;
        $skipped = 0;
        $failed = 0;
        $results = [];

        foreach ($scans as $scan) {
            if (!empty($scan['employee_id'])) {
                $outcome = $attendanceController->processAttendanceScan(
                    $device,
                    (int) $scan['employee_id'],
                    $scan['scan_time'],
                    $scan['client_event_id'] ?? null
                );

                $isOk = $outcome['status'] >= 200 && $outcome['status'] < 300;
                $queueStatus = $isOk ? 'synced' : 'failed';
                if ($isOk) {
                    if (!empty($outcome['payload']['idempotent_replay']) || !empty($outcome['payload']['is_duplicate'])) {
                        $skipped++;
                    } else {
                        $synced++;
                    }
                } else {
                    $failed++;
                }

                OfflineSyncQueue::create([
                    'biometric_device_id' => $device->id,
                    'payload'             => $scan,
                    'status'              => $queueStatus,
                ]);

                $results[] = [
                    'client_event_id' => $scan['client_event_id'] ?? null,
                    'employee_id'     => $scan['employee_id'],
                    'http_status'     => $outcome['status'],
                    'result'          => $outcome['payload']['status'] ?? ($outcome['payload']['message'] ?? $queueStatus),
                ];
            } else {
                // Legacy queue-only item without employee/slot mapping
                OfflineSyncQueue::create([
                    'biometric_device_id' => $device->id,
                    'payload'             => $scan,
                    'status'              => 'pending',
                ]);
                $skipped++;
            }
        }

        return response()->json([
            'message'      => 'Offline batch processed.',
            'synced_count' => $synced,
            'skipped_count'=> $skipped,
            'failed_count' => $failed,
            'results'      => $results,
        ]);
    }
}