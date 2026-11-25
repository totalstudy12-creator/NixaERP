<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Company;
use App\Models\PasswordHistory;
use App\Models\Role;
use App\Models\User;
use App\Models\UserSession;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\TestCase;

class PasswordManagementSecurityTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(\CanonicalPermissionsSeeder::class);
    }

    /* --------------------------------------------------------------------------
     * 1. Self-Service Change Password
     * -------------------------------------------------------------------------- */

    public function test_authenticated_user_can_change_password_with_valid_current_password_and_strong_new_password(): void
    {
        $currentPass = 'CurrentSecurePass123!';
        $newPass = 'BrandNewStrongPass456#';

        $user = User::factory()->create([
            'password' => Hash::make($currentPass),
        ]);

        $token = $user->createToken('test-token');

        // Create an existing active session
        $session = UserSession::create([
            'user_id'          => $user->id,
            'sanctum_token_id' => $token->accessToken->id,
            'session_id'       => Str::random(40),
            'ip_address'       => '127.0.0.1',
            'user_agent'       => 'TestBrowser/1.0',
            'is_active'        => true,
        ]);

        // Create a secondary active session on another device
        $otherToken = $user->createToken('other-device');
        $otherSession = UserSession::create([
            'user_id'          => $user->id,
            'sanctum_token_id' => $otherToken->accessToken->id,
            'session_id'       => Str::random(40),
            'ip_address'       => '192.168.1.50',
            'user_agent'       => 'OtherBrowser/2.0',
            'is_active'        => true,
        ]);

        $response = $this->withToken($token->plainTextToken)
            ->postJson('/api/auth/change-password', [
                'current_password'      => $currentPass,
                'password'              => $newPass,
                'password_confirmation' => $newPass,
            ]);

        $response->assertOk()
            ->assertJsonPath('success', true);

        // 1. Password must be updated in DB
        $user->refresh();
        $this->assertTrue(Hash::check($newPass, $user->password));
        $this->assertNotNull($user->password_changed_at);

        // 2. Password history must record the new hash
        $this->assertDatabaseHas('password_histories', [
            'user_id' => $user->id,
        ]);

        // 3. Other session must be terminated
        $otherSession->refresh();
        $this->assertFalse($otherSession->is_active);
        $this->assertNotNull($otherSession->revoked_at);

        // 4. Other token must be deleted
        $this->assertDatabaseMissing('personal_access_tokens', [
            'id' => $otherToken->accessToken->id,
        ]);

        // 5. Audit log must record the event without password data
        $this->assertDatabaseHas('audit_logs', [
            'user_id' => $user->id,
            'action'  => 'Password Change',
            'status'  => 'success',
        ]);

        $audit = AuditLog::where('user_id', $user->id)->where('action', 'Password Change')->first();
        $this->assertStringNotContainsString($newPass, $audit->message);
        $this->assertStringNotContainsString($currentPass, $audit->message);
    }

    public function test_change_password_rejects_incorrect_current_password(): void
    {
        $user = User::factory()->create([
            'password' => Hash::make('CorrectCurrent123!'),
        ]);

        $token = $user->createToken('test-token');

        $response = $this->withToken($token->plainTextToken)
            ->postJson('/api/auth/change-password', [
                'current_password'      => 'WrongCurrentPassword999!',
                'password'              => 'NewStrongPassword123#',
                'password_confirmation' => 'NewStrongPassword123#',
            ]);

        $response->assertStatus(422)
            ->assertJsonPath('success', false);

        // Password remains unchanged
        $user->refresh();
        $this->assertTrue(Hash::check('CorrectCurrent123!', $user->password));

        // Audit log records failure
        $this->assertDatabaseHas('audit_logs', [
            'user_id' => $user->id,
            'action'  => 'Password Change Failed',
            'status'  => 'failure',
        ]);
    }

    public function test_change_password_rejects_mismatched_confirmation(): void
    {
        $user = User::factory()->create([
            'password' => Hash::make('CorrectCurrent123!'),
        ]);

        $token = $user->createToken('test-token');

        $response = $this->withToken($token->plainTextToken)
            ->postJson('/api/auth/change-password', [
                'current_password'      => 'CorrectCurrent123!',
                'password'              => 'NewStrongPassword123#',
                'password_confirmation' => 'MismatchingPass789!',
            ]);

        $response->assertStatus(422);
    }

    public function test_change_password_rejects_same_as_current_password(): void
    {
        $pass = 'ExistingPassword123!';
        $user = User::factory()->create([
            'password' => Hash::make($pass),
        ]);

        $token = $user->createToken('test-token');

        $response = $this->withToken($token->plainTextToken)
            ->postJson('/api/auth/change-password', [
                'current_password'      => $pass,
                'password'              => $pass,
                'password_confirmation' => $pass,
            ]);

        $response->assertStatus(422)
            ->assertJsonPath('success', false);
    }

    public function test_change_password_rejects_weak_and_compromised_passwords(): void
    {
        $user = User::factory()->create([
            'password' => Hash::make('ValidOldPass123!'),
        ]);

        $token = $user->createToken('test-token');

        // Test short password (<12)
        $resShort = $this->withToken($token->plainTextToken)
            ->postJson('/api/auth/change-password', [
                'current_password'      => 'ValidOldPass123!',
                'password'              => 'Short1!',
                'password_confirmation' => 'Short1!',
            ]);
        $resShort->assertStatus(422);

        // Test missing special character
        $resNoSpecial = $this->withToken($token->plainTextToken)
            ->postJson('/api/auth/change-password', [
                'current_password'      => 'ValidOldPass123!',
                'password'              => 'NoSpecialCharacter123',
                'password_confirmation' => 'NoSpecialCharacter123',
            ]);
        $resNoSpecial->assertStatus(422);

        // Test blocklisted / common password
        $resCommon = $this->withToken($token->plainTextToken)
            ->postJson('/api/auth/change-password', [
                'current_password'      => 'ValidOldPass123!',
                'password'              => 'password12345',
                'password_confirmation' => 'password12345',
            ]);
        $resCommon->assertStatus(422);
    }

    public function test_change_password_rejects_reused_passwords_from_history(): void
    {
        $user = User::factory()->create([
            'password' => Hash::make('ActivePassword123!'),
        ]);

        $oldPassword = 'HistoricalPassword123!';
        PasswordHistory::create([
            'user_id'       => $user->id,
            'password_hash' => Hash::make($oldPassword),
            'created_at'    => now()->subDays(10),
        ]);

        $token = $user->createToken('test-token');

        $response = $this->withToken($token->plainTextToken)
            ->postJson('/api/auth/change-password', [
                'current_password'      => 'ActivePassword123!',
                'password'              => $oldPassword,
                'password_confirmation' => $oldPassword,
            ]);

        $response->assertStatus(422)
            ->assertJsonPath('success', false);
    }

    public function test_unauthenticated_request_cannot_change_password(): void
    {
        $response = $this->postJson('/api/auth/change-password', [
            'current_password'      => 'SomePass123!',
            'password'              => 'NewStrongPass456#',
            'password_confirmation' => 'NewStrongPass456#',
        ]);

        $response->assertStatus(401);
    }

    /* --------------------------------------------------------------------------
     * 2. Public Password Reset Workflow
     * -------------------------------------------------------------------------- */

    public function test_forgot_password_does_not_reveal_account_existence(): void
    {
        // Unregistered email
        $responseNonExistent = $this->postJson('/api/auth/forgot-password', [
            'email' => 'nobody@doesnotexist.invalid',
        ]);
        $responseNonExistent->assertOk()
            ->assertJsonPath('success', true);

        // Registered user
        $user = User::factory()->create(['email' => 'registered@example.com']);
        $responseExistent = $this->postJson('/api/auth/forgot-password', [
            'email' => 'registered@example.com',
        ]);
        $responseExistent->assertOk()
            ->assertJsonPath('success', true);

        // Both return identical safe message
        $this->assertEquals(
            $responseNonExistent->json('message'),
            $responseExistent->json('message')
        );

        // Reset token record exists and is hashed in DB
        $record = DB::table('password_reset_tokens')->where('email', 'registered@example.com')->first();
        $this->assertNotNull($record);
        $this->assertNotEquals('registered@example.com', $record->token);
    }

    public function test_reset_password_succeeds_with_valid_token_and_invalidates_all_active_sessions(): void
    {
        $user = User::factory()->create([
            'email'    => 'resetuser@example.com',
            'password' => Hash::make('OldActivePassword123!'),
        ]);

        $token = $user->createToken('device-session');
        $session = UserSession::create([
            'user_id'          => $user->id,
            'sanctum_token_id' => $token->accessToken->id,
            'session_id'       => Str::random(40),
            'ip_address'       => '10.0.0.1',
            'user_agent'       => 'Browser/1.0',
            'is_active'        => true,
        ]);

        $rawToken = Str::random(64);
        DB::table('password_reset_tokens')->insert([
            'email'      => $user->email,
            'token'      => Hash::make($rawToken),
            'created_at' => now(),
        ]);

        $newPassword = 'BrandNewResetPassword123!';

        $response = $this->postJson('/api/auth/reset-password', [
            'token'                 => $rawToken,
            'email'                 => $user->email,
            'password'              => $newPassword,
            'password_confirmation' => $newPassword,
        ]);

        $response->assertOk()
            ->assertJsonPath('success', true);

        // 1. Password is updated
        $user->refresh();
        $this->assertTrue(Hash::check($newPassword, $user->password));

        // 2. Token is deleted from password_reset_tokens
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $user->email]);

        // 3. User active session is invalidated
        $session->refresh();
        $this->assertFalse($session->is_active);

        // 4. Sanctum token is deleted
        $this->assertDatabaseMissing('personal_access_tokens', ['id' => $token->accessToken->id]);

        // 5. Trying to reuse the same token fails
        $reused = $this->postJson('/api/auth/reset-password', [
            'token'                 => $rawToken,
            'email'                 => $user->email,
            'password'              => 'AnotherNewPassword123!',
            'password_confirmation' => 'AnotherNewPassword123!',
        ]);
        $reused->assertStatus(422);
    }

    public function test_reset_password_rejects_expired_token(): void
    {
        $user = User::factory()->create(['email' => 'expired@example.com']);
        $rawToken = Str::random(64);

        // Token created 65 minutes ago (limit is 60 minutes)
        DB::table('password_reset_tokens')->insert([
            'email'      => $user->email,
            'token'      => Hash::make($rawToken),
            'created_at' => now()->subMinutes(65),
        ]);

        $response = $this->postJson('/api/auth/reset-password', [
            'token'                 => $rawToken,
            'email'                 => $user->email,
            'password'              => 'ValidNewPassword123!',
            'password_confirmation' => 'ValidNewPassword123!',
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('success', false);
    }

    /* --------------------------------------------------------------------------
     * 3. Administrative Password Management
     * -------------------------------------------------------------------------- */

    public function test_admin_can_generate_temporary_password_for_user_in_scope(): void
    {
        $company = Company::factory()->create();

        $admin = User::factory()->create(['company_id' => $company->id]);
        $adminRole = Role::firstOrCreate(['name' => 'Admin']);
        $admin->roles()->attach($adminRole->id);

        $targetUser = User::factory()->create([
            'company_id' => $company->id,
            'password'   => Hash::make('TargetOldPass123!'),
        ]);

        $adminToken = $admin->createToken('admin-session');

        $response = $this->withToken($adminToken->plainTextToken)
            ->postJson("/api/users/{$targetUser->id}/admin-reset-password", [
                'action'               => 'generate_temporary',
                'must_change_on_login' => true,
            ]);

        $response->assertOk()
            ->assertJsonPath('success', true);

        $tempPass = $response->json('data.temporary_password');
        $this->assertNotEmpty($tempPass);
        $this->assertGreaterThanOrEqual(16, strlen($tempPass));

        $targetUser->refresh();
        $this->assertTrue(Hash::check($tempPass, $targetUser->password));
        $this->assertTrue($targetUser->must_change_password);

        // Audit log records admin reset
        $this->assertDatabaseHas('audit_logs', [
            'resource_id' => (string) $targetUser->id,
            'action'      => 'Admin Password Reset',
            'status'      => 'success',
        ]);
    }

    public function test_regular_admin_cannot_reset_super_admin_password(): void
    {
        $company = Company::factory()->create();

        // Regular admin
        $admin = User::factory()->create(['company_id' => $company->id]);
        $adminRole = Role::firstOrCreate(['name' => 'Admin']);
        $admin->roles()->attach($adminRole->id);

        // Super Admin target
        $superAdmin = User::factory()->create(['company_id' => $company->id]);
        $superAdminRole = Role::firstOrCreate(['name' => 'Super Admin']);
        $superAdmin->roles()->attach($superAdminRole->id);

        $adminToken = $admin->createToken('admin-session');

        $response = $this->withToken($adminToken->plainTextToken)
            ->postJson("/api/users/{$superAdmin->id}/admin-reset-password", [
                'action' => 'generate_temporary',
            ]);

        $response->assertStatus(403);
    }

    public function test_admin_cannot_reset_password_for_user_in_another_company(): void
    {
        $companyA = Company::factory()->create();
        $companyB = Company::factory()->create();

        $admin = User::factory()->create(['company_id' => $companyA->id]);
        $adminRole = Role::firstOrCreate(['name' => 'Admin']);
        $admin->roles()->attach($adminRole->id);

        $otherCompanyUser = User::factory()->create(['company_id' => $companyB->id]);

        $adminToken = $admin->createToken('admin-session');

        $response = $this->withToken($adminToken->plainTextToken)
            ->postJson("/api/users/{$otherCompanyUser->id}/admin-reset-password", [
                'action' => 'generate_temporary',
            ]);

        $response->assertStatus(403);
    }

    public function test_admin_can_force_password_change_on_next_login(): void
    {
        $company = Company::factory()->create();

        $admin = User::factory()->create(['company_id' => $company->id]);
        $adminRole = Role::firstOrCreate(['name' => 'Admin']);
        $admin->roles()->attach($adminRole->id);

        $targetUser = User::factory()->create([
            'company_id'           => $company->id,
            'must_change_password' => false,
        ]);

        $adminToken = $admin->createToken('admin-session');

        $response = $this->withToken($adminToken->plainTextToken)
            ->postJson("/api/users/{$targetUser->id}/force-password-change", [
                'must_change' => true,
            ]);

        $response->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.must_change_password', true);

        $targetUser->refresh();
        $this->assertTrue($targetUser->must_change_password);
    }

    public function test_admin_can_view_password_audit_history(): void
    {
        $company = Company::factory()->create();

        $admin = User::factory()->create(['company_id' => $company->id]);
        $adminRole = Role::firstOrCreate(['name' => 'Admin']);
        $admin->roles()->attach($adminRole->id);

        $targetUser = User::factory()->create(['company_id' => $company->id]);

        // Insert password audit log
        AuditLog::create([
            'event_id'      => (string) Str::uuid(),
            'user_id'       => $admin->id,
            'user_name'     => $admin->name,
            'module'        => 'User Administration',
            'action'        => 'Admin Password Reset',
            'status'        => 'success',
            'message'       => "Admin reset password for {$targetUser->email}",
            'resource_type' => 'User',
            'resource_id'   => (string) $targetUser->id,
            'ip_address'    => '127.0.0.1',
        ]);

        $adminToken = $admin->createToken('admin-session');

        $response = $this->withToken($adminToken->plainTextToken)
            ->getJson("/api/users/{$targetUser->id}/password-audit");

        $response->assertOk()
            ->assertJsonPath('success', true);

        $data = $response->json('data');
        $this->assertNotEmpty($data);
        $this->assertEquals('Admin Password Reset', $data[0]['action']);
    }
}
