<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\DiagnosticsAuditLog;
use App\Models\DiagnosticsEvent;
use App\Models\DiagnosticsSetting;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Services\DiagnosticsService;
use Database\Seeders\CanonicalPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ProductionDiagnosticsTest extends TestCase
{
    use RefreshDatabase;

    private Company $companyA;
    private Company $companyB;
    private User $superAdmin;
    private User $staffUser;
    private User $companyBViewer;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(CanonicalPermissionsSeeder::class);

        $this->companyA = Company::create([
            'name' => 'Alpha ERP', 'code' => 'ALPHA', 'email' => 'a@nixa.test', 'active' => true,
        ]);
        $this->companyB = Company::create([
            'name' => 'Beta ERP', 'code' => 'BETA', 'email' => 'b@nixa.test', 'active' => true,
        ]);

        $adminRole = Role::where('name', 'Admin')->firstOrFail();
        $this->superAdmin = User::factory()->create(['company_id' => $this->companyA->id, 'status' => 'active']);
        $this->superAdmin->roles()->sync([$adminRole->id]);

        $staffRole = Role::firstOrCreate(['name' => 'Diagnostics Test Staff']);
        $this->staffUser = User::factory()->create(['company_id' => $this->companyA->id, 'status' => 'active']);
        $this->staffUser->roles()->sync([$staffRole->id]);

        $viewerRole = Role::firstOrCreate(['name' => 'Diagnostics Viewer']);
        $debugPerms = Permission::whereIn('name', ['debug.view', 'debug.view_errors', 'debug.view_details'])->pluck('id');
        $viewerRole->permissions()->sync($debugPerms);
        $this->companyBViewer = User::factory()->create(['company_id' => $this->companyB->id, 'status' => 'active']);
        $this->companyBViewer->roles()->sync([$viewerRole->id]);
    }

    public function test_production_app_debug_remains_false_and_misconfiguration_is_detected(): void
    {
        config(['app.env' => 'production', 'app.debug' => false]);
        Sanctum::actingAs($this->superAdmin);

        $this->postJson('/api/admin/debug/enable', ['reason' => 'Investigating order latency'])->assertOk();
        $this->assertFalse((bool) config('app.debug'));

        $status = $this->getJson('/api/admin/debug/status')->assertOk();
        $status->assertJsonPath('data.state.is_enabled', true);
        $status->assertJsonPath('data.state.app_debug', false);
        $status->assertJsonPath('data.state.production_debug_misconfiguration', false);

        // If production has APP_DEBUG=true, health & status report critical misconfiguration
        config(['app.env' => 'production', 'app.debug' => true]);
        $health = $this->getJson('/api/admin/debug/health')->assertOk();
        $health->assertJsonPath('data.overall_status', 'critical');
        $health->assertJsonPath('data.checks.app_debug_safety.status', 'critical');
    }

    public function test_rbac_prevents_unauthorized_enable_disable_and_cross_company_access(): void
    {
        Sanctum::actingAs($this->staffUser);
        $this->getJson('/api/admin/debug/status')->assertStatus(403);
        $this->postJson('/api/admin/debug/enable')->assertStatus(403);
        $this->postJson('/api/admin/debug/disable')->assertStatus(403);

        // Non-super-admin viewer cannot enable/disable diagnostics
        Sanctum::actingAs($this->companyBViewer);
        $this->postJson('/api/admin/debug/enable')->assertStatus(403);
        $this->postJson('/api/admin/debug/disable')->assertStatus(403);

        // Create Company A incident and verify Company B viewer cannot inspect it
        Sanctum::actingAs($this->superAdmin);
        $this->postJson('/api/admin/debug/enable', ['reason' => 'Audit test'])->assertOk();

        /** @var DiagnosticsService $svc */
        $svc = app(DiagnosticsService::class);
        $eventA = $svc->recordEvent([
            'category'   => 'backend_exception',
            'severity'   => 'error',
            'message'    => 'Company A invoice calculation failure',
            'company_id' => $this->companyA->id,
        ]);
        $this->assertNotNull($eventA);

        Sanctum::actingAs($this->companyBViewer);
        $this->getJson("/api/admin/debug/events/{$eventA->id}")->assertStatus(403);
    }

    public function test_temporary_diagnostics_expires_automatically_without_frontend(): void
    {
        Sanctum::actingAs($this->superAdmin);
        $this->postJson('/api/admin/debug/temporary-enable', [
            'duration_minutes' => 15,
            'reason'           => '15m trace',
        ])->assertOk();

        // Simulate expired timestamp and cache flush (e.g. server restart)
        $setting = DiagnosticsSetting::firstOrFail();
        $setting->update(['expires_at' => now()->subMinute()]);
        Cache::flush();

        /** @var DiagnosticsService $svc */
        $svc = app(DiagnosticsService::class);
        $this->assertFalse($svc->isDiagnosticsEnabled());
        $this->assertDatabaseHas('diagnostics_settings', ['is_enabled' => false]);
        $this->assertTrue(DiagnosticsAuditLog::where('action', 'diagnostics_auto_expired')->exists());
    }

    public function test_events_redaction_resolution_and_rate_limiting(): void
    {
        Sanctum::actingAs($this->superAdmin);
        $this->postJson('/api/admin/debug/enable', ['reason' => 'Redaction test'])->assertOk();

        /** @var DiagnosticsService $svc */
        $svc = app(DiagnosticsService::class);
        $syntheticApiKey = 'AIza' . 'SyDummyKey1234567890123456';
        $event = $svc->recordEvent([
            'category' => 'api_error',
            'severity' => 'critical',
            'message'  => 'Failed with password=Secret123 Bearer eyJhbGciOiJIUzI1NiJ9.abc.xyz key=' . $syntheticApiKey,
            'context'  => ['api_key' => 'secret-value', 'otp' => '998877', 'safe' => 'ok'],
        ]);

        $this->assertNotNull($event);
        $this->assertStringNotContainsString('Secret123', $event->message);
        $this->assertStringNotContainsString('eyJhbGciOiJIUzI1NiJ9', $event->message);
        $this->assertStringNotContainsString($syntheticApiKey, $event->message);
        $this->assertSame('********', $event->context['api_key']);
        $this->assertSame('********', $event->context['otp']);
        $this->assertSame('ok', $event->context['safe']);

        // Resolve & Reopen incident
        $this->postJson("/api/admin/debug/events/{$event->id}/resolve", [
            'status'           => 'resolved',
            'resolution_notes' => 'Rotated key and patched handler.',
        ])->assertOk()->assertJsonPath('data.status', 'resolved');

        $this->postJson("/api/admin/debug/events/{$event->id}/reopen")
            ->assertOk()
            ->assertJsonPath('data.status', 'open');

        // Rate-limit check on frontend error intake (20/min)
        for ($i = 0; $i < 20; $i++) {
            $this->postJson('/api/diagnostics/frontend-error', [
                'message' => "Frontend error {$i}",
            ])->assertCreated();
        }
        $this->postJson('/api/diagnostics/frontend-error', [
            'message' => 'Frontend error overflow',
        ])->assertStatus(429);

        // Disable & verify audit trail
        $this->postJson('/api/admin/debug/disable', ['reason' => 'Completed'])->assertOk();
        $this->assertTrue(DiagnosticsAuditLog::where('action', 'diagnostics_enabled')->exists());
        $this->assertTrue(DiagnosticsAuditLog::where('action', 'diagnostics_disabled')->exists());

        // Even if diagnostics_events table is unavailable, recordEvent fails safely without throwing
        Schema::dropIfExists('diagnostics_events');
        $this->assertNull($svc->recordEvent(['message' => 'Should not crash'], true));
    }
}
