<?php

namespace Tests\Feature;

use App\Models\Attendance;
use App\Models\BiometricDevice;
use App\Models\BiometricScan;
use App\Models\Company;
use App\Models\Employee;
use App\Models\EmployeeBiometricEnrollment;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BiometricAttendanceProductionRulesTest extends TestCase
{
    use RefreshDatabase;

    private function createDeviceAndEmployee(string $shiftStart = '09:00:00', string $shiftEnd = '18:00:00', int $grace = 15): array
    {
        $token = 'test-device-token-' . uniqid();
        $company = Company::factory()->create();
        $device = BiometricDevice::create([
            'company_id'       => $company->id,
            'device_uid'       => 'ESP32-DEV-' . uniqid(),
            'name'             => 'Gate Terminal',
            'firmware_version' => 'v1.1.0-prod',
            'api_token_hash'   => hash('sha256', $token),
        ]);

        $employee = Employee::create([
            'company_id'           => $company->id,
            'employee_code'        => 'EMP' . rand(100, 999),
            'first_name'           => 'Test',
            'last_name'            => 'User',
            'email'                => 'user' . uniqid() . '@example.test',
            'shift_start_time'     => $shiftStart,
            'shift_end_time'       => $shiftEnd,
            'grace_period_minutes' => $grace,
            'status'               => 'active',
        ]);

        EmployeeBiometricEnrollment::create([
            'company_id'          => $company->id,
            'biometric_device_id' => $device->id,
            'employee_id'         => $employee->id,
            'finger_slot_id'      => 10,
            'status'              => 'enrolled',
        ]);

        return [$token, $device, $employee];
    }

    public function test_first_scan_of_the_day_records_punch_in_and_marks_success_true(): void
    {
        [$token, $device, $employee] = $this->createDeviceAndEmployee('09:00:00', '18:00:00', 15);

        $response = $this->withToken($token)->postJson('/api/biometric/attendance', [
            'device_uid'  => $device->device_uid,
            'scan_time'   => now()->toIso8601String(),
            'employee_id' => 10, // slot 10
        ]);

        $response->assertOk()
            ->assertJson([
                'match'        => true,
                'success'      => true, // Triggers double beep on hardware
                'punch_type'   => 'IN',
                'is_duplicate' => false,
            ]);

        $attendance = Attendance::where('employee_id', $employee->id)->first();
        $this->assertNotNull($attendance);
        $this->assertNotNull($attendance->check_in);
        $this->assertNull($attendance->check_out);
    }

    public function test_immediate_duplicate_scan_within_3_minutes_returns_success_false(): void
    {
        [$token, $device, $employee] = $this->createDeviceAndEmployee();

        // First scan
        $this->withToken($token)->postJson('/api/biometric/attendance', [
            'device_uid'  => $device->device_uid,
            'scan_time'   => now()->toIso8601String(),
            'employee_id' => 10,
        ])->assertOk();

        // Second scan 10 seconds later (duplicate)
        $dupResponse = $this->withToken($token)->postJson('/api/biometric/attendance', [
            'device_uid'  => $device->device_uid,
            'scan_time'   => now()->addSeconds(10)->toIso8601String(),
            'employee_id' => 10,
        ]);

        $dupResponse->assertOk()
            ->assertJson([
                'match'        => true,
                'success'      => false, // Disables beep on hardware
                'is_duplicate' => true,
            ]);

        $attendance = Attendance::where('employee_id', $employee->id)->first();
        $this->assertNotNull($attendance->check_in);
        $this->assertNull($attendance->check_out);
    }

    public function test_mispunch_protection_prevents_checkout_within_5_minutes_of_checkin(): void
    {
        [$token, $device, $employee] = $this->createDeviceAndEmployee();

        // Pre-create check-in done 2 minutes ago
        $today = now()->toDateString();
        Attendance::create([
            'employee_id' => $employee->id,
            'date'        => $today,
            'check_in'    => now()->subMinutes(2)->format('H:i:s'),
            'status'      => 'present',
        ]);

        $response = $this->withToken($token)->postJson('/api/biometric/attendance', [
            'device_uid'  => $device->device_uid,
            'scan_time'   => now()->toIso8601String(),
            'employee_id' => 10,
        ]);

        $response->assertOk()
            ->assertJson([
                'match'        => true,
                'success'      => false, // No beep
                'status'       => 'mispunch_prevented',
                'is_duplicate' => true,
            ]);

        $attendance = Attendance::where('employee_id', $employee->id)->first();
        $this->assertNull($attendance->check_out);
    }

    public function test_valid_checkout_calculates_working_hours_and_half_day(): void
    {
        [$token, $device, $employee] = $this->createDeviceAndEmployee('09:00:00', '18:00:00');

        $today = '2026-11-26';
        Carbon::setTestNow(Carbon::parse("{$today} 13:00:00"));

        // Checked in at 10:00 AM (3 hours = 180 mins < 240 mins -> half_day)
        Attendance::create([
            'employee_id' => $employee->id,
            'date'        => $today,
            'check_in'    => '10:00:00',
            'status'      => 'present',
        ]);

        $response = $this->withToken($token)->postJson('/api/biometric/attendance', [
            'device_uid'  => $device->device_uid,
            'scan_time'   => Carbon::now()->toIso8601String(),
            'employee_id' => 10,
        ]);

        $response->assertOk()
            ->assertJson([
                'match'      => true,
                'success'    => true, // Double beep
                'punch_type' => 'OUT',
                'status'     => 'half_day',
            ]);

        $attendance = Attendance::where('employee_id', $employee->id)->first();
        $this->assertNotNull($attendance->check_out);
        $this->assertEquals('half_day', $attendance->status);

        Carbon::setTestNow();
    }

    public function test_valid_checkout_with_overtime_calculates_overtime_minutes(): void
    {
        [$token, $device, $employee] = $this->createDeviceAndEmployee('09:00:00', '17:00:00');

        $today = now()->toDateString();
        // Checked in at 09:00 (9 hours ago, shift ended at 17:00, now is 18:00 -> 60 mins OT)
        Carbon::setTestNow(Carbon::parse("{$today} 18:00:00"));

        Attendance::create([
            'employee_id' => $employee->id,
            'date'        => $today,
            'check_in'    => '09:00:00',
            'status'      => 'present',
        ]);

        $response = $this->withToken($token)->postJson('/api/biometric/attendance', [
            'device_uid'  => $device->device_uid,
            'scan_time'   => Carbon::now()->toIso8601String(),
            'employee_id' => 10,
        ]);

        $response->assertOk()
            ->assertJson([
                'match'      => true,
                'success'    => true,
                'punch_type' => 'OUT',
                'status'     => 'present',
            ]);

        $attendance = Attendance::where('employee_id', $employee->id)->first();
        $this->assertEquals('18:00:00', $attendance->check_out);
        $this->assertEquals(60, $attendance->overtime);

        Carbon::setTestNow(); // Reset test clock
    }

    public function test_unrecognized_finger_returns_422_with_success_false(): void
    {
        [$token, $device, $employee] = $this->createDeviceAndEmployee();

        $response = $this->withToken($token)->postJson('/api/biometric/attendance', [
            'device_uid'  => $device->device_uid,
            'scan_time'   => now()->toIso8601String(),
            'employee_id' => 9999, // Non-existent slot
        ]);

        $response->assertStatus(422)
            ->assertJson([
                'match'   => false,
                'success' => false, // Disables beep on hardware
            ]);
    }
}
