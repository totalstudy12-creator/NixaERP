<?php

namespace Tests\Feature;

use App\Models\BankAccount;
use App\Models\Branch;
use App\Models\Company;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Supplier;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class TenantIsolationAndIdempotencySecurityTest extends TestCase
{
    use RefreshDatabase, InteractsWithPermissions;

    protected Company $company1;
    protected Company $company2;
    protected Branch $branch1;
    protected Branch $branch2;
    protected User $user1;
    protected User $user2;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');

        $this->company1 = Company::create([
            'name'   => 'Company One Corp',
            'code'   => 'C1',
            'email'  => 'c1@example.com',
            'active' => true,
        ]);

        $this->company2 = Company::create([
            'name'   => 'Company Two Corp',
            'code'   => 'C2',
            'email'  => 'c2@example.com',
            'active' => true,
        ]);

        $this->branch1 = Branch::create([
            'company_id' => $this->company1->id,
            'name'       => 'Main Branch C1',
            'code'       => 'B1',
            'active'     => true,
        ]);

        $this->branch2 = Branch::create([
            'company_id' => $this->company2->id,
            'name'       => 'Main Branch C2',
            'code'       => 'B2',
            'active'     => true,
        ]);

        $this->user1 = User::factory()->create([
            'name'       => 'User Company 1',
            'email'      => 'user1@example.com',
            'company_id' => $this->company1->id,
            'branch_id'  => $this->branch1->id,
        ]);

        $this->user2 = User::factory()->create([
            'name'       => 'User Company 2',
            'email'      => 'user2@example.com',
            'company_id' => $this->company2->id,
            'branch_id'  => $this->branch2->id,
        ]);
    }

    public function test_non_admin_cannot_access_other_company_invoice(): void
    {
        $customer2 = Customer::create([
            'company_id'   => $this->company2->id,
            'branch_id'    => $this->branch2->id,
            'name'         => 'Customer Comp 2',
            'billing_city' => 'Mumbai',
        ]);

        $invoice2 = Invoice::create([
            'company_id'   => $this->company2->id,
            'branch_id'    => $this->branch2->id,
            'customer_id'  => $customer2->id,
            'invoice_no'   => 'INV-C2-001',
            'total_amount' => 5000.00,
            'status'       => 'issued',
        ]);

        $permissions = ['view invoices', 'edit invoices', 'delete invoices'];

        // 1. Reading Company 2 invoice by User 1 must return 403 Forbidden
        $resShow = $this->actingAsWithPermissions($this->user1, $permissions)
            ->getJson("/api/invoices/{$invoice2->id}");
        $resShow->assertStatus(403);

        // 2. Updating Company 2 invoice by User 1 must return 403 Forbidden
        $resUpdate = $this->actingAsWithPermissions($this->user1, $permissions)
            ->putJson("/api/invoices/{$invoice2->id}", [
                'company_id'   => $this->company2->id,
                'customer_id'  => $customer2->id,
                'total_amount' => 9999.00,
                'items'        => [],
            ]);
        $resUpdate->assertStatus(403);

        // 3. Deleting Company 2 invoice by User 1 must return 403 Forbidden
        $resDelete = $this->actingAsWithPermissions($this->user1, $permissions)
            ->deleteJson("/api/invoices/{$invoice2->id}");
        $resDelete->assertStatus(403);
    }

    public function test_invoice_listing_enforces_tenant_scope_and_blocks_cross_company_spoofing(): void
    {
        $cust1 = Customer::create([
            'company_id'   => $this->company1->id,
            'branch_id'    => $this->branch1->id,
            'name'         => 'Cust 1',
            'billing_city' => 'Delhi',
        ]);

        $cust2 = Customer::create([
            'company_id'   => $this->company2->id,
            'branch_id'    => $this->branch2->id,
            'name'         => 'Cust 2',
            'billing_city' => 'Mumbai',
        ]);

        $inv1 = Invoice::create([
            'company_id'   => $this->company1->id,
            'branch_id'    => $this->branch1->id,
            'customer_id'  => $cust1->id,
            'invoice_no'   => 'INV-C1-001',
            'total_amount' => 1000.00,
            'status'       => 'issued',
        ]);

        $inv2 = Invoice::create([
            'company_id'   => $this->company2->id,
            'branch_id'    => $this->branch2->id,
            'customer_id'  => $cust2->id,
            'invoice_no'   => 'INV-C2-002',
            'total_amount' => 2000.00,
            'status'       => 'issued',
        ]);

        // User 1 requests invoice listing without company_id
        $res = $this->actingAsWithPermissions($this->user1, ['view invoices'])
            ->getJson('/api/invoices');

        $res->assertStatus(200);
        $invoiceIds = collect($res->json('data', []))->pluck('id')->all();
        $this->assertContains($inv1->id, $invoiceIds);
        $this->assertNotContains($inv2->id, $invoiceIds);

        // User 1 attempts to pass ?company_id=Company2 -> must be rejected with 403
        $resCross = $this->actingAsWithPermissions($this->user1, ['view invoices'])
            ->getJson("/api/invoices?company_id={$this->company2->id}");

        $resCross->assertStatus(403);
    }

    public function test_non_admin_cannot_access_other_company_customer(): void
    {
        $customer2 = Customer::create([
            'company_id'   => $this->company2->id,
            'branch_id'    => $this->branch2->id,
            'name'         => 'Protected Customer C2',
            'billing_city' => 'Pune',
        ]);

        $permissions = ['view customers', 'edit customers', 'delete customers'];

        // Show
        $res = $this->actingAsWithPermissions($this->user1, $permissions)
            ->getJson("/api/customers/{$customer2->id}");
        $res->assertStatus(403);

        // Update
        $resUpdate = $this->actingAsWithPermissions($this->user1, $permissions)
            ->putJson("/api/customers/{$customer2->id}", [
                'name'         => 'Hacked Customer',
                'billing_city' => 'Hacked',
            ]);
        $resUpdate->assertStatus(403);

        // Delete
        $resDelete = $this->actingAsWithPermissions($this->user1, $permissions)
            ->deleteJson("/api/customers/{$customer2->id}");
        $resDelete->assertStatus(403);
    }

    public function test_non_admin_cannot_access_other_company_warehouse_or_branch(): void
    {
        $wh2 = Warehouse::create([
            'company_id' => $this->company2->id,
            'branch_id'  => $this->branch2->id,
            'name'       => 'Warehouse C2',
            'active'     => true,
        ]);

        $permissions = ['view warehouses', 'view branches'];

        $resWh = $this->actingAsWithPermissions($this->user1, $permissions)
            ->getJson("/api/warehouses/{$wh2->id}");
        $resWh->assertStatus(403);

        $resBr = $this->actingAsWithPermissions($this->user1, $permissions)
            ->getJson("/api/branches/{$this->branch2->id}");
        $resBr->assertStatus(403);
    }

    public function test_idempotency_service_prevents_duplicate_payments(): void
    {
        $account = BankAccount::create([
            'company_id'      => $this->company1->id,
            'branch_id'       => $this->branch1->id,
            'account_name'    => 'Current Account',
            'account_type'    => 'bank',
            'current_balance' => 50000.00,
            'is_active'       => true,
        ]);

        $permissions = ['view payments', 'create payments'];
        $idempotencyKey = 'payment-idemp-key-unique-12345';

        $payload = [
            'company_id'        => $this->company1->id,
            'branch_id'         => $this->branch1->id,
            'bank_account_id'   => $account->id,
            'amount'            => 1500.00,
            'payment_method'    => 'bank_transfer',
            'payment_direction' => 'inward',
            'status'            => 'completed',
            'reference_no'      => 'REF-IDEMP-001',
        ];

        // First submission
        $res1 = $this->actingAsWithPermissions($this->user1, $permissions)
            ->withHeader('X-Idempotency-Key', $idempotencyKey)
            ->postJson('/api/payments', $payload);

        $res1->assertStatus(201);
        $firstId = $res1->json('id');
        $this->assertNotNull($firstId);

        // Immediate duplicate submission with exact same key
        $res2 = $this->actingAsWithPermissions($this->user1, $permissions)
            ->withHeader('X-Idempotency-Key', $idempotencyKey)
            ->postJson('/api/payments', $payload);

        $res2->assertStatus(201)
            ->assertHeader('X-Idempotent-Replayed', 'true')
            ->assertJsonPath('id', $firstId);

        // Database must contain exactly 1 payment record
        $this->assertEquals(1, Payment::where('reference_no', 'REF-IDEMP-001')->count());

        // Account balance should only have increased once: 50,000 + 1,500 = 51,500
        $this->assertEquals(51500.00, (float) $account->fresh()->current_balance);
    }

    public function test_security_headers_and_request_id_present_on_all_responses(): void
    {
        $res = $this->getJson('/api/status');

        $res->assertStatus(200)
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('X-Frame-Options', 'SAMEORIGIN')
            ->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
            ->assertJsonPath('status', 'ok')
            ->assertJsonPath('database', 'connected');

        $this->assertNotEmpty($res->headers->get('X-Request-Id'));
    }

    public function test_svg_sanitizer_rejects_foreign_object_and_javascript_uris(): void
    {
        $user = $this->user1;

        // 1. foreignObject with script
        $foreignSvg = UploadedFile::fake()->createWithContent(
            'foreign.svg',
            '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject width="100" height="100"><script>alert(1)</script></foreignObject></svg>'
        );
        $resForeign = $this->actingAsWithPermissions($user, ['create uploads'])
            ->postJson('/api/uploads', ['file' => $foreignSvg]);
        $resForeign->assertStatus(422);

        // 2. xlink:href with javascript
        $xlinkSvg = UploadedFile::fake()->createWithContent(
            'xlink.svg',
            '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><a xlink:href="javascript:alert(1)"><rect width="10" height="10"/></a></svg>'
        );
        $resXlink = $this->actingAsWithPermissions($user, ['create uploads'])
            ->postJson('/api/uploads', ['file' => $xlinkSvg]);
        $resXlink->assertStatus(422);
    }
}
