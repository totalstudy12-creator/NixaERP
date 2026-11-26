<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Permission;
use App\Models\Role;
use App\Models\ScheduledJobExecution;
use App\Models\User;
use App\Services\ScheduledJobService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class ScheduledJobsManagementTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(\CanonicalPermissionsSeeder::class);
    }

    private function createAdminWithPermission(string|array $permissionNames): array
    {
        $company = Company::factory()->create();

        $role = Role::create([
            'name'       => 'Scheduler Admin ' . uniqid(),
            'guard_name' => 'web',
            'company_id' => $company->id,
        ]);

        $permissionNames = (array) $permissionNames;
        $permissionIds = [];
        foreach ($permissionNames as $permName) {
            $permission = Permission::firstOrCreate(
                ['name' => $permName],
                ['guard_name' => 'web', 'group' => 'Scheduled Jobs']
            );
            $permissionIds[] = $permission->id;
        }

        $role->permissions()->syncWithoutDetaching($permissionIds);

        $user = User::factory()->create([
            'company_id' => $company->id,
        ]);

        $user->roles()->attach($role->id);
        $token = $user->createToken('scheduler-token');

        return [$user, $token->plainTextToken];
    }

    public function test_guest_cannot_access_scheduled_jobs_endpoints(): void
    {
        $response = $this->getJson('/api/system/scheduled-jobs/overview');
        $response->assertStatus(401);

        $response = $this->getJson('/api/system/scheduled-jobs');
        $response->assertStatus(401);

        $response = $this->getJson('/api/system/scheduled-jobs/history');
        $response->assertStatus(401);

        $response = $this->getJson('/api/system/scheduled-jobs/cpanel-guide');
        $response->assertStatus(401);
    }

    public function test_user_without_permission_cannot_access_scheduled_jobs(): void
    {
        $company = Company::factory()->create();
        $user = User::factory()->create(['company_id' => $company->id]);
        $token = $user->createToken('guest-token')->plainTextToken;

        $response = $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/system/scheduled-jobs/overview');

        $response->assertStatus(403);
    }

    public function test_authorized_user_can_view_overview_and_registered_jobs(): void
    {
        [$user, $token] = $this->createAdminWithPermission('system.scheduled_jobs.view');

        $response = $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/system/scheduled-jobs/overview');

        $response->assertStatus(200)
            ->assertJsonStructure([
                'success',
                'data' => [
                    'heartbeat',
                    'jobs_count' => ['total', 'enabled', 'disabled'],
                    'executions_24h',
                    'queues',
                ],
            ]);

        $response = $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/system/scheduled-jobs');

        $response->assertStatus(200)
            ->assertJsonStructure([
                'success',
                'data' => [
                    '*' => [
                        'key',
                        'name',
                        'command',
                        'expression',
                        'human_frequency',
                        'is_enabled',
                        'is_executable',
                    ],
                ],
            ]);
    }

    public function test_authorized_user_can_view_cpanel_guide(): void
    {
        [$user, $token] = $this->createAdminWithPermission('system.scheduled_jobs.view');

        $response = $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/system/scheduled-jobs/cpanel-guide');

        $response->assertStatus(200)
            ->assertJsonStructure([
                'success',
                'data' => [
                    'server_environment' => ['php_version', 'base_path', 'artisan_path'],
                    'commands' => ['schedule_cron', 'queue_cron'],
                    'cpanel_steps',
                    'troubleshooting',
                ],
            ]);
    }

    public function test_safe_execution_of_allowlisted_command(): void
    {
        [$user, $token] = $this->createAdminWithPermission(['system.scheduled_jobs.view', 'system.scheduled_jobs.execute']);

        // Execute allowlisted cleanup task
        $response = $this->withHeader('Authorization', "Bearer {$token}")
            ->postJson('/api/system/scheduled-jobs/execute', [
                'job_key' => 'cleanup-expired-2fa-challenges',
            ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'job_key' => 'cleanup-expired-2fa-challenges',
                    'status' => 'success',
                ],
            ]);

        $this->assertDatabaseHas('scheduled_job_executions', [
            'job_key' => 'cleanup-expired-2fa-challenges',
            'status' => 'success',
            'run_type' => 'manual',
            'triggered_by' => $user->id,
        ]);
    }

    public function test_forbidden_to_execute_non_allowlisted_arbitrary_command(): void
    {
        [$user, $token] = $this->createAdminWithPermission(['system.scheduled_jobs.view', 'system.scheduled_jobs.execute']);

        $response = $this->withHeader('Authorization', "Bearer {$token}")
            ->postJson('/api/system/scheduled-jobs/execute', [
                'job_key' => 'malicious:drop-database',
            ]);

        $response->assertStatus(403);
    }

    public function test_toggle_job_enabled_state(): void
    {
        [$user, $token] = $this->createAdminWithPermission(['system.scheduled_jobs.view', 'system.scheduled_jobs.manage']);

        $response = $this->withHeader('Authorization', "Bearer {$token}")
            ->postJson('/api/system/scheduled-jobs/toggle', [
                'job_key' => 'attendance:mark-absent',
                'is_enabled' => false,
            ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'job_key' => 'attendance:mark-absent',
                    'is_enabled' => false,
                ],
            ]);

        $this->assertDatabaseHas('scheduled_job_settings', [
            'job_key' => 'attendance:mark-absent',
            'is_enabled' => false,
        ]);
    }

    public function test_heartbeat_recording_and_status_tracking(): void
    {
        $service = app(ScheduledJobService::class);
        $service->recordHeartbeat('test_suite');

        $status = $service->getHeartbeatStatus();
        $this->assertEquals('healthy', $status['status']);
        $this->assertTrue($status['is_alive']);
        $this->assertNotNull($status['last_heartbeat_at']);
    }
}
