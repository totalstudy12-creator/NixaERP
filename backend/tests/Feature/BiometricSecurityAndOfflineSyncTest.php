<?php

namespace Tests\Feature;

use App\Models\Attendance;
use App\Models\BiometricDevice;
use App\Models\BiometricScan;
use App\Models\Branch;
use App\Models\Company;
use App\Models\Employee;
use App\Models\EmployeeBiometricEnrollment;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BiometricSecurityAndOfflineSyncTest extends TestCase
{
    use RefreshDatabase;

    public function test_unauthenticated_caller_cannot_hijack_existing_paired_device_token(): void
    {
        $company = Company::factory()->create();
        $branch  = Branch::factory()->create(['company_id' => $company->id]);
        $originalToken = 'original-secret-device-token';

        $device = BiometricDevice::create([
            'company_id'       => $company->id,
            'branch_id'        => $branch->id,
            'device_uid'       => 'NIXA-BIO-001',
            'name'             => 'Pawapuri Gate',
            'firmware_version' => '2.0.0',
            'api_token_hash'   => hash('sha256', $originalToken),
        ]);

        // Unauthenticated attacker knowing device_uid and company_id must get 401
        $this->postJson('/api/biometric/device/register', [
            'device_uid'       => 'NIXA-BIO-001',
            'name'             => 'Hijacked',
            'company_id'       => $company->id,
            'branch_id'        => $branch->id,
            'firmware_version' => '2.0.0',
        ])->assertUnauthorized();

        // Original token must remain intact
        $device->refresh();
        $this->assertSame(hash('sha256', $originalToken), $device->api_token_hash);

        // Device presenting its own current token CAN rotate cleanly
        $this->withToken($originalToken)->postJson('/api/biometric/device/register', [
            'device_uid'       => 'NIXA-BIO-001',
            'name'             => 'Pawapuri Gate',
            'company_id'       => $company->id,
            'branch_id'        => $branch->id,
            'firmware_version' => '2.0.1',
        ])->assertOk()->assertJsonStructure(['device_id', 'device_token', 'company_id', 'branch_id']);
    }

    public function test_firmware_cannot_reassign_company_or_branch_on_existing_device(): void
    {
        $company1 = Company::factory()->create();
        $company2 = Company::factory()->create();
        $branch1  = Branch::factory()->create(['company_id' => $company1->id]);
        $branch1b = Branch::factory()->create(['company_id' => $company1->id]);
        $branch2  = Branch::factory()->create(['company_id' => $company2->id]);

        $device = BiometricDevice::create([
            'company_id'       => $company1->id,
            'branch_id'        => $branch1->id,
            'device_uid'       => 'NIXA-BIO-002',
            'name'             => 'Branch 1 Unit',
            'firmware_version' => '2.0.0',
            'api_token_hash'   => hash('sha256', 'tok-2'),
        ]);

        // Spoofed company_id using provisioning key -> 403 Forbidden
        $this->withHeader('X-Provisioning-Key', 'nixa_bio_hw_provision_key_v1')
            ->postJson('/api/biometric/device/register', [
                'device_uid'       => 'NIXA-BIO-002',
                'name'             => 'Branch 1 Unit',
                'company_id'       => $company2->id,
                'branch_id'        => $branch2->id,
                'firmware_version' => '2.0.0',
            ])->assertForbidden();

        // Spoofed branch_id within same company -> 403 Forbidden
        $this->withHeader('X-Provisioning-Key', 'nixa_bio_hw_provision_key_v1')
            ->postJson('/api/biometric/device/register', [
                'device_uid'       => 'NIXA-BIO-002',
                'name'             => 'Branch 1 Unit',
                'company_id'       => $company1->id,
                'branch_id'        => $branch1b->id,
                'firmware_version' => '2.0.0',
            ])->assertForbidden();

        $device->refresh();
        $this->assertSame($company1->id, $device->company_id);
        $this->assertSame($branch1->id, $device->branch_id);
    }

    public function test_attendance_rejects_unmapped_slot_without_cross_tenant_employee_lookup(): void
    {
        $company1 = Company::factory()->create();
        $company2 = Company::factory()->create();
        $branch1  = Branch::factory()->create(['company_id' => $company1->id]);
        $branch2  = Branch::factory()->create(['company_id' => $company2->id]);

        // Create an employee in Company 2 whose DB ID might match an unmapped slot ID on Company 1's device
        $foreignEmployee = Employee::create([
            'company_id'    => $company2->id,
            'branch_id'     => $branch2->id,
            'employee_code' => 'C2-001',
            'first_name'    => 'Foreign',
            'last_name'     => 'Emp',
            'email'         => 'foreign@example.test',
            'status'        => 'active',
        ]);

        $token = 'c1-device-token';
        $device = BiometricDevice::create([
            'company_id'       => $company1->id,
            'branch_id'        => $branch1->id,
            'device_uid'       => 'NIXA-BIO-C1',
            'name'             => 'C1 Terminal',
            'firmware_version' => '2.0.0',
            'api_token_hash'   => hash('sha256', $token),
        ]);

        // Device reports sensor slot matching $foreignEmployee->id (not enrolled on this device)
        $this->withToken($token)->postJson('/api/biometric/attendance', [
            'device_uid'  => 'NIXA-BIO-C1',
            'scan_time'   => now()->toIso8601String(),
            'employee_id' => $foreignEmployee->id,
        ])->assertStatus(422)->assertJson(['match' => false, 'success' => false]);

        $this->assertDatabaseCount('attendances', 0);
    }

    public function test_admin_enrollment_blocks_cross_company_and_cross_branch_employees(): void
    {
        $company1 = Company::factory()->create();
        $company2 = Company::factory()->create();
        $branch1  = Branch::factory()->create(['company_id' => $company1->id]);
        $branch1b = Branch::factory()->create(['company_id' => $company1->id]);
        $branch2  = Branch::factory()->create(['company_id' => $company2->id]);

        $role = Role::create(['name' => 'Biometric Branch Admin']);
        $permEnroll = Permission::create(['name' => 'biometric.fingerprints.enroll']);
        $permView   = Permission::create(['name' => 'biometric.devices.view']);
        $role->permissions()->attach([$permEnroll->id, $permView->id]);

        $admin1 = User::create([
            'name'       => 'Admin C1 B1',
            'email'      => 'adminc1b1@example.test',
            'password'   => 'password',
            'company_id' => $company1->id,
            'branch_id'  => $branch1->id,
        ]);
        $admin1->roles()->attach($role->id);
        Sanctum::actingAs($admin1);

        $deviceC1 = BiometricDevice::create([
            'company_id'       => $company1->id,
            'branch_id'        => $branch1->id,
            'device_uid'       => 'NIXA-C1-B1',
            'name'             => 'C1 B1 Reader',
            'firmware_version' => '2.0.0',
        ]);

        $deviceC2 = BiometricDevice::create([
            'company_id'       => $company2->id,
            'branch_id'        => $branch2->id,
            'device_uid'       => 'NIXA-C2-B2',
            'name'             => 'C2 B2 Reader',
            'firmware_version' => '2.0.0',
        ]);

        $empOtherBranch = Employee::create([
            'company_id'    => $company1->id,
            'branch_id'     => $branch1b->id,
            'employee_code' => 'C1B2-01',
            'first_name'    => 'Other',
            'last_name'     => 'Branch',
            'email'         => 'otherbranch@example.test',
            'status'        => 'active',
        ]);

        // Cannot inspect or enroll onto another company's device
        $this->getJson("/api/biometric/devices/{$deviceC2->id}")->assertForbidden();

        // Cannot enroll employee from Branch 1B onto Branch 1 device
        $this->postJson("/api/biometric/devices/{$deviceC1->id}/enroll-fingerprint", [
            'employee_id' => $empOtherBranch->id,
        ])->assertForbidden();
    }

    public function test_offline_attendance_sync_preserves_true_timestamps_and_is_idempotent(): void
    {
        $company = Company::factory()->create();
        $branch  = Branch::factory()->create(['company_id' => $company->id]);
        $token   = 'offline-dev-token';

        $device = BiometricDevice::create([
            'company_id'       => $company->id,
            'branch_id'        => $branch->id,
            'device_uid'       => 'NIXA-OFF-001',
            'name'             => 'Offline Terminal',
            'firmware_version' => '2.0.0',
            'api_token_hash'   => hash('sha256', $token),
        ]);

        $employee = Employee::create([
            'company_id'           => $company->id,
            'branch_id'            => $branch->id,
            'employee_code'        => 'EMP-OFF-1',
            'first_name'           => 'Offline',
            'last_name'            => 'Worker',
            'email'                => 'offworker@example.test',
            'shift_start_time'     => '09:00:00',
            'shift_end_time'       => '18:00:00',
            'grace_period_minutes' => 15,
            'status'               => 'active',
        ]);

        EmployeeBiometricEnrollment::create([
            'company_id'          => $company->id,
            'branch_id'           => $branch->id,
            'biometric_device_id' => $device->id,
            'employee_id'         => $employee->id,
            'finger_slot_id'      => 7,
            'status'              => 'enrolled',
        ]);

        // Suppose sync happens at 2026-12-03 20:00 IST for an earlier IN at 09:05 & OUT at 18:30
        Carbon::setTestNow(Carbon::parse('2026-12-03 20:00:00', 'Asia/Kolkata'));

        $response = $this->withToken($token)->postJson('/api/biometric/offline/sync', [
            'device_uid' => 'NIXA-OFF-001',
            'scans'      => [
                [
                    'employee_id'     => 7,
                    'scan_time'       => '2026-12-03T18:30:00+05:30',
                    'scan_type'       => 'fingerprint',
                    'client_event_id' => 'NIXA-OFF-001:7:out',
                ],
                [
                    'employee_id'     => 7,
                    'scan_time'       => '2026-12-03T09:05:00+05:30',
                    'scan_type'       => 'fingerprint',
                    'client_event_id' => 'NIXA-OFF-001:7:in',
                ],
            ],
        ]);

        $response->assertOk()->assertJson([
            'synced_count' => 2,
            'failed_count' => 0,
        ]);

        $attendance = Attendance::where('employee_id', $employee->id)->whereDate('date', '2026-12-03')->firstOrFail();
        $this->assertSame('09:05:00', $attendance->check_in);
        $this->assertSame('18:30:00', $attendance->check_out);
        $this->assertSame(30, $attendance->overtime);

        // Replaying the exact same client_event_id via /biometric/attendance must be idempotent
        $replay = $this->withToken($token)->postJson('/api/biometric/attendance', [
            'device_uid'      => 'NIXA-OFF-001',
            'employee_id'     => 7,
            'scan_time'       => '2026-12-03T09:05:00+05:30',
            'client_event_id' => 'NIXA-OFF-001:7:in',
        ]);

        $replay->assertOk()->assertJson([
            'idempotent_replay' => true,
            'status'            => 'already_synced',
        ]);
        $this->assertSame(2, BiometricScan::where('biometric_device_id', $device->id)->count());

        Carbon::setTestNow();
    }

    public function test_authorized_user_can_poll_realtime_command_status_and_delete_device_within_tenant(): void
    {
        $company1 = Company::factory()->create();
        $company2 = Company::factory()->create();
        $branch1  = Branch::factory()->create(['company_id' => $company1->id]);
        $branch2  = Branch::factory()->create(['company_id' => $company2->id]);

        $role = Role::create(['name' => 'Biometric Operator']);
        $pView   = Permission::create(['name' => 'biometric.devices.view']);
        $pEnroll = Permission::create(['name' => 'biometric.fingerprints.enroll']);
        $pDelete = Permission::create(['name' => 'biometric.devices.delete']);
        $role->permissions()->attach([$pView->id, $pEnroll->id, $pDelete->id]);

        $user1 = User::create([
            'name'       => 'Operator C1',
            'email'      => 'operator1@example.test',
            'password'   => 'password',
            'company_id' => $company1->id,
            'branch_id'  => $branch1->id,
        ]);
        $user1->roles()->attach($role->id);
        Sanctum::actingAs($user1);

        $emp1 = Employee::create([
            'company_id'    => $company1->id,
            'branch_id'     => $branch1->id,
            'employee_code' => 'OP-1',
            'first_name'    => 'Suraj',
            'last_name'     => 'Kumar',
            'email'         => 'suraj-op@example.test',
            'status'        => 'active',
        ]);

        $dev1 = BiometricDevice::create([
            'company_id'       => $company1->id,
            'branch_id'        => $branch1->id,
            'device_uid'       => 'NIXA-POLL-1',
            'name'             => 'Main Terminal',
            'firmware_version' => '2.0.0',
        ]);
        $dev2 = BiometricDevice::create([
            'company_id'       => $company2->id,
            'branch_id'        => $branch2->id,
            'device_uid'       => 'NIXA-POLL-2',
            'name'             => 'Foreign Terminal',
            'firmware_version' => '2.0.0',
        ]);

        $enrollRes = $this->postJson("/api/biometric/devices/{$dev1->id}/enroll-fingerprint", [
            'employee_id' => $emp1->id,
        ])->assertOk();

        $cmdId = $enrollRes->json('command_id');

        $this->getJson("/api/biometric/devices/{$dev1->id}/commands/{$cmdId}")
            ->assertOk()
            ->assertJson([
                'uuid'         => $cmdId,
                'command_type' => 'enroll_fingerprint',
                'status'       => 'pending',
            ]);

        // Cross-tenant delete must be forbidden
        $this->deleteJson("/api/biometric/devices/{$dev2->id}")->assertForbidden();

        // Deleting own tenant device works cleanly with biometric.devices.delete
        $this->deleteJson("/api/biometric/devices/{$dev1->id}")->assertOk();
        $this->assertDatabaseMissing('biometric_devices', ['id' => $dev1->id]);
    }
}
