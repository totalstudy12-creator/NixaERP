<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Customer;
use App\Models\Permission;
use App\Models\Role;
use App\Models\SystemErrorLog;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\ErrorMonitoringService;
use Exception;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class SystemAuditAndMonitoringSecurityTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(\CanonicalPermissionsSeeder::class);
    }

    private function createAdminWithPermission(string $permissionName, ?int $companyId = null): array
    {
        $company = $companyId ? Company::find($companyId) : Company::factory()->create();

        $role = Role::create([
            'name'       => 'Monitoring Officer ' . uniqid(),
            'guard_name' => 'web',
            'company_id' => $company->id,
        ]);

        $permission = Permission::firstOrCreate(
            ['name' => $permissionName],
            ['guard_name' => 'web', 'group' => 'System Monitoring']
        );

        $role->permissions()->syncWithoutDetaching([$permission->id]);

        $user = User::factory()->create([
            'company_id' => $company->id,
        ]);

        $user->roles()->attach($role->id);
        $token = $user->createToken('monitoring-token');

        return [$user, $token, $company];
    }

    public function test_unauthenticated_requests_are_rejected(): void
    {
        $this->getJson('/api/system/monitoring/overview')->assertUnauthorized();
        $this->getJson('/api/system/monitoring/health')->assertUnauthorized();
        $this->getJson('/api/system/monitoring/api-requests')->assertUnauthorized();
        $this->getJson('/api/system/monitoring/errors')->assertUnauthorized();
    }

    public function test_regular_user_without_permission_is_forbidden(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('regular-token');

        $this->withToken($token->plainTextToken)
            ->getJson('/api/system/monitoring/overview')
            ->assertForbidden();

        $this->withToken($token->plainTextToken)
            ->getJson('/api/system/monitoring/health')
            ->assertForbidden();
    }

    public function test_authorized_admin_can_view_monitoring_overview_and_health(): void
    {
        [$user, $token] = $this->createAdminWithPermission('system.monitoring.view');

        $overviewRes = $this->withToken($token->plainTextToken)
            ->getJson('/api/system/monitoring/overview');

        $overviewRes->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonStructure([
                'data' => [
                    'kpis' => [
                        'total_requests',
                        'successful_requests',
                        'failed_requests',
                        'error_rate_percent',
                        'database_status',
                        'backend_status',
                    ],
                    'charts' => [
                        'hourly_trend',
                        'status_distribution',
                        'module_activity',
                    ],
                    'system_health',
                ],
            ]);

        $healthRes = $this->withToken($token->plainTextToken)
            ->getJson('/api/system/monitoring/health');

        $healthRes->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.database.connected', true);
    }

    public function test_api_middleware_records_telemetry_and_correlation_headers(): void
    {
        [$user, $token] = $this->createAdminWithPermission('system.monitoring.view');

        $response = $this->withToken($token->plainTextToken)
            ->withHeader('X-Request-Id', 'test-corr-id-1234')
            ->getJson('/api/system/monitoring/health');

        $response->assertOk()
            ->assertHeader('X-Request-Id', 'test-corr-id-1234')
            ->assertHeader('X-Response-Time-Ms');

        $this->assertDatabaseHas('api_request_logs', [
            'request_id'  => 'test-corr-id-1234',
            'endpoint'    => 'api/system/monitoring/health',
            'status_code' => 200,
        ]);
    }

    public function test_error_monitoring_service_records_and_groups_exceptions(): void
    {
        [$user, $token] = $this->createAdminWithPermission('system.monitoring.view');

        $fakeException = new Exception("Database timeout on cluster query with token=secret12345");
        $logged = ErrorMonitoringService::recordException($fakeException);

        $this->assertNotNull($logged);
        $this->assertDatabaseHas('system_error_logs', [
            'id'     => $logged->id,
            'status' => 'unresolved',
        ]);

        // Second occurrence increments occurrence_count
        $logged2 = ErrorMonitoringService::recordException($fakeException);
        $this->assertEquals($logged->id, $logged2->id);
        $this->assertEquals(2, $logged2->occurrence_count);

        // Verify message sanitized (secret token redacted)
        $this->assertStringNotContainsString('secret12345', $logged2->message);
    }

    public function test_admin_can_acknowledge_and_resolve_errors(): void
    {
        [$user, $token] = $this->createAdminWithPermission('system.monitoring.manage');

        $logged = ErrorMonitoringService::recordException(new Exception("Test error to resolve"));

        $response = $this->withToken($token->plainTextToken)
            ->postJson("/api/system/monitoring/errors/{$logged->id}/status", [
                'status' => 'resolved',
                'notes'  => 'Hotfixed via migration index patch',
            ]);

        $response->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.status', 'resolved');

        $this->assertDatabaseHas('system_error_logs', [
            'id'               => $logged->id,
            'status'           => 'resolved',
            'resolved_by'      => $user->id,
            'resolution_notes' => 'Hotfixed via migration index patch',
        ]);
    }

    public function test_model_observer_automatically_captures_business_operations_in_audit_logs(): void
    {
        [$user, $token, $company] = $this->createAdminWithPermission('system.audit.view');

        $this->actingAs($user);

        $customer = Customer::create([
            'name'       => 'Audit Test Client',
            'email'      => 'client' . uniqid() . '@audit.com',
            'phone'      => '9988776655',
            'company_id' => $company->id,
        ]);

        $this->assertDatabaseHas('audit_logs', [
            'module'        => 'crm',
            'action'        => 'customer.created',
            'resource_type' => 'Customer',
            'resource_id'   => (string) $customer->id,
        ]);

        $customer->update(['name' => 'Audit Test Client Renamed']);

        $this->assertDatabaseHas('audit_logs', [
            'module'        => 'crm',
            'action'        => 'customer.updated',
            'resource_type' => 'Customer',
            'resource_id'   => (string) $customer->id,
        ]);
    }

    public function test_audit_integrity_verification_succeeds_on_valid_hash_chain(): void
    {
        [$user, $token] = $this->createAdminWithPermission('system.audit.view');

        AuditLogger::log('sales', 'invoice.paid', 'success', 'Invoice #101 payment completed', 'Invoice', '101', null, null, null, $user);

        $response = $this->withToken($token->plainTextToken)
            ->postJson('/api/system/monitoring/audit/verify-integrity');

        $response->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.status', 'verified');
    }

    public function test_cross_company_audit_isolation_is_enforced(): void
    {
        [$companyAUser, $tokenA, $compA] = $this->createAdminWithPermission('system.audit.view');
        [$companyBUser, $tokenB, $compB] = $this->createAdminWithPermission('system.audit.view');

        // Create log for company B
        AuditLogger::log('sales', 'invoice.created', 'success', 'Private company B invoice', 'Invoice', '999', null, null, null, $companyBUser);

        // Company A querying audit logs must not see company B log
        $res = $this->withToken($tokenA->plainTextToken)
            ->getJson('/api/audit-logs');

        $res->assertOk();
        $messages = collect($res->json())->pluck('message')->all();
        $this->assertNotContains('Private company B invoice', $messages);
    }

    public function test_overview_and_endpoints_support_date_range_filtering(): void
    {
        [$user, $token] = $this->createAdminWithPermission('system.monitoring.view');

        $res = $this->withToken($token->plainTextToken)
            ->getJson('/api/system/monitoring/overview?from=' . now()->subDays(7)->format('Y-m-d') . '&to=' . now()->format('Y-m-d'));

        $res->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonStructure([
                'data' => [
                    'range' => ['from', 'to'],
                    'kpis',
                    'charts',
                ],
            ]);

        $apiRes = $this->withToken($token->plainTextToken)
            ->getJson('/api/system/monitoring/api-requests?from=' . now()->subDays(3)->format('Y-m-d') . '&to=' . now()->format('Y-m-d'));

        $apiRes->assertOk()->assertJsonPath('success', true);
    }

    public function test_admin_can_reset_telemetry(): void
    {
        [$user, $token] = $this->createAdminWithPermission('system.monitoring.manage');

        $res = $this->withToken($token->plainTextToken)
            ->postJson('/api/system/monitoring/telemetry/reset');

        $res->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonStructure([
                'data' => ['deleted_api_logs', 'deleted_error_logs'],
            ]);
    }
}
