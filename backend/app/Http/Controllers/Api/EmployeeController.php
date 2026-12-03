<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Employee;
use App\Services\AttendancePolicyService;
use App\Services\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class EmployeeController extends Controller
{
    public function index(Request $request)
    {
        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            $request->filled('company_id') ? (int) $request->input('company_id') : null,
            ($request->filled('branch_id') && $request->input('branch_id') !== 'all') ? (int) $request->input('branch_id') : null
        );

        $query = Employee::with(['company', 'branch', 'reportingManager']);

        if ($scopedCompanyId !== null) {
            $query->where('company_id', $scopedCompanyId);
        }
        if ($scopedBranchId !== null) {
            $query->where('branch_id', $scopedBranchId);
        }

        if ($request->filled('department_id') && $request->input('department_id') !== 'all') {
            $query->where('department_id', (int) $request->input('department_id'));
        }

        if ($request->filled('search')) {
            $s = trim($request->input('search'));
            $query->where(function ($q) use ($s) {
                $q->where('first_name', 'like', "%{$s}%")
                  ->orWhere('last_name', 'like', "%{$s}%")
                  ->orWhere('employee_code', 'like', "%{$s}%")
                  ->orWhere('email', 'like', "%{$s}%");
            });
        }

        $perPage = min(max((int) $request->input('per_page', 15), 1), 100);
        return $query->orderBy('first_name')->paginate($perPage);
    }

    public function store(Request $request)
    {
        $data = $request->validate($this->validationRules());

        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            isset($data['company_id']) ? (int) $data['company_id'] : null,
            isset($data['branch_id']) ? (int) $data['branch_id'] : null
        );
        if ($scopedCompanyId !== null) {
            $data['company_id'] = $scopedCompanyId;
        }
        if ($scopedBranchId !== null) {
            $data['branch_id'] = $scopedBranchId;
        }

        $data = $this->normalizeShiftFields($data);
        $employee = Employee::create($data);

        return $employee->load(['company', 'branch', 'reportingManager']);
    }

    public function show(Employee $employee)
    {
        TenantContext::authorize($employee);
        return $employee->load(['company', 'branch', 'reportingManager']);
    }

    public function update(Request $request, Employee $employee)
    {
        TenantContext::authorize($employee);
        $data = $request->validate($this->validationRules($employee->id));

        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            isset($data['company_id']) ? (int) $data['company_id'] : null,
            isset($data['branch_id']) ? (int) $data['branch_id'] : null
        );
        if ($scopedCompanyId !== null) {
            $data['company_id'] = $scopedCompanyId;
        }
        if ($scopedBranchId !== null) {
            $data['branch_id'] = $scopedBranchId;
        }

        $data = $this->normalizeShiftFields($data);
        $employee->update($data);

        return $employee->fresh(['company', 'branch', 'reportingManager']);
    }

    public function destroy(Employee $employee)
    {
        TenantContext::authorize($employee);
        $employee->delete();
        return response()->noContent();
    }

    protected function validationRules($employeeId = null): array
    {
        $uniqueEmployeeCode = Rule::unique('employees', 'employee_code');
        $uniqueEmail = Rule::unique('employees', 'email');

        if ($employeeId) {
            $uniqueEmployeeCode->ignore($employeeId);
            $uniqueEmail->ignore($employeeId);
        }

        $reqStr = $employeeId ? 'sometimes|required' : 'required';
        $reqArr = $employeeId ? ['sometimes', 'required'] : ['required'];
        $timeRegex = 'regex:/^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/';

        return [
            'company_id'            => "{$reqStr}|exists:companies,id",
            'branch_id'             => 'nullable|exists:branches,id',
            'department_id'         => 'nullable|exists:departments,id',
            'designation_id'        => 'nullable|exists:designations,id',
            'reporting_manager_id'  => 'nullable|exists:employees,id',
            'employee_code'         => [...$reqArr, 'string', 'max:100', $uniqueEmployeeCode],
            'first_name'            => "{$reqStr}|string|max:100",
            'last_name'             => "{$reqStr}|string|max:100",
            'email'                 => [...$reqArr, 'email', 'max:255', $uniqueEmail],
            'phone'                 => "{$reqStr}|string|max:50",
            'gender'                => "{$reqStr}|in:Male,Female,Other",
            'date_of_birth'         => 'nullable|date',
            'blood_group'           => 'nullable|in:A+,A-,B+,B-,AB+,AB-,O+,O-',
            'marital_status'        => 'nullable|in:Single,Married,Divorced,Widowed',
            'employment_type'       => 'nullable|string|max:50',
            'work_location'         => 'nullable|string|max:100',
            'salary_type'           => 'nullable|in:Monthly,Daily,Hourly',
            'ctc'                   => 'nullable|numeric|min:0',
            'gross'                 => 'nullable|numeric|min:0',
            'basic'                 => 'nullable|numeric|min:0',
            'hra'                   => 'nullable|numeric|min:0',
            'da'                    => 'nullable|numeric|min:0',
            'allowances'            => 'nullable|numeric|min:0',
            'pf'                    => 'nullable|numeric|min:0',
            'esi'                   => 'nullable|numeric|min:0',
            'professional_tax'      => 'nullable|numeric|min:0',
            'tds'                   => 'nullable|numeric|min:0',
            'hourly_rate'           => 'nullable|numeric|min:0',
            'overtime_rate'         => 'nullable|numeric|min:0',
            'daily_rate'            => 'nullable|numeric|min:0',
            'shift_start_time'      => ['nullable', 'string', $timeRegex],
            'shift_end_time'        => ['nullable', 'string', $timeRegex],
            'grace_period_minutes'  => 'nullable|integer|min:0|max:240',
            'bank_details'          => 'nullable|string',
            'uan'                   => 'nullable|string|max:50',
            'esic_number'           => 'nullable|string|max:50',
            'pending_biometric_scan'           => 'boolean',
            'manual_attendance_approval'       => 'boolean',
            'gps_attendance'                   => 'boolean',
            'mobile_attendance'                => 'boolean',
            'web_attendance'                   => 'boolean',
            'shift_attendance'                 => 'boolean',
            'late_mark'                        => 'boolean',
            'early_exit'                       => 'boolean',
            'half_day'                         => 'boolean',
            'overtime'                         => 'boolean',
            'missed_punch'                     => 'boolean',
            'attendance_correction_request'    => 'boolean',
            'address'               => 'nullable|string',
            'emergency_contact'     => 'nullable|string',
            'family_details'        => 'nullable|string',
            'references'            => 'nullable|string',
            'education'             => 'nullable|string',
            'experience'            => 'nullable|string',
            'skills'                => 'nullable|string',
            'languages'             => 'nullable|string',
            'passport'              => 'nullable|string|max:50',
            'driving_license'       => 'nullable|string|max:50',
            'aadhaar'               => 'nullable|string|max:50',
            'pan'                   => 'nullable|string|max:50',
            'voter_id'              => 'nullable|string|max:50',
            'documents'             => 'nullable|string',
            'document_expiry'       => 'nullable|date',
            'joining_date'                      => "{$reqStr}|date",
            'confirmation_date'                 => 'nullable|date',
            'promotion_date'                    => 'nullable|date',
            'transfer_date'                     => 'nullable|date',
            'increment_date'                    => 'nullable|date',
            'suspension_date'                   => 'nullable|date',
            'exit_date'                         => 'nullable|date',
            'full_final_settlement_date'        => 'nullable|date',
            'status'                => "{$reqStr}|in:active,inactive,on-leave",
        ];
    }

    /**
     * Normalize H:i shift inputs into canonical H:i:s database time values.
     */
    protected function normalizeShiftFields(array $data): array
    {
        foreach (['shift_start_time', 'shift_end_time'] as $field) {
            if (array_key_exists($field, $data)) {
                $data[$field] = AttendancePolicyService::normalizeTime($data[$field]);
            }
        }

        return $data;
    }
}