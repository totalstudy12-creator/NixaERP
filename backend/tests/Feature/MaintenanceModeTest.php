<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Customer;
use App\Models\MaintenanceAuditLog;
use App\Models\MaintenanceSetting;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Database\Seeders\CanonicalPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class MaintenanceModeTest extends TestCase
{
    use RefreshDatabase;

    private Company $company;
    private User $adminUser;
    private User $staffUser;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(CanonicalPermissionsSeeder::class);

        $this->company = Company::create([
            'name'   => 'NixaERP Test Co',
            'code'   => 'NIXA-MNT',
            'email'  => 'ops@nixaerp.test',
            'active' => true,
        ]);

        $adminRole = Role::where('name', 'Admin')->firstOrFail();
        $this->adminUser = User::factory()->create([
            'company_id' => $this->company->id,
            'status'     => 'active',
        ]);
        $this->adminUser->roles()->sync([$adminRole->id]);

        $staffRole = Role::firstOrCreate(['name' => 'Maintenance Test Staff']);
        $viewCustomersPerm = Permission::where('name', 'customers.view')->first()
            ?? Permission::firstOrCreate(['name' => 'customers.view', 'group' => 'Customers']);
        $createCustomersPerm = Permission::where('name', 'customers.create')->first()
            ?? Permission::firstOrCreate(['name' => 'customers.create', 'group' => 'Customers']);
        $staffRole->permissions()->sync([$viewCustomersPerm->id, $createCustomersPerm->id]);

        $this->staffUser = User::factory()->create([
            'company_id' => $this->company->id,
            'status'     => 'active',
        ]);
        $this->staffUser->roles()->sync([$staffRole->id]);
    }

    public function test_public_status_and_rbac_protection_on_admin_endpoints(): void
    {
        $public = $this->getJson('/api/maintenance/status');
        $public->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.enabled', false)
            ->assertJsonPath('data.mode', 'normal');

        // Standard staff cannot access maintenance admin endpoints
        Sanctum::actingAs($this->staffUser);
        $this->getJson('/api/system/maintenance/overview')->assertStatus(403);
        $this->postJson('/api/system/maintenance/enable', ['mode' => 'full'])->assertStatus(403);
        $this->postJson('/api/system/maintenance/disable')->assertStatus(403);
        $this->getJson('/api/system/maintenance/history')->assertStatus(403);
    }

    public function test_full_maintenance_blocks_staff_allows_auth_and_enforces_rbac_for_bypass(): void
    {
        // Admin enables full maintenance with XSS payload test in message
        Sanctum::actingAs($this->adminUser);
        $estEnd = now('UTC')->addHours(2)->toIso8601String();
        $res = $this->postJson('/api/system/maintenance/enable', [
            'mode'                    => 'full',
            'title'                   => '<script>alert(1)</script>Database Upgrade',
            'message'                 => '<b>Upgrading</b> indices safely.',
            'estimated_completion_at' => $estEnd,
            'reason'                  => 'Index optimization',
        ]);
        $res->assertOk();

        // Public status sanitizes HTML/script tags and returns Retry-After metadata
        $pub = $this->getJson('/api/maintenance/status');
        $pub->assertOk()
            ->assertJsonPath('data.enabled', true)
            ->assertJsonPath('data.mode', 'full')
            ->assertJsonPath('data.title', 'alert(1)Database Upgrade')
            ->assertJsonPath('data.message', 'Upgrading indices safely.');

        // Staff user is blocked from ERP APIs with 503 SYSTEM_MAINTENANCE + Retry-After header
        Sanctum::actingAs($this->staffUser);
        $blocked = $this->getJson('/api/customers');
        $blocked->assertStatus(503)
            ->assertJsonPath('code', 'SYSTEM_MAINTENANCE')
            ->assertJsonPath('data.mode', 'full');
        $this->assertNotNull($blocked->headers->get('Retry-After'));

        // Auth /me & health /status remain accessible so clients know login/bypass state
        $this->getJson('/api/status')->assertOk();
        $this->getJson('/api/auth/me')->assertOk();

        // Grant ONLY system.maintenance.bypass (without invoices.view) to verify bypass != super-admin
        $bypassRole = Role::firstOrCreate(['name' => 'Bypass Only Technician']);
        $bypassPerm = Permission::where('name', 'system.maintenance.bypass')->firstOrFail();
        $bypassRole->permissions()->sync([$bypassPerm->id]);
        $techUser = User::factory()->create([
            'company_id' => $this->company->id,
            'status'     => 'active',
        ]);
        $techUser->roles()->sync([$bypassRole->id]);

        Sanctum::actingAs($techUser);
        // Passes maintenance middleware, but still gets 403 from RBAC CheckPermission!
        $this->getJson('/api/system/maintenance/overview')->assertStatus(403);

        // Admin with full permissions bypasses maintenance and can disable it
        Sanctum::actingAs($this->adminUser);
        $this->getJson('/api/customers')->assertOk();
        $this->postJson('/api/system/maintenance/disable', ['reason' => 'Completed'])->assertOk();

        $this->assertDatabaseHas('maintenance_audit_logs', ['event' => 'maintenance_activated']);
        $this->assertDatabaseHas('maintenance_audit_logs', ['event' => 'bypass_access']);
        $this->assertDatabaseHas('maintenance_audit_logs', ['event' => 'unauthorized_access_blocked']);
        $this->assertDatabaseHas('maintenance_audit_logs', ['event' => 'maintenance_disabled']);
    }

    public function test_read_only_mode_allows_gets_and_blocks_writes(): void
    {
        Sanctum::actingAs($this->adminUser);
        $this->postJson('/api/system/maintenance/enable', [
            'mode'   => 'read_only',
            'reason' => 'Audit verification',
        ])->assertOk();

        // Staff can still GET permitted resources
        Sanctum::actingAs($this->staffUser);
        $this->getJson('/api/customers')->assertOk();

        // Staff POST/PUT/DELETE writes are blocked with 503 SYSTEM_READ_ONLY
        $writeBlocked = $this->postJson('/api/customers', [
            'name' => 'Should Be Blocked',
        ]);
        $writeBlocked->assertStatus(503)
            ->assertJsonPath('code', 'SYSTEM_READ_ONLY');

        // Admin with bypass can still write
        Sanctum::actingAs($this->adminUser);
        $this->postJson('/api/system/maintenance/disable')->assertOk();
    }

    public function test_scheduled_maintenance_prevents_overlaps_and_auto_evaluates_window(): void
    {
        Sanctum::actingAs($this->adminUser);

        $start1 = now('Asia/Kolkata')->addHours(2)->format('Y-m-d H:i:s');
        $end1 = now('Asia/Kolkata')->addHours(4)->format('Y-m-d H:i:s');

        $this->postJson('/api/system/maintenance/schedules', [
            'title'                  => 'Nightly Upgrade',
            'message'                => 'Scheduled upgrade',
            'mode'                   => 'full',
            'start_at'               => $start1,
            'end_at'                 => $end1,
            'timezone'               => 'Asia/Kolkata',
            'auto_restore'           => true,
            'notify_advance_minutes' => 150,
            'notify_channels'        => ['in_app'],
        ])->assertCreated();

        // Overlapping window must be rejected with 422
        $this->postJson('/api/system/maintenance/schedules', [
            'title'    => 'Conflicting Window',
            'mode'     => 'read_only',
            'start_at' => now('Asia/Kolkata')->addHours(3)->format('Y-m-d H:i:s'),
            'end_at'   => now('Asia/Kolkata')->addHours(5)->format('Y-m-d H:i:s'),
            'timezone' => 'Asia/Kolkata',
        ])->assertStatus(422);

        // Running sync command sends advance notice once (within 150 mins before start)
        Artisan::call('system:maintenance:sync');
        $this->assertDatabaseHas('notifications', [
            'type'          => 'App\\Notifications\\SystemMaintenanceNotification',
            'notifiable_id' => $this->staffUser->id,
        ]);

        // Authoritative time-window enforcement even if cron hasn't activated the row yet
        $setting = MaintenanceSetting::first();
        $setting->update([
            'is_enabled'         => true,
            'mode'               => 'full',
            'scheduled_end_at'   => now('UTC')->subMinute(),
            'auto_restore'       => true,
        ]);
        Cache::flush();

        // Expired scheduled_end_at with auto_restore=true immediately restores normal access
        Sanctum::actingAs($this->staffUser);
        $this->getJson('/api/customers')->assertOk();
    }

    public function test_emergency_cli_command_disables_maintenance_and_records_audit(): void
    {
        Sanctum::actingAs($this->adminUser);
        $this->postJson('/api/system/maintenance/enable', [
            'mode'   => 'full',
            'reason' => 'Emergency test',
        ])->assertOk();

        $exitCode = Artisan::call('system:maintenance:disable', [
            '--force'  => true,
            '--reason' => 'CLI unit test recovery',
        ]);

        $this->assertSame(0, $exitCode);
        $this->assertDatabaseHas('maintenance_settings', [
            'is_enabled' => false,
            'mode'       => 'normal',
        ]);
        $this->assertTrue(MaintenanceAuditLog::where('event', 'emergency_recovery')->exists());
    }
}
