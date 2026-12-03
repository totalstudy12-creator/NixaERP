<?php

namespace Tests\Feature;

use App\Models\Attendance;
use App\Models\BiometricDevice;
use App\Models\Branch;
use App\Models\Company;
use App\Models\Employee;
use App\Models\EmployeeBiometricEnrollment;
use App\Models\Payroll;
use App\Models\Setting;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AttendanceShiftAndPayrollIntegrationTest extends TestCase
{
    use RefreshDatabase;
    use InteractsWithPermissions;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function createTenantContext(): array
    {
        $company = Company::factory()->create();
        $branch = Branch::create([
            'company_id' => $company->id,
            'name'       => 'Main Branch',
            'code'       => 'MAIN-1',
            'is_active'  => true,
        ]);

        $user = User::factory()->create([
            'company_id' => $company->id,
            'branch_id'  => $branch->id,
        ]);

        return [$company, $branch, $user];
    }

    private function createDeviceWithEnrollment(Company $company, Branch $branch, Employee $employee, int $slotId = 1): array
    {
        $token = 'test-device-token-' . $employee->id . '-' . $slotId;

        $device = BiometricDevice::create([
            'company_id'     => $company->id,
            'branch_id'      => $branch->id,
            'device_uid'     => 'NIXA-TEST-' . $employee->id . '-' . $slotId,
            'name'           => 'Test Terminal',
            'api_token_hash' => hash('sha256', $token),
            'status'         => 'online',
        ]);

        EmployeeBiometricEnrollment::create([
            'company_id'          => $company->id,
            'branch_id'           => $branch->id,
            'biometric_device_id' => $device->id,
            'employee_id'         => $employee->id,
            'finger_slot_id'      => $slotId,
            'finger_label'        => 'Right Index',
            'status'              => 'enrolled',
            'enrolled_at'         => now(),
        ]);

        return [$token, $device];
    }

    public function test_employee_partial_shift_update_saves_and_normalizes_shift_fields(): void
    {
        [$company, $branch, $user] = $this->createTenantContext();
        $employee = Employee::factory()->create([
            'company_id' => $company->id,
            'branch_id'  => $branch->id,
        ]);

        $this->actingAsWithPermissions($user, ['edit employees']);

        // Exact partial payload style sent from HrPayrollPage.tsx Shift Settings
        $response = $this->putJson("/api/employees/{$employee->id}", [
            'shift_start_time'     => '10:00',
            'shift_end_time'       => '19:00',
            'grace_period_minutes' => 20,
            'hourly_rate'          => 250,
            'overtime_rate'        => 375,
            'daily_rate'           => 2000,
        ]);

        $response->assertOk()
            ->assertJsonPath('shift_start_time', '10:00:00')
            ->assertJsonPath('shift_end_time', '19:00:00')
            ->assertJsonPath('grace_period_minutes', 20);

        $this->assertDatabaseHas('employees', [
            'id'                   => $employee->id,
            'shift_start_time'     => '10:00:00',
            'shift_end_time'       => '19:00:00',
            'grace_period_minutes' => 20,
        ]);
    }

    public function test_biometric_scan_uses_saved_grace_period_and_company_half_day_setting(): void
    {
        [$company, $branch, $user] = $this->createTenantContext();

        Setting::create([
            'key'      => 'half_day_hours',
            'value'    => '5',
            'scope'    => 'company',
            'scope_id' => $company->id,
        ]);

        $lenientGraceEmp = Employee::factory()->create([
            'company_id'           => $company->id,
            'branch_id'            => $branch->id,
            'shift_start_time'     => '10:00:00',
            'shift_end_time'       => '19:00:00',
            'grace_period_minutes' => 20,
        ]);

        $strictGraceEmp = Employee::factory()->create([
            'company_id'           => $company->id,
            'branch_id'            => $branch->id,
            'shift_start_time'     => '10:00:00',
            'shift_end_time'       => '19:00:00',
            'grace_period_minutes' => 10,
        ]);

        [$token1, $device1] = $this->createDeviceWithEnrollment($company, $branch, $lenientGraceEmp, 1);
        [$token2, $device2] = $this->createDeviceWithEnrollment($company, $branch, $strictGraceEmp, 2);

        $scanIn = Carbon::parse('2026-12-03 10:18:00');
        Carbon::setTestNow($scanIn);

        $resp1 = $this->withToken($token1)->postJson('/api/biometric/attendance', [
            'device_uid'  => $device1->device_uid,
            'scan_time'   => $scanIn->toIso8601String(),
            'employee_id' => 1,
        ]);
        $resp1->assertOk()->assertJson(['punch_type' => 'IN', 'status' => 'present']);

        $resp2 = $this->withToken($token2)->postJson('/api/biometric/attendance', [
            'device_uid'  => $device2->device_uid,
            'scan_time'   => $scanIn->toIso8601String(),
            'employee_id' => 2,
        ]);
        $resp2->assertOk()->assertJson(['punch_type' => 'IN', 'status' => 'late']);

        // Lenient employee leaves after 4.5 hours (< 5h company half_day_hours setting -> half_day)
        $scanOut = Carbon::parse('2026-12-03 14:48:00');
        Carbon::setTestNow($scanOut);

        $outResp = $this->withToken($token1)->postJson('/api/biometric/attendance', [
            'device_uid'  => $device1->device_uid,
            'scan_time'   => $scanOut->toIso8601String(),
            'employee_id' => 1,
        ]);
        $outResp->assertOk()->assertJson(['punch_type' => 'OUT', 'status' => 'half_day']);
    }

    public function test_overnight_shift_biometric_checkin_and_next_morning_checkout(): void
    {
        [$company, $branch] = $this->createTenantContext();

        $nightEmployee = Employee::factory()->create([
            'company_id'           => $company->id,
            'branch_id'            => $branch->id,
            'shift_start_time'     => '22:00:00',
            'shift_end_time'       => '06:00:00',
            'grace_period_minutes' => 15,
        ]);

        [$token, $device] = $this->createDeviceWithEnrollment($company, $branch, $nightEmployee, 5);

        $checkInTime = Carbon::parse('2026-12-02 22:10:00');
        Carbon::setTestNow($checkInTime);

        $inResp = $this->withToken($token)->postJson('/api/biometric/attendance', [
            'device_uid'  => $device->device_uid,
            'scan_time'   => $checkInTime->toIso8601String(),
            'employee_id' => 5,
        ]);
        $inResp->assertOk()->assertJson(['punch_type' => 'IN', 'status' => 'present']);

        // Next morning check-out at 07:00 (+60m overtime past 06:00 shift end)
        $checkOutTime = Carbon::parse('2026-12-03 07:00:00');
        Carbon::setTestNow($checkOutTime);

        $outResp = $this->withToken($token)->postJson('/api/biometric/attendance', [
            'device_uid'  => $device->device_uid,
            'scan_time'   => $checkOutTime->toIso8601String(),
            'employee_id' => 5,
        ]);
        $outResp->assertOk()->assertJson(['punch_type' => 'OUT', 'status' => 'present']);

        // Must close yesterday's row rather than creating a bogus second row for 2026-12-03
        $this->assertSame(1, Attendance::where('employee_id', $nightEmployee->id)->count());

        $record = Attendance::where('employee_id', $nightEmployee->id)->firstOrFail();
        $this->assertSame('2026-12-02', $record->date->format('Y-m-d'));
        $this->assertSame('22:10:00', $record->check_in);
        $this->assertSame('07:00:00', $record->check_out);
        $this->assertSame(60, (int) $record->overtime);
    }

    public function test_today_employees_parses_seconds_and_today_summary_counts_half_day(): void
    {
        [$company, $branch, $user] = $this->createTenantContext();
        $today = Carbon::parse('2026-12-03 18:30:00');
        Carbon::setTestNow($today);

        $presentEmp = Employee::factory()->create([
            'company_id' => $company->id,
            'branch_id'  => $branch->id,
        ]);
        $halfDayEmp = Employee::factory()->create([
            'company_id' => $company->id,
            'branch_id'  => $branch->id,
        ]);

        Attendance::create([
            'employee_id' => $presentEmp->id,
            'date'        => $today->toDateString(),
            'status'      => 'present',
            'check_in'    => '09:30:00',
            'check_out'   => '18:15:00',
        ]);
        Attendance::create([
            'employee_id' => $halfDayEmp->id,
            'date'        => $today->toDateString(),
            'status'      => 'half_day',
            'check_in'    => '09:30:00',
            'check_out'   => '12:45:00',
        ]);

        $this->actingAsWithPermissions($user, [
            'view today attendance summary',
            'view today employees attendance',
        ]);

        $summaryResp = $this->getJson('/api/attendance/today-summary');
        $summaryResp->assertOk()->assertJson([
            'present'  => 1,
            'half_day' => 1,
            'absent'   => 0,
            'late'     => 0,
            'on_leave' => 0,
        ]);

        $employeesResp = $this->getJson('/api/attendance/today-employees');
        $employeesResp->assertOk();

        $rows = collect($employeesResp->json('data'));
        $presentRow = $rows->firstWhere('employee_id', $presentEmp->id);
        $halfDayRow = $rows->firstWhere('employee_id', $halfDayEmp->id);

        $this->assertSame('08:45', $presentRow['working_hours']);
        $this->assertSame('03:15', $halfDayRow['working_hours']);
    }

    public function test_run_payroll_computes_worked_hours_late_deduction_and_overtime_from_biometric_attendances(): void
    {
        [$company, $branch, $user] = $this->createTenantContext();

        $employee = Employee::factory()->create([
            'company_id'           => $company->id,
            'branch_id'            => $branch->id,
            'basic'                => 30000,
            'shift_start_time'     => '09:00:00',
            'shift_end_time'       => '17:00:00',
            'grace_period_minutes' => 15,
            'hourly_rate'          => null,
            'overtime_rate'        => null,
        ]);

        // Day 1: Present + 60m overtime
        Attendance::create([
            'employee_id' => $employee->id,
            'date'        => '2026-08-03',
            'status'      => 'present',
            'check_in'    => '09:00:00',
            'check_out'   => '18:00:00',
            'overtime'    => 60,
        ]);

        // Day 2: Late by 30 mins past 09:15 grace deadline
        Attendance::create([
            'employee_id' => $employee->id,
            'date'        => '2026-08-04',
            'status'      => 'late',
            'check_in'    => '09:45:00',
            'check_out'   => '17:00:00',
            'overtime'    => 0,
        ]);

        // Day 3: Half day (3 hours worked)
        Attendance::create([
            'employee_id' => $employee->id,
            'date'        => '2026-08-05',
            'status'      => 'half_day',
            'check_in'    => '09:00:00',
            'check_out'   => '12:00:00',
            'overtime'    => 0,
        ]);

        $this->actingAsWithPermissions($user, ['run payroll']);

        $response = $this->postJson('/api/payroll/run', [
            'employee_id' => $employee->id,
            'pay_period'  => '2026-08',
        ]);

        $response->assertStatus(201);

        $payroll = Payroll::where('employee_id', $employee->id)
            ->where('pay_period', '2026-08')
            ->firstOrFail();

        $this->assertSame(2, (int) $payroll->present);
        $this->assertSame(1, (int) $payroll->half_day);
        $this->assertSame(1, (int) $payroll->late);
        $this->assertGreaterThan(0, (int) $payroll->worked_hours);
        $this->assertSame(1, (int) $payroll->overtime_hours);
        $this->assertGreaterThan(0, (float) $payroll->overtime);
        $this->assertGreaterThan(0, (float) $payroll->late_deduction);

        // Verify attendance breakdown carries real worked_seconds, late_seconds, overtime_seconds
        $breakdown = is_string($payroll->attendance_breakdown)
            ? json_decode($payroll->attendance_breakdown, true)
            : $payroll->attendance_breakdown;

        $this->assertSame(3600, (int) ($breakdown['2026-08-03']['overtime_seconds'] ?? 0));
        $this->assertSame(1800, (int) ($breakdown['2026-08-04']['late_seconds'] ?? 0));
        $this->assertSame(10800, (int) ($breakdown['2026-08-05']['worked_seconds'] ?? 0));
    }
}
