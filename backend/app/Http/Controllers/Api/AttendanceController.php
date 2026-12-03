<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Attendance;
use App\Models\Employee;
use App\Services\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Carbon\Carbon;

class AttendanceController extends Controller
{
    // ---------- Existing methods ----------

    public function index(Request $request)
    {
        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            $request->filled('company_id') ? (int) $request->input('company_id') : null,
            ($request->filled('branch_id') && $request->input('branch_id') !== 'all') ? (int) $request->input('branch_id') : null
        );

        $query = Attendance::with('employee');

        if ($scopedCompanyId !== null || $scopedBranchId !== null) {
            $query->whereHas('employee', function ($q) use ($scopedCompanyId, $scopedBranchId) {
                if ($scopedCompanyId !== null) {
                    $q->where('company_id', $scopedCompanyId);
                }
                if ($scopedBranchId !== null) {
                    $q->where('branch_id', $scopedBranchId);
                }
            });
        }

        if ($request->filled('employee_id')) {
            $query->where('employee_id', $request->employee_id);
        }
        if ($request->filled('month')) {
            [$year, $month] = explode('-', $request->month);
            $query->whereYear('date', $year)->whereMonth('date', $month);
        }

        $list = $query->orderBy('date')->get()->map(function ($attendance) {
            $date = $attendance->date;
            $dateStr = $date instanceof \Carbon\Carbon ? $date->format('Y-m-d') : (string) $date;

            $employee = $attendance->employee;
            $employeeName = $employee ? $employee->first_name . ' ' . $employee->last_name : 'Unknown';
            $employeeCode = $employee ? $employee->employee_code : '';

            return [
                'id' => $attendance->id,
                'employee_id' => $attendance->employee_id,
                'date' => $dateStr,
                'status' => $attendance->status,
                'check_in' => $attendance->check_in,
                'check_out' => $attendance->check_out,
                'shift' => $attendance->shift,
                'overtime' => $attendance->overtime,
                'notes' => $attendance->notes,
                'device' => $attendance->device,
                'location' => $attendance->location,
                'employee_name' => $employeeName,
                'employee_code' => $employeeCode,
            ];
        });

        return response()->json(['data' => $list]);
    }

    public function todaySummary(Request $request)
    {
        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            $request->filled('company_id') ? (int) $request->input('company_id') : null,
            ($request->filled('branch_id') && $request->input('branch_id') !== 'all') ? (int) $request->input('branch_id') : null
        );

        $today = now()->toDateString();
        $query = Attendance::whereDate('date', $today);

        if ($scopedCompanyId !== null || $scopedBranchId !== null) {
            $query->whereHas('employee', function ($q) use ($scopedCompanyId, $scopedBranchId) {
                if ($scopedCompanyId !== null) {
                    $q->where('company_id', $scopedCompanyId);
                }
                if ($scopedBranchId !== null) {
                    $q->where('branch_id', $scopedBranchId);
                }
            });
        }

        $all = $query->get();

        $present = $all->whereIn('status', ['present', 'on_time', 'late', 'remote'])->count();
        $absent = $all->where('status', 'absent')->count();
        $late = $all->where('status', 'late')->count();
        $onLeave = $all->whereIn('status', ['leave', 'paid_leave'])->count();
        $halfDay = $all->where('status', 'half_day')->count();

        return response()->json([
            'present' => $present,
            'absent' => $absent,
            'late' => $late,
            'on_leave' => $onLeave,
            'half_day' => $halfDay,
        ]);
    }

    // ---------- NEW: Today employee attendance list ----------
    public function todayEmployees(Request $request)
    {
        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            $request->filled('company_id') ? (int) $request->input('company_id') : null,
            ($request->filled('branch_id') && $request->input('branch_id') !== 'all') ? (int) $request->input('branch_id') : null
        );

        $today = now()->toDateString();

        $query = Attendance::with('employee')->whereDate('date', $today);

        if ($scopedCompanyId !== null || $scopedBranchId !== null) {
            $query->whereHas('employee', function ($q) use ($scopedCompanyId, $scopedBranchId) {
                if ($scopedCompanyId !== null) {
                    $q->where('company_id', $scopedCompanyId);
                }
                if ($scopedBranchId !== null) {
                    $q->where('branch_id', $scopedBranchId);
                }
            });
        }

        $attendances = $query->get()
            ->map(function ($attendance) {
                $employee = $attendance->employee;

                // Calculate working hours if check-in and check-out exist
                $workingHours = null;
                if ($attendance->check_in && $attendance->check_out) {
                    $shiftDate = $attendance->date instanceof Carbon
                        ? $attendance->date->format('Y-m-d')
                        : Carbon::today()->toDateString();
                    $workedMinutes = \App\Services\AttendancePolicyService::calculateDurationMinutes(
                        $shiftDate,
                        $attendance->check_in,
                        $attendance->check_out
                    );
                    $workingHours = $workedMinutes !== null
                        ? \App\Services\AttendancePolicyService::formatDurationHHMM($workedMinutes)
                        : null;
                }

                return [
                    'employee_id'    => $attendance->employee_id,
                    'employee_name'  => $employee ? $employee->first_name . ' ' . $employee->last_name : 'Unknown',
                    'employee_code'  => $employee ? $employee->employee_code : '',
                    'status'         => $attendance->status,
                    'check_in'       => $attendance->check_in,
                    'check_out'      => $attendance->check_out,
                    'shift'          => $attendance->shift,
                    'overtime'       => $attendance->overtime,
                    'working_hours'  => $workingHours,
                ];
            });

        return response()->json(['data' => $attendances]);
    }

    // ---------- Rest of existing methods ----------

    public function store(Request $request)
    {
        $validated = $request->validate([
            'employee_id' => 'required|exists:employees,id',
            'date'        => 'required|date',
            'status'      => [
                'required',
                Rule::in([
                    'present', 'absent', 'leave', 'paid_leave', 'remote',
                    'late', 'on_time', 'half_day', 'holiday', 'time_off'
                ])
            ],
            'check_in'    => ['nullable', 'regex:/^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/'],
            'check_out'   => ['nullable', 'regex:/^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/'],
            'shift'       => 'nullable|string|max:100',
            'overtime'    => 'nullable|integer|min:0',
            'notes'       => 'nullable|string|max:1000',
            'device'      => 'nullable|string|max:50',
            'location'    => 'nullable|string|max:100',
        ]);

        $employee = Employee::findOrFail($validated['employee_id']);
        TenantContext::authorize($employee);

        $attendance = Attendance::updateOrCreate(
            [
                'employee_id' => $validated['employee_id'],
                'date'        => $validated['date'],
            ],
            $validated
        );

        $attendance->load('employee');
        return response()->json($this->formatAttendance($attendance), 201);
    }

    public function show($id)
    {
        $attendance = Attendance::with('employee')->findOrFail($id);
        if ($attendance->employee) {
            TenantContext::authorize($attendance->employee);
        }
        return response()->json($this->formatAttendance($attendance));
    }

    public function update(Request $request, $id)
    {
        $attendance = Attendance::with('employee')->findOrFail($id);
        if ($attendance->employee) {
            TenantContext::authorize($attendance->employee);
        }
        $validated = $request->validate([
            'status'      => [
                'sometimes',
                Rule::in([
                    'present', 'absent', 'leave', 'paid_leave', 'remote',
                    'late', 'on_time', 'half_day', 'holiday', 'time_off'
                ])
            ],
            'check_in'    => ['nullable', 'regex:/^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/'],
            'check_out'   => ['nullable', 'regex:/^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/'],
            'shift'       => 'nullable|string|max:100',
            'overtime'    => 'nullable|integer|min:0',
            'notes'       => 'nullable|string|max:1000',
            'device'      => 'nullable|string|max:50',
            'location'    => 'nullable|string|max:100',
        ]);

        $attendance->update($validated);
        $attendance->load('employee');
        return response()->json($this->formatAttendance($attendance));
    }

    public function destroy($id)
    {
        $attendance = Attendance::with('employee')->findOrFail($id);
        if ($attendance->employee) {
            TenantContext::authorize($attendance->employee);
        }
        $attendance->delete();
        return response()->noContent();
    }

    public function bulkUpdateStatus(Request $request)
    {
        $request->validate([
            'ids'    => 'required|array',
            'ids.*'  => 'exists:attendance,id',
            'status' => [
                'required',
                Rule::in([
                    'present', 'absent', 'leave', 'paid_leave', 'remote',
                    'late', 'on_time', 'half_day', 'holiday', 'time_off'
                ])
            ],
        ]);
        Attendance::whereIn('id', $request->ids)->update(['status' => $request->status]);
        return response()->json(['message' => 'Bulk status updated']);
    }

    public function bulkDelete(Request $request)
    {
        $request->validate([
            'ids'   => 'required|array',
            'ids.*' => 'exists:attendance,id',
        ]);
        Attendance::whereIn('id', $request->ids)->delete();
        return response()->json(['message' => 'Bulk deleted']);
    }

    private function formatAttendance($attendance): array
    {
        return [
            'id'            => $attendance->id,
            'employee_id'   => $attendance->employee_id,
            'date'          => $attendance->date->format('Y-m-d'),
            'status'        => $attendance->status,
            'check_in'      => $attendance->check_in,
            'check_out'     => $attendance->check_out,
            'shift'         => $attendance->shift,
            'overtime'      => $attendance->overtime,
            'notes'         => $attendance->notes,
            'device'        => $attendance->device,
            'location'      => $attendance->location,
            'employee_name' => $attendance->employee->first_name . ' ' . $attendance->employee->last_name,
            'employee_code' => $attendance->employee->employee_code,
            'employee'      => $attendance->employee->only(['id', 'first_name', 'last_name', 'employee_code']),
        ];
    }
}