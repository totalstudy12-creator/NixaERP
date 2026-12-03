<?php

namespace Tests\Feature;

use App\Models\BiometricDevice;
use App\Models\Company;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BiometricDeviceAuthorizationTest extends TestCase
{
    use RefreshDatabase;

    public function test_device_ingress_requires_a_valid_token_bound_to_that_device(): void
    {
        $token = 'test-device-token';
        $device = BiometricDevice::factory()->create([
            'api_token_hash' => hash('sha256', $token),
        ]);

        $this->postJson('/api/biometric/device/heartbeat', [
            'device_uid' => $device->device_uid,
        ])->assertUnauthorized();

        $this->withToken($token)->postJson('/api/biometric/device/heartbeat', [
            'device_uid' => 'another-device',
        ])->assertForbidden();

        $this->withToken($token)->postJson('/api/biometric/device/heartbeat', [
            'device_uid' => $device->device_uid,
        ])->assertOk();
    }

    public function test_device_registration_requires_its_existing_permission_and_returns_a_one_time_token(): void
    {
        $payload = [
            'device_uid' => 'ESP32-ABC123',
            'name' => 'Main Gate',
            'company_id' => Company::factory()->create()->id,
            'firmware_version' => 'v1.0.0',
        ];

        $this->postJson('/api/biometric/device/register', $payload)->assertUnauthorized();

        $role = Role::create(['name' => 'Device Provisioner Test']);
        $permission = Permission::create(['name' => 'register biometric device']);
        $role->permissions()->attach($permission->id);
        $user = User::create([
            'name' => 'Device Provisioner',
            'email' => 'device-provisioner@example.test',
            'password' => 'password',
        ]);
        $user->roles()->attach($role->id);
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/biometric/device/register', $payload);
        $response->assertOk()->assertJsonStructure(['device_id', 'device_token', 'message']);

        $device = BiometricDevice::where('device_uid', $payload['device_uid'])->firstOrFail();
        $this->assertSame(hash('sha256', $response->json('device_token')), $device->api_token_hash);
        $this->assertStringNotContainsString($device->api_token_hash, $response->getContent());
    }

    public function test_unpaired_pre_registered_device_can_pair_on_first_boot(): void
    {
        $company = Company::factory()->create();
        $device = BiometricDevice::create([
            'company_id'       => $company->id,
            'device_uid'       => 'ESP32-PRE-REG-001',
            'name'             => 'Reception Unit',
            'firmware_version' => 'v1.0.0',
            'api_token_hash'   => null, // Unpaired
        ]);

        $payload = [
            'device_uid'       => 'ESP32-PRE-REG-001',
            'name'             => 'Reception Unit Updated',
            'company_id'       => $company->id,
            'firmware_version' => 'v1.1.0-prod',
        ];

        // Hardware device boots and calls register without user session
        $response = $this->postJson('/api/biometric/device/register', $payload);
        $response->assertOk()->assertJsonStructure(['device_id', 'device_token', 'message']);

        $device->refresh();
        $this->assertNotNull($device->api_token_hash);
        $this->assertSame(hash('sha256', $response->json('device_token')), $device->api_token_hash);
    }

    public function test_device_with_valid_provisioning_key_can_register(): void
    {
        $company = Company::factory()->create();
        $payload = [
            'device_uid'       => 'ESP32-NEW-ZERO-TOUCH',
            'name'             => 'Factory Floor Terminal',
            'company_id'       => $company->id,
            'firmware_version' => 'v1.1.0-prod',
        ];

        $response = $this->withHeader('X-Provisioning-Key', 'nixa_bio_hw_provision_key_v1')
            ->postJson('/api/biometric/device/register', $payload);

        $response->assertOk()->assertJsonStructure(['device_id', 'device_token', 'message']);

        $device = BiometricDevice::where('device_uid', 'ESP32-NEW-ZERO-TOUCH')->firstOrFail();
        $this->assertSame(hash('sha256', $response->json('device_token')), $device->api_token_hash);
    }

    public function test_device_heartbeat_persists_all_telemetry_fields(): void
    {
        $token = 'telemetry-device-token';
        $device = BiometricDevice::factory()->create([
            'api_token_hash' => hash('sha256', $token),
        ]);

        $this->withToken($token)->postJson('/api/biometric/device/heartbeat', [
            'device_uid'       => $device->device_uid,
            'cpu'              => 94,
            'memory'           => 30,
            'flash'            => 46,
            'free_heap'        => 249112,
            'enrolled_count'   => 12,
            'temperature'      => 44.3,
            'uptime'           => '0d 1h 2m',
            'wifi_signal'      => -24,
            'power'            => 'External',
            'ip_address'       => '192.168.1.50',
            'firmware_version' => 'v2.2.0',
        ])->assertOk()->assertJsonPath('status', 'ok');

        $device->refresh();
        $this->assertSame(94, (int) $device->cpu);
        $this->assertSame(30, (int) $device->memory);
        $this->assertSame(46, (int) $device->flash);
        $this->assertSame(249112, (int) $device->free_heap);
        $this->assertSame(12, (int) $device->enrolled_count);
        $this->assertEqualsWithDelta(44.3, (float) $device->temperature, 0.05);
        $this->assertSame('0d 1h 2m', $device->uptime);
        $this->assertSame(-24, (int) $device->signal);
        $this->assertSame('Connected', $device->wifi);
        $this->assertSame('External', $device->power);
        $this->assertSame('192.168.1.50', $device->ip_address);
        $this->assertSame('v2.2.0', $device->firmware_version);
    }
}