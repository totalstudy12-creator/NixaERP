<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BiometricScan;
use App\Models\Employee;
use App\Models\OfflineSyncQueue;
use App\Services\TenantContext;
use Illuminate\Http\Request;

class BiometricScanController extends Controller
{
    public function liveFeed(Request $request)
    {
        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            $request->filled('company_id') ? (int) $request->input('company_id') : null,
            ($request->filled('branch_id') && $request->input('branch_id') !== 'all') ? (int) $request->input('branch_id') : null
        );
        $limit = min(max((int) $request->input('limit', 50), 1), 200);

        $query = BiometricScan::with(['device:id,name,device_uid,company_id,branch_id', 'employee:id,first_name,last_name']);
        if ($scopedCompanyId !== null || $scopedBranchId !== null) {
            $query->whereHas('device', function ($q) use ($scopedCompanyId, $scopedBranchId) {
                if ($scopedCompanyId !== null) {
                    $q->where('company_id', $scopedCompanyId);
                }
                if ($scopedBranchId !== null) {
                    $q->where('branch_id', $scopedBranchId);
                }
            });
        }

        $scans = $query->latest('scan_time')
            ->limit($limit)
            ->get()
            ->map(function ($scan) {
                return [
                    'id' => (string) $scan->id,
                    'timestamp' => $scan->scan_time?->format('H:i:s') ?? '—',
                    'type' => $scan->scan_type,
                    'employeeName' => $scan->employee ? trim("{$scan->employee->first_name} {$scan->employee->last_name}") : null,
                    'deviceId' => $scan->device->device_uid ?? '',
                    'status' => $scan->result === 'success' ? 'success' : ($scan->result === 'unknown' ? 'failed' : 'warning'),
                    'confidence' => $scan->confidence,
                    'details' => $scan->result === 'success' ? 'Fingerprint matched' : ($scan->result === 'unknown' ? 'Unknown Finger' : 'Duplicate / rejected scan'),
                ];
            });

        return response()->json($scans);
    }

    public function pendingQueue(Request $request)
    {
        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            $request->filled('company_id') ? (int) $request->input('company_id') : null,
            ($request->filled('branch_id') && $request->input('branch_id') !== 'all') ? (int) $request->input('branch_id') : null
        );
        $limit = min(max((int) $request->input('limit', 100), 1), 200);

        $query = OfflineSyncQueue::with('device:id,device_uid,company_id,branch_id')
            ->where('status', '!=', 'synced');
        if ($scopedCompanyId !== null || $scopedBranchId !== null) {
            $query->whereHas('device', function ($q) use ($scopedCompanyId, $scopedBranchId) {
                if ($scopedCompanyId !== null) {
                    $q->where('company_id', $scopedCompanyId);
                }
                if ($scopedBranchId !== null) {
                    $q->where('branch_id', $scopedBranchId);
                }
            });
        }

        $items = $query->latest()->limit($limit)->get();
        $employeeIds = $items->map(fn ($item) => $item->payload['employee_id'] ?? null)
            ->filter()
            ->unique()
            ->values();

        $employees = $employeeIds->isNotEmpty()
            ? Employee::whereIn('id', $employeeIds)->get(['id', 'first_name', 'last_name'])->keyBy('id')
            : collect();

        $queue = $items->map(function ($item) use ($employees) {
            $empId = $item->payload['employee_id'] ?? null;
            $emp = $empId ? $employees->get($empId) : null;
            return [
                'id' => (string) $item->id,
                'employeeId' => $empId,
                'employeeName' => $emp ? trim("{$emp->first_name} {$emp->last_name}") : ($empId ? "Employee #{$empId}" : 'Unknown'),
                'timestamp' => $item->created_at?->format('Y-m-d H:i:s') ?? '—',
                'status' => $item->status,
                'deviceId' => $item->device->device_uid ?? '',
                'retryCount' => $item->retry_count,
            ];
        });

        return response()->json($queue);
    }

    public function unknownFingers(Request $request)
    {
        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            $request->filled('company_id') ? (int) $request->input('company_id') : null,
            ($request->filled('branch_id') && $request->input('branch_id') !== 'all') ? (int) $request->input('branch_id') : null
        );
        $limit = min(max((int) $request->input('limit', 20), 1), 100);

        $query = BiometricScan::with('device:id,device_uid,company_id,branch_id')
            ->where('result', 'unknown');
        if ($scopedCompanyId !== null || $scopedBranchId !== null) {
            $query->whereHas('device', function ($q) use ($scopedCompanyId, $scopedBranchId) {
                if ($scopedCompanyId !== null) {
                    $q->where('company_id', $scopedCompanyId);
                }
                if ($scopedBranchId !== null) {
                    $q->where('branch_id', $scopedBranchId);
                }
            });
        }

        $unknownScans = $query->latest('scan_time')
            ->limit($limit)
            ->get()
            ->map(function ($scan) {
                return [
                    'id' => (string) $scan->id,
                    'timestamp' => $scan->scan_time?->format('Y-m-d H:i:s') ?? '—',
                    'deviceId' => $scan->device->device_uid ?? '',
                    'status' => 'unassigned',
                ];
            });

        return response()->json($unknownScans);
    }
}