<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Company;
use App\Models\Customer;
use App\Models\Role;
use App\Models\User;
use App\Models\UserSession;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class BranchWiseLoginAndTenantIsolationTest extends TestCase
{
    use RefreshDatabase, InteractsWithPermissions;

    protected Company $company1;
    protected Company $company2;
    protected Branch $branch1;
    protected Branch $branch2;
    protected Branch $branch1b;

    protected function setUp(): void
    {
        parent::setUp();

        $this->company1 = Company::create([
            'name'   => 'Apex Technologies',
            'code'   => 'APEX',
            'email'  => 'apex@corp.local',
            'active' => true,
        ]);

        $this->company2 = Company::create([
            'name'   => 'Nova Logistics',
            'code'   => 'NOVA',
            'email'  => 'nova@corp.local',
            'active' => true,
        ]);

        $this->branch1 = Branch::create([
            'company_id' => $this->company1->id,
            'name'       => 'Apex Central HQ',
            'code'       => 'APEX-HQ',
            'active'     => true,
        ]);

        $this->branch1b = Branch::create([
            'company_id' => $this->company1->id,
            'name'       => 'Apex South Hub',
            'code'       => 'APEX-S',
            'active'     => true,
        ]);

        $this->branch2 = Branch::create([
            'company_id' => $this->company2->id,
            'name'       => 'Nova Airport Dock',
            'code'       => 'NOVA-AIR',
            'active'     => true,
        ]);
    }

    public function test_branch_employee_with_valid_assignment_logs_in_and_receives_tenant_context(): void
    {
        $employeeRole = Role::firstOrCreate(['name' => 'Sales Staff']);
        $employee = User::factory()->create([
            'name'       => 'Rajesh Kumar',
            'email'      => 'rajesh@apex.local',
            'password'   => Hash::make('SecretPass123'),
            'company_id' => $this->company1->id,
            'branch_id'  => $this->branch1->id,
        ]);
        $employee->roles()->sync([$employeeRole->id]);

        $response = $this->postJson('/api/auth/login', [
            'email'    => 'rajesh@apex.local',
            'password' => 'SecretPass123',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('user.id', $employee->id)
            ->assertJsonPath('user.company_id', $this->company1->id)
            ->assertJsonPath('user.company_name', 'Apex Technologies')
            ->assertJsonPath('user.branch_id', $this->branch1->id)
            ->assertJsonPath('user.branch_name', 'Apex Central HQ')
            ->assertJsonPath('user.tenant_scope', 'branch')
            ->assertJsonPath('user.can_switch_context', false)
            ->assertJsonPath('user.can_switch_company', false)
            ->assertJsonPath('user.can_switch_branch', false);

        // Verify session recorded the active company and branch
        $session = UserSession::where('user_id', $employee->id)->latest('id')->first();
        $this->assertNotNull($session);
        $this->assertEquals($this->company1->id, $session->active_company_id);
        $this->assertEquals($this->branch1->id, $session->active_branch_id);
    }

    public function test_employee_without_company_assignment_is_denied_login(): void
    {
        $unassignedUser = User::factory()->create([
            'name'       => 'Unassigned Staff',
            'email'      => 'unassigned@corp.local',
            'password'   => Hash::make('SecretPass123'),
            'company_id' => null,
            'branch_id'  => null,
        ]);

        $response = $this->postJson('/api/auth/login', [
            'email'    => 'unassigned@corp.local',
            'password' => 'SecretPass123',
        ]);

        $response->assertStatus(403)
            ->assertJsonPath('error_code', 'MISSING_COMPANY');
    }

    public function test_employee_without_branch_assignment_is_denied_login(): void
    {
        $branchlessUser = User::factory()->create([
            'name'       => 'No Branch Staff',
            'email'      => 'nobranch@apex.local',
            'password'   => Hash::make('SecretPass123'),
            'company_id' => $this->company1->id,
            'branch_id'  => null,
        ]);

        $response = $this->postJson('/api/auth/login', [
            'email'    => 'nobranch@apex.local',
            'password' => 'SecretPass123',
        ]);

        $response->assertStatus(403)
            ->assertJsonPath('error_code', 'MISSING_BRANCH');
    }

    public function test_employee_with_inactive_company_is_denied_login(): void
    {
        $inactiveCo = Company::create([
            'name'   => 'Suspended Org',
            'code'   => 'SUSP',
            'active' => false,
        ]);
        $branch = Branch::create([
            'company_id' => $inactiveCo->id,
            'name'       => 'Branch 1',
            'active'     => true,
        ]);

        User::factory()->create([
            'email'      => 'inactive_co@corp.local',
            'password'   => Hash::make('SecretPass123'),
            'company_id' => $inactiveCo->id,
            'branch_id'  => $branch->id,
        ]);

        $response = $this->postJson('/api/auth/login', [
            'email'    => 'inactive_co@corp.local',
            'password' => 'SecretPass123',
        ]);

        $response->assertStatus(403)
            ->assertJsonPath('error_code', 'INACTIVE_COMPANY');
    }

    public function test_employee_with_inactive_branch_is_denied_login(): void
    {
        $inactiveBranch = Branch::create([
            'company_id' => $this->company1->id,
            'name'       => 'Closed Facility',
            'active'     => false,
        ]);

        User::factory()->create([
            'email'      => 'closed_br@apex.local',
            'password'   => Hash::make('SecretPass123'),
            'company_id' => $this->company1->id,
            'branch_id'  => $inactiveBranch->id,
        ]);

        $response = $this->postJson('/api/auth/login', [
            'email'    => 'closed_br@apex.local',
            'password' => 'SecretPass123',
        ]);

        $response->assertStatus(403)
            ->assertJsonPath('error_code', 'INACTIVE_BRANCH');
    }

    public function test_employee_with_branch_company_mismatch_is_denied_login(): void
    {
        // Branch 2 belongs to Company 2, but User is assigned to Company 1
        User::factory()->create([
            'email'      => 'mismatch@corp.local',
            'password'   => Hash::make('SecretPass123'),
            'company_id' => $this->company1->id,
            'branch_id'  => $this->branch2->id,
        ]);

        $response = $this->postJson('/api/auth/login', [
            'email'    => 'mismatch@corp.local',
            'password' => 'SecretPass123',
        ]);

        $response->assertStatus(403)
            ->assertJsonPath('error_code', 'BRANCH_COMPANY_MISMATCH');
    }

    public function test_regular_employee_cannot_switch_tenant_context(): void
    {
        $employee = User::factory()->create([
            'name'       => 'Pooja Sharma',
            'email'      => 'pooja@apex.local',
            'company_id' => $this->company1->id,
            'branch_id'  => $this->branch1->id,
        ]);

        $res = $this->actingAs($employee, 'sanctum')
            ->postJson('/api/tenant/switch-context', [
                'company_id' => $this->company2->id,
                'branch_id'  => $this->branch2->id,
            ]);

        $res->assertStatus(403);
    }

    public function test_super_admin_can_switch_tenant_context_and_persist_in_session(): void
    {
        $superAdminRole = Role::firstOrCreate(['name' => 'Super Admin']);
        $admin = User::factory()->create([
            'name'       => 'Global Administrator',
            'email'      => 'root@raptor.corp',
            'company_id' => null,
            'branch_id'  => null,
        ]);
        $admin->roles()->sync([$superAdminRole->id]);

        // Create an active session for the admin
        $session = UserSession::create([
            'user_id'            => $admin->id,
            'token_hash'         => hash('sha256', 'mock_sanctum_token'),
            'ip_address'         => '127.0.0.1',
            'user_agent'         => 'PHPUnit Test',
            'device_type'        => 'desktop',
            'login_at'           => now(),
            'last_activity_at'   => now(),
            'is_active'          => true,
            'active_company_id'  => null,
            'active_branch_id'   => null,
        ]);

        $res = $this->actingAs($admin, 'sanctum')
            ->postJson('/api/tenant/switch-context', [
                'company_id' => $this->company2->id,
                'branch_id'  => $this->branch2->id,
            ]);

        $res->assertStatus(200)
            ->assertJsonPath('data.user.active_company_id', $this->company2->id)
            ->assertJsonPath('data.user.active_company_name', 'Nova Logistics')
            ->assertJsonPath('data.user.active_branch_id', $this->branch2->id)
            ->assertJsonPath('data.user.active_branch_name', 'Nova Airport Dock');

        $session->refresh();
        $this->assertEquals($this->company2->id, $session->active_company_id);
        $this->assertEquals($this->branch2->id, $session->active_branch_id);
    }

    public function test_creating_user_with_mismatched_branch_fails_validation(): void
    {
        $admin = User::factory()->create(['email' => 'admin_user_mgmt@corp.local']);
        $permissions = ['create users', 'users.view', 'view users'];

        $res = $this->actingAsWithPermissions($admin, $permissions)
            ->postJson('/api/users', [
                'name'       => 'Test Staff',
                'email'      => 'test.staff@corp.local',
                'password'   => 'SecretPassword123',
                'company_id' => $this->company1->id,
                'branch_id'  => $this->branch2->id, // Mismatched: branch2 is in company2
                'role_ids'   => [],
            ]);

        $res->assertStatus(422)
            ->assertJsonValidationErrors(['branch_id']);
    }

    public function test_updating_user_facility_assignment_validates_and_revokes_other_sessions(): void
    {
        $admin = User::factory()->create(['email' => 'admin_updater@corp.local']);
        $permissions = ['edit users', 'users.view', 'view users'];

        $targetUser = User::factory()->create([
            'name'       => 'Target Employee',
            'email'      => 'target@apex.local',
            'company_id' => $this->company1->id,
            'branch_id'  => $this->branch1->id,
        ]);

        $oldSession = UserSession::create([
            'user_id'            => $targetUser->id,
            'token_hash'         => hash('sha256', 'old_session_token'),
            'ip_address'         => '127.0.0.1',
            'login_at'           => now(),
            'last_activity_at'   => now(),
            'is_active'          => true,
            'active_company_id'  => $this->company1->id,
            'active_branch_id'   => $this->branch1->id,
        ]);

        // Move employee from branch1 to branch1b
        $res = $this->actingAsWithPermissions($admin, $permissions)
            ->putJson("/api/users/{$targetUser->id}", [
                'name'       => 'Target Employee',
                'email'      => 'target@apex.local',
                'company_id' => $this->company1->id,
                'branch_id'  => $this->branch1b->id,
            ]);

        $res->assertStatus(200);

        $targetUser->refresh();
        $this->assertEquals($this->branch1b->id, $targetUser->branch_id);

        $oldSession->refresh();
        $this->assertFalse((bool) $oldSession->is_active);
    }

    public function test_branch_employee_attempting_to_spoof_different_company_query_gets_403(): void
    {
        $employee = User::factory()->create([
            'name'       => 'Restricted Employee',
            'email'      => 'restricted@apex.local',
            'company_id' => $this->company1->id,
            'branch_id'  => $this->branch1->id,
        ]);

        $permissions = ['view customers', 'customers.view'];

        // Employee from company 1 explicitly requests company 2's customers
        $res = $this->actingAsWithPermissions($employee, $permissions)
            ->getJson("/api/customers?company_id={$this->company2->id}");

        $res->assertStatus(403);
    }

    public function test_branch_employee_cannot_create_payment_for_invoice_of_another_branch(): void
    {
        $employee = User::factory()->create([
            'name'       => 'Branch 1 Cashier',
            'email'      => 'cashier1@apex.local',
            'company_id' => $this->company1->id,
            'branch_id'  => $this->branch1->id,
        ]);

        $customer = Customer::create([
            'company_id' => $this->company1->id,
            'branch_id'  => $this->branch1b->id,
            'name'       => 'Branch 1B Customer',
            'email'      => 'cust1b@example.com',
            'phone'      => '9998887771',
        ]);

        $invoice = \App\Models\Invoice::create([
            'company_id'   => $this->company1->id,
            'branch_id'    => $this->branch1b->id,
            'customer_id'  => $customer->id,
            'invoice_no'   => 'INV-1B-001',
            'total_amount' => 5000.00,
            'status'       => 'issued',
        ]);

        $permissions = ['create payments', 'payments.create', 'view invoices', 'invoices.view'];

        // Employee from branch 1 attempts to pay invoice belonging to branch 1b
        $res = $this->actingAsWithPermissions($employee, $permissions)
            ->postJson('/api/payments', [
                'company_id'        => $this->company1->id,
                'branch_id'         => $this->branch1->id,
                'invoice_id'        => $invoice->id,
                'amount'            => 1000.00,
                'payment_method'    => 'cash',
                'payment_direction' => 'inward',
                'status'            => 'completed',
            ]);

        $res->assertStatus(403);
    }

    public function test_order_creation_enforces_branch_employee_scope(): void
    {
        $employee = User::factory()->create([
            'name'       => 'Branch 1 Rep',
            'email'      => 'rep1@apex.local',
            'company_id' => $this->company1->id,
            'branch_id'  => $this->branch1->id,
        ]);

        $customer = Customer::create([
            'company_id' => $this->company1->id,
            'branch_id'  => $this->branch1->id,
            'name'       => 'Test Order Customer',
            'email'      => 'ordercust@apex.local',
            'phone'      => '9998887772',
        ]);

        $product = \App\Models\Product::create([
            'company_id' => $this->company1->id,
            'branch_id'  => $this->branch1->id,
            'name'       => 'Hardware Widget',
            'sku'        => 'WDG-001',
            'price'      => 150.00,
        ]);

        $permissions = ['create orders', 'orders.create'];

        // 1. Branch 1 employee trying to create order for branch1b is rejected with 403
        $spoofRes = $this->actingAsWithPermissions($employee, $permissions)
            ->postJson('/api/orders', [
                'company_id'   => $this->company1->id,
                'branch_id'    => $this->branch1b->id,
                'customer_id'  => $customer->id,
                'total_amount' => 150.00,
                'items'        => [
                    [
                        'product_id' => $product->id,
                        'qty'        => 1,
                        'price'      => 150.00,
                    ],
                ],
            ]);
        $spoofRes->assertStatus(403);

        // 2. Branch 1 employee creating order succeeds and assigns their authorized branch
        $res = $this->actingAsWithPermissions($employee, $permissions)
            ->postJson('/api/orders', [
                'company_id'   => $this->company1->id,
                'customer_id'  => $customer->id,
                'total_amount' => 150.00,
                'items'        => [
                    [
                        'product_id' => $product->id,
                        'qty'        => 1,
                        'price'      => 150.00,
                    ],
                ],
            ]);

        $res->assertStatus(201);
        $orderId = $res->json('id');
        $this->assertNotNull($orderId);

        // Verify database row was assigned to employee's authorized branch
        $savedOrder = \App\Models\Order::find($orderId);
        $this->assertEquals($this->branch1->id, $savedOrder->branch_id);
    }

    public function test_attendance_scoped_to_user_assigned_tenant(): void
    {
        $empRecord1 = \App\Models\Employee::create([
            'company_id'    => $this->company1->id,
            'branch_id'     => $this->branch1->id,
            'employee_code' => 'EMP-001',
            'first_name'    => 'Anil',
            'last_name'     => 'Sharma',
            'email'         => 'anil@apex.local',
            'phone'         => '9876543210',
            'gender'        => 'Male',
        ]);

        $empRecord2 = \App\Models\Employee::create([
            'company_id'    => $this->company2->id,
            'branch_id'     => $this->branch2->id,
            'employee_code' => 'EMP-002',
            'first_name'    => 'Vikram',
            'last_name'     => 'Singh',
            'email'         => 'vikram@nova.local',
            'phone'         => '9876543211',
            'gender'        => 'Male',
        ]);

        \App\Models\Attendance::create([
            'employee_id' => $empRecord1->id,
            'date'        => now()->toDateString(),
            'status'      => 'present',
        ]);

        \App\Models\Attendance::create([
            'employee_id' => $empRecord2->id,
            'date'        => now()->toDateString(),
            'status'      => 'present',
        ]);

        $branch1User = User::factory()->create([
            'name'       => 'HR Apex',
            'email'      => 'hr@apex.local',
            'company_id' => $this->company1->id,
            'branch_id'  => $this->branch1->id,
        ]);

        $permissions = ['view attendance', 'attendance.view'];

        $res = $this->actingAsWithPermissions($branch1User, $permissions)
            ->getJson('/api/attendance');

        $res->assertStatus(200);
        $data = $res->json('data');
        $this->assertCount(1, $data);
        $this->assertEquals($empRecord1->id, $data[0]['employee_id']);
    }

    public function test_all_audited_models_provide_company_and_branch_relationships(): void
    {
        $models = [
            \App\Models\StockMovement::class,
            \App\Models\BankReconciliation::class,
            \App\Models\BankStatement::class,
            \App\Models\BankStatementTransaction::class,
            \App\Models\SystemErrorLog::class,
            \App\Models\ApiRequestLog::class,
            \App\Models\LoginAttempt::class,
            \App\Models\Order::class,
            \App\Models\Invoice::class,
            \App\Models\Payment::class,
            \App\Models\Warehouse::class,
            \App\Models\Customer::class,
            \App\Models\Employee::class,
        ];

        foreach ($models as $modelClass) {
            $instance = new $modelClass();
            $this->assertTrue(method_exists($instance, 'company'), "Model {$modelClass} missing company() relation");
            if ($modelClass !== \App\Models\BankStatementTransaction::class) {
                $this->assertTrue(method_exists($instance, 'branch'), "Model {$modelClass} missing branch() relation");
            }
        }
    }
}