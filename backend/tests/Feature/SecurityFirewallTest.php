<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\IpAccessRule;
use App\Models\Permission;
use App\Models\Role;
use App\Models\SecurityFirewallEvent;
use App\Models\User;
use App\Services\IpSecurityService;
use Database\Seeders\CanonicalPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SecurityFirewallTest extends TestCase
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
            'name'   => 'NixaERP Firewall Co',
            'code'   => 'NIXA-FW',
            'email'  => 'sec@nixaerp.test',
            'active' => true,
        ]);

        $adminRole = Role::where('name', 'Admin')->firstOrFail();
        $this->adminUser = User::factory()->create([
            'company_id' => $this->company->id,
            'status'     => 'active',
        ]);
        $this->adminUser->roles()->sync([$adminRole->id]);

        $staffRole = Role::firstOrCreate(['name' => 'Firewall Test Staff']);
        $viewCustomers = Permission::where('name', 'customers.view')->first()
            ?? Permission::firstOrCreate(['name' => 'customers.view', 'group' => 'Customers']);
        $staffRole->permissions()->sync([$viewCustomers->id]);

        $this->staffUser = User::factory()->create([
            'company_id' => $this->company->id,
            'status'     => 'active',
        ]);
        $this->staffUser->roles()->sync([$staffRole->id]);
    }

    public function test_blocked_ip_is_enforced_across_protected_endpoints_and_unblock_restores_access(): void
    {
        Sanctum::actingAs($this->adminUser);

        // Unauthorized staff cannot create IP block
        Sanctum::actingAs($this->staffUser);
        $this->postJson('/api/security/ip-rules', [
            'ip_address' => '203.0.113.50',
            'type'       => 'block',
            'reason'     => 'Unauthorized test',
        ])->assertStatus(403);

        // Admin blocks IP 203.0.113.50
        Sanctum::actingAs($this->adminUser);
        $createRes = $this->postJson('/api/security/ip-rules', [
            'ip_address'       => '203.0.113.50',
            'type'             => 'block',
            'reason'           => 'Automated attack detected',
            'duration_minutes' => 60,
        ]);
        $createRes->assertCreated();
        $ruleId = $createRes->json('data.id');

        // Requests from blocked IP receive 403 IP_BLOCKED on ANY protected ERP endpoint
        Sanctum::actingAs($this->staffUser);
        $blockedRes = $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.50'])
            ->getJson('/api/customers');
        $blockedRes->assertStatus(403)
            ->assertJsonPath('code', 'IP_BLOCKED');

        // Whitelisting a matching IP or range overrides block (from admin's own IP 127.0.0.1)
        Sanctum::actingAs($this->adminUser);
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson('/api/security/ip-rules', [
            'ip_address' => '203.0.113.50',
            'type'       => 'allow',
            'reason'     => 'Temporary office override',
        ])->assertCreated();

        Sanctum::actingAs($this->staffUser);
        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.50'])
            ->getJson('/api/customers')
            ->assertOk();

        // Remove allowlist and test unblock endpoint
        Sanctum::actingAs($this->adminUser);
        $allowRule = IpAccessRule::where('ip_address', '203.0.113.50')->where('type', 'allow')->firstOrFail();
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->deleteJson("/api/security/ip-rules/{$allowRule->id}")
            ->assertOk();

        // Blocked again
        Sanctum::actingAs($this->staffUser);
        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.50'])
            ->getJson('/api/customers')
            ->assertStatus(403);

        // Admin unblocks rule -> access restored immediately
        Sanctum::actingAs($this->adminUser);
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson("/api/security/ip-rules/{$ruleId}/unblock", [
            'reason' => 'False positive cleared',
        ])->assertOk();

        Sanctum::actingAs($this->staffUser);
        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.50'])
            ->getJson('/api/customers')
            ->assertOk();
    }

    public function test_expired_block_ipv6_normalization_and_cidr_matching(): void
    {
        /** @var IpSecurityService $fw */
        $fw = app(IpSecurityService::class);

        // IPv6 normalization: expanded vs compressed
        $fw->blockIp('2001:0db8:0000:0000:0000:0000:0000:0001', 'IPv6 test', 1, $this->adminUser->id);
        $this->assertTrue($fw->isIpBlocked('2001:db8::1'));

        // CIDR matching (IPv4 & IPv6)
        $fw->blockIp('198.51.100.0/24', 'Subnet block', 1, $this->adminUser->id);
        $this->assertTrue($fw->isIpBlocked('198.51.100.42'));
        $this->assertFalse($fw->isIpBlocked('198.51.101.42'));

        // Expired block must no longer apply
        $rule = IpAccessRule::where('ip_address', '198.51.100.0/24')->firstOrFail();
        $rule->update(['expires_at' => now()->subMinute()]);
        $fw->flushCache();
        $this->assertFalse($fw->isIpBlocked('198.51.100.42'));
    }

    public function test_forwarded_ip_spoofing_is_rejected_and_trusted_proxy_works(): void
    {
        /** @var IpSecurityService $fw */
        $fw = app(IpSecurityService::class);

        // Block real IP 192.0.2.10
        $fw->blockIp('192.0.2.10', 'Spoof test', 1, $this->adminUser->id);

        // Attacker tries to spoof X-Forwarded-For / X-Real-IP to 127.0.0.1 from untrusted REMOTE_ADDR 192.0.2.10
        Sanctum::actingAs($this->staffUser);
        $this->withServerVariables(['REMOTE_ADDR' => '192.0.2.10'])
            ->withHeaders([
                'X-Forwarded-For' => '127.0.0.1',
                'X-Real-IP'       => '127.0.0.1',
            ])
            ->getJson('/api/customers')
            ->assertStatus(403)
            ->assertJsonPath('code', 'IP_BLOCKED');

        // Configure trusted proxy 10.0.0.1 and verify CF-Connecting-IP / X-Forwarded-For from 10.0.0.1 is honored
        Sanctum::actingAs($this->adminUser);
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->putJson('/api/security/settings', [
            'trusted_proxies' => '10.0.0.1',
        ])->assertOk();

        Sanctum::actingAs($this->staffUser);
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.1'])
            ->withHeaders(['X-Forwarded-For' => '192.0.2.10'])
            ->getJson('/api/customers')
            ->assertStatus(403)
            ->assertJsonPath('code', 'IP_BLOCKED');
    }

    public function test_rate_limiting_returns_429_with_retry_after_and_bruteforce_auto_blocks(): void
    {
        Sanctum::actingAs($this->adminUser);
        $this->putJson('/api/security/settings', [
            'rate_limiting_enabled'          => true,
            'auto_block_enabled'             => true,
            'failed_login_threshold'         => 3,
            'auto_block_duration_minutes'    => 30,
            'rate_limits'                    => [
                'public_api' => ['max_attempts' => 2, 'decay_seconds' => 60, 'burst' => 0, 'scope' => 'ip'],
            ],
        ])->assertOk();

        // Hit public API 3 times from same IP -> 3rd request returns 429 + Retry-After
        $ip = '198.51.100.77';
        $this->withServerVariables(['REMOTE_ADDR' => $ip])->getJson('/api/maintenance/status')->assertOk();
        $this->withServerVariables(['REMOTE_ADDR' => $ip])->getJson('/api/maintenance/status')->assertOk();
        $limited = $this->withServerVariables(['REMOTE_ADDR' => $ip])->getJson('/api/maintenance/status');
        $limited->assertStatus(429)
            ->assertJsonPath('code', 'RATE_LIMIT_EXCEEDED');
        $this->assertNotNull($limited->headers->get('Retry-After'));

        // Brute-force failed login auto-blocks temporarily
        /** @var IpSecurityService $fw */
        $fw = app(IpSecurityService::class);
        $attackerIp = '203.0.113.99';
        for ($i = 0; $i < 3; $i++) {
            $fw->recordLoginAttempt($attackerIp, 'victim@example.com', 'failed', 'Invalid password');
        }

        $this->assertTrue($fw->isIpBlocked($attackerIp));
        $rule = IpAccessRule::where('ip_address', $attackerIp)->where('type', 'block')->firstOrFail();
        $this->assertSame('auto', $rule->block_scope);
        $this->assertFalse($rule->is_permanent);
        $this->assertNotNull($rule->expires_at);
        $this->assertTrue(SecurityFirewallEvent::where('event_type', 'auto_block_triggered')->where('ip_address', $attackerIp)->exists());
    }

    public function test_noindex_headers_apply_to_private_erp_routes_and_preserve_public_invoice_routes(): void
    {
        Sanctum::actingAs($this->adminUser);
        $priv = $this->getJson('/api/customers');
        $priv->assertOk();
        $this->assertSame(
            'noindex, nofollow, noarchive, nosnippet',
            $priv->headers->get('X-Robots-Tag')
        );

        // Public invoice metadata route must NOT receive X-Robots-Tag noindex
        $pub = $this->getJson('/api/public/invoices/non-existent-token-check');
        $this->assertNull($pub->headers->get('X-Robots-Tag'));
    }

    public function test_localhost_ipv4_and_ipv6_are_excluded_from_auto_blocking_and_cumulative_risk_scoring(): void
    {
        Sanctum::actingAs($this->adminUser);
        $this->putJson('/api/security/settings', [
            'firewall_enabled'            => true,
            'auto_block_enabled'          => true,
            'failed_login_threshold'      => 3,
            'risk_score_block_threshold'  => 30,
            'auto_block_duration_minutes' => 60,
        ])->assertOk();

        /** @var IpSecurityService $fw */
        $fw = app(IpSecurityService::class);

        // Hammer localhost IPv4 (127.0.0.1) and IPv6 (::1 and expanded 0:0:0:0:0:0:0:1)
        foreach (['127.0.0.1', '::1', '0:0:0:0:0:0:0:1'] as $localIp) {
            for ($i = 0; $i < 5; $i++) {
                $fw->recordLoginAttempt($localIp, 'dev@example.com', 'failed', 'Invalid password');
                $fw->recordThreatSignal($localIp, 'invalid_token', 25, 'Local dev 401');
                $fw->recordThreatSignal($localIp, 'unauthorized_probe', 25, 'Local dev 403');
            }

            $this->assertFalse($fw->isIpBlocked($localIp), "Localhost {$localIp} must never be auto-blocked");
        }

        // Neither 127.0.0.1 nor ::1 should have an auto-block rule or accumulated risk_delta
        $this->assertDatabaseMissing('ip_access_rules', [
            'ip_address'  => '127.0.0.1',
            'type'        => 'block',
            'block_scope' => 'auto',
        ]);
        $this->assertDatabaseMissing('ip_access_rules', [
            'ip_address'  => '::1',
            'type'        => 'block',
            'block_scope' => 'auto',
        ]);
        $this->assertSame(
            0,
            (int) SecurityFirewallEvent::whereIn('ip_address', ['127.0.0.1', '::1'])->sum('risk_delta')
        );

        // Even if a pre-existing auto-block record exists in DB, firewall ignores it for localhost without mutating DB
        $legacyAutoRule = IpAccessRule::create([
            'ip_address'   => '127.0.0.1',
            'type'         => 'block',
            'block_scope'  => 'auto',
            'is_permanent' => false,
            'risk_score'   => 100,
            'reason'       => 'Legacy pre-fix auto block',
            'is_active'    => true,
            'expires_at'   => now()->addHour(),
        ]);
        $fw->flushCache();

        $this->assertFalse($fw->isIpBlocked('127.0.0.1'));
        Sanctum::actingAs($this->staffUser);
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->getJson('/api/customers')
            ->assertOk();
        $this->assertTrue($legacyAutoRule->fresh()->is_active);
    }

    public function test_external_ips_still_accumulate_risk_score_and_trigger_auto_blocking(): void
    {
        Sanctum::actingAs($this->adminUser);
        $this->putJson('/api/security/settings', [
            'firewall_enabled'            => true,
            'auto_block_enabled'          => true,
            'risk_score_block_threshold'  => 50,
            'auto_block_duration_minutes' => 45,
        ])->assertOk();

        /** @var IpSecurityService $fw */
        $fw = app(IpSecurityService::class);
        $externalIpv4 = '198.51.100.88';
        $externalIpv6 = '2001:db8::99';

        // Cumulative risk score across mixed signals triggers auto-block for external IPv4
        $fw->recordThreatSignal($externalIpv4, 'invalid_token', 20, 'External 401 probe');
        $fw->recordThreatSignal($externalIpv4, 'unauthorized_probe', 20, 'External 403 probe');
        $fw->recordThreatSignal($externalIpv4, 'rate_limit_exceeded', 15, 'External rate limit');

        $this->assertTrue($fw->isIpBlocked($externalIpv4));
        $this->assertSame(
            55,
            (int) SecurityFirewallEvent::where('ip_address', $externalIpv4)->sum('risk_delta')
        );

        Sanctum::actingAs($this->staffUser);
        $this->withServerVariables(['REMOTE_ADDR' => $externalIpv4])
            ->getJson('/api/customers')
            ->assertStatus(403)
            ->assertJsonPath('code', 'IP_BLOCKED');

        // External IPv6 also accumulates risk and auto-blocks
        $fw->recordThreatSignal($externalIpv6, 'invalid_token', 30, 'External IPv6 401');
        $fw->recordThreatSignal($externalIpv6, 'unauthorized_probe', 25, 'External IPv6 403');
        $this->assertTrue($fw->isIpBlocked($externalIpv6));
    }
}
