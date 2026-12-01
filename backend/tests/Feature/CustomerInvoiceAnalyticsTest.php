<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Company;
use App\Models\CrmFollowUpTask;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Payment;
use App\Models\Product;
use App\Models\SalesReturn;
use App\Models\User;
use App\Models\Warehouse;
use App\Services\Analytics\AnalyticsCacheService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class CustomerInvoiceAnalyticsTest extends TestCase
{
    use RefreshDatabase;
    use InteractsWithPermissions;

    protected Company $companyA;
    protected Company $companyB;
    protected Branch $branchA1;
    protected Branch $branchA2;
    protected Warehouse $warehouseA;
    protected User $analystUser;
    protected Product $wireProduct;
    protected Product $tentProduct;

    protected function setUp(): void
    {
        parent::setUp();

        AnalyticsCacheService::bumpVersion();

        $this->companyA = Company::create([
            'name'   => 'Nixa Electrical & Events Co',
            'code'   => 'NXA-ANL',
            'email'  => 'analytics@nixa.test',
            'active' => true,
        ]);

        $this->companyB = Company::create([
            'name'   => 'Other Tenant Corp',
            'code'   => 'OTH-ANL',
            'email'  => 'other@nixa.test',
            'active' => true,
        ]);

        $this->branchA1 = Branch::create([
            'company_id' => $this->companyA->id,
            'name'       => 'Main Branch',
            'code'       => 'BR-1',
            'active'     => true,
        ]);

        $this->branchA2 = Branch::create([
            'company_id' => $this->companyA->id,
            'name'       => 'Depot Branch',
            'code'       => 'BR-2',
            'active'     => true,
        ]);

        $this->warehouseA = Warehouse::create([
            'company_id' => $this->companyA->id,
            'branch_id'  => $this->branchA1->id,
            'name'       => 'Main Warehouse',
            'code'       => 'WH-1',
            'active'     => true,
        ]);

        $this->analystUser = User::factory()->create([
            'company_id' => $this->companyA->id,
            'branch_id'  => null,
        ]);

        $this->actingAsWithPermissions($this->analystUser, [
            'analytics.view',
            'analytics.customers.view',
            'analytics.customers.returning.view',
            'analytics.customers.retention.view',
            'analytics.customers.segments.view',
            'analytics.customers.financials.view',
            'analytics.invoices.view',
            'analytics.products.repeat_purchase.view',
            'analytics.salesperson.performance.view',
            'analytics.branch.performance.view',
            'analytics.export',
            'company.scope.all_branches',
        ]);

        $this->wireProduct = Product::create([
            'company_id'     => $this->companyA->id,
            'branch_id'      => $this->branchA1->id,
            'name'           => 'Copper Armoured Cable 10m',
            'sku'            => 'ELC-001',
            'brand'          => 'Polycab',
            'category'       => 'Electrical',
            'unit'           => 'COIL',
            'purchase_price' => 800,
            'sale_price'     => 1000,
            'tax_rate'       => 18,
            'stock_quantity' => 50,
            'active'         => true,
        ]);

        $this->tentProduct = Product::create([
            'company_id'     => $this->companyA->id,
            'branch_id'      => $this->branchA2->id,
            'name'           => 'Waterproof Event Canopy 20x20',
            'sku'            => 'TNT-001',
            'brand'          => 'NixaEvents',
            'category'       => 'Tent & Event Supplies',
            'unit'           => 'PCS',
            'purchase_price' => 3000,
            'sale_price'     => 5000,
            'tax_rate'       => 18,
            'stock_quantity' => 20,
            'active'         => true,
        ]);
    }

    protected function createFinalizedInvoice(
        Customer|int|null $customer,
        string $invoiceDate,
        float $subtotal,
        array $overrides = []
    ): Invoice {
        $tax = $overrides['tax_amount'] ?? round($subtotal * 0.18, 2);
        $discount = $overrides['discount_amount'] ?? 0.0;
        $total = $overrides['total_amount'] ?? round(max(0, $subtotal - $discount) + $tax, 2);
        $customerId = $customer instanceof Customer ? $customer->id : $customer;
        $customerName = $customer instanceof Customer ? $customer->name : ($overrides['customer_name'] ?? 'Walk-in Customer');

        $invoice = Invoice::create([
            'company_id'      => $overrides['company_id'] ?? $this->companyA->id,
            'branch_id'       => $overrides['branch_id'] ?? $this->branchA1->id,
            'customer_id'     => $customerId,
            'customer_name'   => $customerName,
            'invoice_no'      => $overrides['invoice_no'] ?? ('INV-' . uniqid()),
            'invoice_date'    => $invoiceDate,
            'due_date'        => $overrides['due_date'] ?? $invoiceDate,
            'status'          => $overrides['status'] ?? 'issued',
            'subtotal'        => $subtotal,
            'discount_amount' => $discount,
            'tax_amount'      => $tax,
            'total_amount'    => $total,
            'paid_amount'     => $overrides['paid_amount'] ?? 0,
            'created_by'      => $overrides['created_by'] ?? $this->analystUser->id,
            'salesperson_id'  => $overrides['salesperson_id'] ?? $this->analystUser->id,
        ]);

        $product = $overrides['product'] ?? $this->wireProduct;
        $qty = $overrides['qty'] ?? 1;
        InvoiceItem::create([
            'invoice_id'  => $invoice->id,
            'product_id'  => $product->id,
            'quantity'    => $qty,
            'unit_price'  => $qty > 0 ? round($subtotal / $qty, 2) : $subtotal,
            'subtotal'    => $subtotal,
            'discount_amount' => $discount,
            'total'       => $total,
        ]);

        return $invoice;
    }

    public function test_returning_vs_new_vs_repeat_and_walkin_exclusion_definitions(): void
    {
        // 1. Returning customer: 1st invoice BEFORE period (Oct 10), 2nd invoice INSIDE period (Nov 15)
        $returningCust = Customer::create([
            'company_id' => $this->companyA->id,
            'branch_id'  => $this->branchA1->id,
            'name'       => 'Alpha Traders',
            'phone'      => '9876543210',
            'type'       => 'dealer',
        ]);
        $this->createFinalizedInvoice($returningCust, '2026-10-10', 1000.00, ['status' => 'paid', 'paid_amount' => 1180.00]);
        $this->createFinalizedInvoice($returningCust, '2026-11-15', 2000.00, ['status' => 'issued']);

        // 2. New customer with TWO invoices inside the same period (Nov 05 and Nov 20):
        // Must count as NEW (not Returning!), AND as a Repeat Purchaser (>=2 invoices).
        $newRepeatCust = Customer::create([
            'company_id' => $this->companyA->id,
            'branch_id'  => $this->branchA1->id,
            'name'       => 'Beta Hardware',
            'phone'      => '9876543211',
            'type'       => 'retail',
        ]);
        $this->createFinalizedInvoice($newRepeatCust, '2026-11-05', 1500.00, ['status' => 'paid', 'paid_amount' => 1770.00]);
        $this->createFinalizedInvoice($newRepeatCust, '2026-11-20', 500.00, ['status' => 'issued']);

        // 3. One-time inactive customer (only 1 invoice on Aug 01 -> 121 days before Nov 30)
        $inactiveOneTime = Customer::create([
            'company_id' => $this->companyA->id,
            'branch_id'  => $this->branchA1->id,
            'name'       => 'Gamma OneTime',
            'phone'      => '9876543212',
        ]);
        $this->createFinalizedInvoice($inactiveOneTime, '2026-08-01', 800.00, ['status' => 'paid', 'paid_amount' => 944.00]);

        // 4. Draft, Cancelled, and Soft-deleted invoices (must be completely excluded)
        $this->createFinalizedInvoice($inactiveOneTime, '2026-11-18', 9999.00, ['status' => 'draft']);
        $this->createFinalizedInvoice($inactiveOneTime, '2026-11-19', 9999.00, ['status' => 'cancelled']);
        $deletedInv = $this->createFinalizedInvoice($inactiveOneTime, '2026-11-22', 9999.00, ['status' => 'issued']);
        $deletedInv->delete();

        // 5. Generic Walk-in customer (must NOT count as returning customer even with 2 invoices)
        $walkInCust = Customer::create([
            'company_id' => $this->companyA->id,
            'branch_id'  => $this->branchA1->id,
            'name'       => 'Walk-in Customer',
        ]);
        $this->createFinalizedInvoice($walkInCust, '2026-10-05', 300.00);
        $this->createFinalizedInvoice($walkInCust, '2026-11-12', 400.00);

        $res = $this->getJson('/api/analytics/customers/overview?from=2026-11-01&to=2026-11-30&inactivity_days=60&lost_days=180');
        $res->assertOk();

        $res->assertJsonPath('data.kpis.total_unique_customers.value', 2);
        $res->assertJsonPath('data.kpis.new_customers.value', 1);
        $res->assertJsonPath('data.kpis.returning_customers.value', 1);
        $res->assertJsonPath('data.kpis.repeat_purchasers.value', 2);
        $res->assertJsonPath('data.kpis.no_repeat_customers.value', 1);
        $res->assertJsonPath('data.kpis.active_customers.value', 2);
        $res->assertJsonPath('data.kpis.inactive_customers.value', 1);
        $res->assertJsonPath('data.kpis.lost_customers.value', 0);
        $res->assertJsonPath('data.kpis.walk_in_invoice_count', 1);
        $res->assertJsonPath('data.kpis.returning_customer_revenue.value', 2000);
        $res->assertJsonPath('data.kpis.new_customer_revenue.value', 2000);
        $res->assertJsonPath('data.kpis.returning_revenue_pct.value', 50);
    }

    public function test_invoice_analytics_reconciles_partial_payments_discounts_and_sales_returns(): void
    {
        $cust = Customer::create([
            'company_id' => $this->companyA->id,
            'branch_id'  => $this->branchA1->id,
            'name'       => 'Delta Events',
            'phone'      => '9876500011',
        ]);

        // Invoice 1: subtotal 10,000, discount 1,000 -> net taxable 9,000, tax 1,620, total 10,620
        // Paid via two partial payments totaling 5,000
        $inv1 = $this->createFinalizedInvoice($cust, '2026-11-10', 10000.00, [
            'discount_amount' => 1000.00,
            'tax_amount'      => 1620.00,
            'total_amount'    => 10620.00,
            'status'          => 'partial',
            'paid_amount'     => 5000.00,
            'due_date'        => '2026-11-20',
            'product'         => $this->tentProduct,
            'branch_id'       => $this->branchA2->id,
        ]);

        Payment::create([
            'company_id'        => $this->companyA->id,
            'branch_id'         => $this->branchA2->id,
            'invoice_id'        => $inv1->id,
            'customer_id'       => $cust->id,
            'payment_direction' => 'inward',
            'payment_method'    => 'upi',
            'amount'            => 3000.00,
            'transaction_date'  => '2026-11-10',
            'status'            => 'completed',
        ]);
        Payment::create([
            'company_id'        => $this->companyA->id,
            'branch_id'         => $this->branchA2->id,
            'invoice_id'        => $inv1->id,
            'customer_id'       => $cust->id,
            'payment_direction' => 'inward',
            'payment_method'    => 'bank_transfer',
            'amount'            => 2000.00,
            'transaction_date'  => '2026-11-12',
            'status'            => 'completed',
        ]);

        // Invoice 2: paid in full 1,180 (subtotal 1,000, tax 180)
        $inv2 = $this->createFinalizedInvoice($cust, '2026-11-15', 1000.00, [
            'tax_amount'   => 180.00,
            'total_amount' => 1180.00,
            'status'       => 'paid',
            'paid_amount'  => 1180.00,
            'branch_id'    => $this->branchA1->id,
        ]);
        Payment::create([
            'company_id'        => $this->companyA->id,
            'branch_id'         => $this->branchA1->id,
            'invoice_id'        => $inv2->id,
            'customer_id'       => $cust->id,
            'payment_direction' => 'inward',
            'payment_method'    => 'cash',
            'amount'            => 1180.00,
            'transaction_date'  => '2026-11-15',
            'status'            => 'completed',
        ]);

        // Qualifying Sales Return of taxable 1,000
        $order = \App\Models\Order::create([
            'company_id'     => $this->companyA->id,
            'branch_id'      => $this->branchA1->id,
            'customer_id'    => $cust->id,
            'order_no'       => 'ORD-RET-1',
            'total_amount'   => 1180.00,
            'tax_amount'     => 180.00,
            'status'         => 'confirmed',
        ]);
        DB::table('sales_returns')->insert([
            'return_number'    => 'SR-001',
            'company_id'       => $this->companyA->id,
            'branch_id'        => $this->branchA1->id,
            'order_id'         => $order->id,
            'warehouse_id'     => $this->warehouseA->id,
            'customer_id'      => $cust->id,
            'original_sale_id' => $inv1->id,
            'return_date'      => '2026-11-18',
            'status'           => 'completed',
            'subtotal'         => 1000.00,
            'taxable_amount'   => 1000.00,
            'total_tax'        => 180.00,
            'grand_total'      => 1180.00,
            'total_amount'     => 1180.00,
            'created_by'       => $this->analystUser->id,
            'created_at'       => now(),
            'updated_at'       => now(),
        ]);

        $res = $this->getJson('/api/analytics/invoices/overview?from=2026-11-01&to=2026-11-30');
        $res->assertOk();

        // Gross invoice value = 10,620 + 1,180 = 11,800
        // Net sales before returns = 9,000 + 1,000 = 10,000; minus return 1,000 = 9,000
        // Cash collections = 3,000 + 2,000 + 1,180 = 6,180 (not double-counted!)
        // Outstanding receivables = (10,620 - 5,000) + 0 = 5,620
        $res->assertJsonPath('data.kpis.total_finalized_invoices.value', 2);
        $res->assertJsonPath('data.kpis.total_invoice_value.value', 11800);
        $res->assertJsonPath('data.kpis.discounts.value', 1000);
        $res->assertJsonPath('data.kpis.total_tax.value', 1800);
        $res->assertJsonPath('data.kpis.sales_returns_credit_notes.value', 1000);
        $res->assertJsonPath('data.kpis.net_sales.value', 9000);
        $res->assertJsonPath('data.kpis.cash_collections.value', 6180);
        $res->assertJsonPath('data.kpis.outstanding_receivables.value', 5620);
        $res->assertJsonPath('data.kpis.paid_invoices.value', 1);
        $res->assertJsonPath('data.kpis.partially_paid_invoices.value', 1);

        // Branch-wise filtering check (branchA2 only has inv1)
        $branchRes = $this->getJson("/api/analytics/invoices/overview?from=2026-11-01&to=2026-11-30&branch_id={$this->branchA2->id}");
        $branchRes->assertOk();
        $branchRes->assertJsonPath('data.kpis.total_finalized_invoices.value', 1);
        $branchRes->assertJsonPath('data.kpis.total_invoice_value.value', 10620);
    }

    public function test_cohorts_segmentation_customer_360_repeat_products_and_crm_tasks(): void
    {
        $cust = Customer::create([
            'company_id' => $this->companyA->id,
            'branch_id'  => $this->branchA1->id,
            'name'       => 'Apex Electricals',
            'phone'      => '9876540000',
            'type'       => 'wholesale',
        ]);

        // Jan, Feb, Mar cohort purchases
        $this->createFinalizedInvoice($cust, '2026-01-10', 20000.00, ['status' => 'paid', 'paid_amount' => 23600.00, 'qty' => 20]);
        $this->createFinalizedInvoice($cust, '2026-02-12', 18000.00, ['status' => 'paid', 'paid_amount' => 21240.00, 'qty' => 18]);
        $this->createFinalizedInvoice($cust, '2026-03-14', 22000.00, ['status' => 'paid', 'paid_amount' => 25960.00, 'qty' => 22]);

        // Cohorts
        $cohorts = $this->getJson('/api/analytics/customers/cohorts?from=2026-01-01&to=2026-03-31');
        $cohorts->assertOk();
        $cohorts->assertJsonPath('data.cohorts.0.cohort_month', '2026-01');
        $cohorts->assertJsonPath('data.cohorts.0.initial_count', 1);
        $cohorts->assertJsonPath('data.cohorts.0.periods.1.retention_pct', 100);
        $cohorts->assertJsonPath('data.cohorts.0.periods.2.retention_pct', 100);

        // Customer 360 Purchase Intelligence
        $c360 = $this->getJson("/api/analytics/customers/{$cust->id}/purchase-intelligence");
        $c360->assertOk();
        $c360->assertJsonPath('data.overview.total_lifetime_invoices', 3);
        $c360->assertJsonPath('data.overview.first_purchase', '2026-01-10');
        $c360->assertJsonPath('data.overview.last_purchase', '2026-03-14');
        $c360->assertJsonPath('data.overview.customer_lifetime_value', 60000);
        $c360->assertJsonPath('data.behaviour.top_products.0.product_id', $this->wireProduct->id);
        $c360->assertJsonPath('data.behaviour.top_products.0.purchase_count', 3);

        // Repeat Purchase Products filtered by category
        $prodRes = $this->getJson('/api/analytics/products/repeat-purchase?from=2026-01-01&to=2026-03-31&category=Electrical');
        $prodRes->assertOk();
        $prodRes->assertJsonPath('data.products.0.product_id', $this->wireProduct->id);
        $prodRes->assertJsonPath('data.products.0.repeat_customers', 1);
        $prodRes->assertJsonPath('data.products.0.repeat_purchase_rate_pct', 100);

        // Segmentation & RFM
        $segRes = $this->getJson('/api/analytics/customers/segments?from=2026-01-01&to=2026-03-31');
        $segRes->assertOk();
        $segRes->assertJsonPath('data.data.0.customer_id', $cust->id);
        $segRes->assertJsonPath('data.data.0.segment', 'High Value');

        // CRM Follow-up Task creation from retention opportunity list
        $taskRes = $this->postJson('/api/analytics/customers/follow-up-tasks', [
            'customer_id'    => $cust->id,
            'title'          => 'Quarterly restock check-in',
            'task_type'      => 'retention_follow_up',
            'priority'       => 'high',
            'source_segment' => 'at_risk',
            'due_date'       => '2026-12-05',
        ]);
        $taskRes->assertCreated();
        $this->assertDatabaseHas('crm_follow_up_tasks', [
            'customer_id' => $cust->id,
            'title'       => 'Quarterly restock check-in',
            'status'      => 'open',
        ]);
    }

    public function test_rbac_financial_redaction_cross_tenant_isolation_and_export_authorization(): void
    {
        $cust = Customer::create([
            'company_id' => $this->companyA->id,
            'branch_id'  => $this->branchA1->id,
            'name'       => 'Confidential Client',
            'phone'      => '9811112222',
        ]);
        $this->createFinalizedInvoice($cust, '2026-11-10', 12000.00, ['status' => 'issued']);

        // Staff user WITHOUT analytics.customers.financials.view and WITHOUT analytics.export
        $basicStaff = User::factory()->create([
            'company_id' => $this->companyA->id,
            'branch_id'  => $this->branchA1->id,
        ]);
        $this->actingAsWithPermissions($basicStaff, [
            'analytics.view',
            'analytics.customers.view',
        ]);

        // Cross-tenant company access must be rejected with 403
        $crossTenant = $this->getJson("/api/analytics/customers/overview?company_id={$this->companyB->id}");
        $crossTenant->assertStatus(403);

        // Purchase history must redact financial fields for non-financial staff
        $histRes = $this->getJson('/api/analytics/customers/purchase-history?from=2026-11-01&to=2026-11-30');
        $histRes->assertOk();
        $firstRow = $histRes->json('data.data.0');
        $this->assertArrayNotHasKey('total_purchase_amount', $firstRow);
        $this->assertArrayNotHasKey('outstanding_balance', $firstRow);
        $this->assertArrayNotHasKey('total_payments', $firstRow);

        // Export without permission must return 403
        $exportForbidden = $this->postJson('/api/analytics/exports', [
            'report_type' => 'customer_analytics',
            'format'      => 'csv',
        ]);
        $exportForbidden->assertStatus(403);

        // Authorized export succeeds with CSV header & neutralizes formula injection
        $formulaCust = Customer::create([
            'company_id' => $this->companyA->id,
            'branch_id'  => $this->branchA1->id,
            'name'       => '=CMD("calc")',
            'phone'      => '9811113333',
        ]);
        $this->createFinalizedInvoice($formulaCust, '2026-11-11', 500.00);

        $this->actingAsWithPermissions($this->analystUser, ['analytics.export', 'analytics.customers.view', 'analytics.customers.financials.view', 'company.scope.all_branches']);
        $exportOk = $this->post('/api/analytics/exports', [
            'report_type' => 'customer_analytics',
            'format'      => 'csv',
            'from'        => '2026-11-01',
            'to'          => '2026-11-30',
        ]);
        $exportOk->assertOk();
        $csvContent = $exportOk->streamedContent();
        $this->assertStringContainsString("'=CMD", $csvContent);
    }

    public function test_empty_reporting_period_and_zero_baseline_return_null_deltas(): void
    {
        $res = $this->getJson('/api/analytics/customers/overview?from=2025-01-01&to=2025-01-31');
        $res->assertOk();
        $res->assertJsonPath('data.kpis.total_unique_customers.value', 0);
        $res->assertJsonPath('data.kpis.total_unique_customers.change_pct', null);
        $res->assertJsonPath('data.kpis.returning_customer_revenue.value', 0);
        $res->assertJsonPath('data.kpis.returning_customer_revenue.change_pct', null);
    }

    public function test_invoice_date_precedence_presets_opportunities_and_excel_export(): void
    {
        $cust = Customer::create([
            'company_id' => $this->companyA->id,
            'branch_id'  => $this->branchA1->id,
            'name'       => 'Surya Builders',
            'phone'      => '9876599999',
        ]);

        // Invoice created today (Dec 2026) but business invoice_date is in Sep & Oct 2026
        $this->createFinalizedInvoice($cust, '2026-09-01', 30000.00, ['status' => 'paid', 'paid_amount' => 35400.00]);
        $this->createFinalizedInvoice($cust, '2026-10-01', 25000.00, ['status' => 'paid', 'paid_amount' => 29500.00]);

        // Must appear in Oct returning analytics (invoice_date=2026-10-01), NOT Dec
        $octRet = $this->getJson('/api/analytics/customers/returning?from=2026-10-01&to=2026-10-31&group_by=monthly');
        $octRet->assertOk();
        $octRet->assertJsonPath('data.summary.returning_customers', 1);
        $octRet->assertJsonPath('data.summary.returning_customer_revenue', 25000);

        // Retention opportunities: last purchase Oct 01 -> 61 days before Dec 01 -> High-Value Inactive / At-Risk
        $oppRes = $this->getJson('/api/analytics/customers/follow-up-opportunities?inactivity_days=60');
        $oppRes->assertOk();
        $this->assertGreaterThanOrEqual(1, $oppRes->json('data.counts.high_value_inactive'));

        // Filter presets save, list, delete
        $presetCreate = $this->postJson('/api/analytics/presets', [
            'scope'   => 'customer_analytics',
            'name'    => 'Q3 Returning Focus',
            'filters' => ['period' => '90d', 'inactivity_days' => 60],
        ]);
        $presetCreate->assertCreated();
        $presetId = $presetCreate->json('data.id');

        $presetList = $this->getJson('/api/analytics/presets?scope=customer_analytics');
        $presetList->assertOk();
        $this->assertCount(1, $presetList->json('data'));

        $this->deleteJson("/api/analytics/presets/{$presetId}")->assertOk();

        // Excel export
        $xlsRes = $this->post('/api/analytics/exports', [
            'report_type' => 'invoice_analytics',
            'format'      => 'excel',
            'from'        => '2026-09-01',
            'to'          => '2026-10-31',
        ]);
        $xlsRes->assertOk();
        $this->assertStringContainsString('<Workbook', $xlsRes->streamedContent());

        // Invoice trends (category contribution, salesperson, branch, series) & payment analysis
        $trendsRes = $this->getJson('/api/analytics/invoices/trends?from=2026-09-01&to=2026-10-31&group_by=monthly');
        $trendsRes->assertOk();
        $trendsRes->assertJsonStructure([
            'success',
            'data' => [
                'series',
                'value_distribution',
                'category_contribution',
                'salesperson_performance',
                'branch_performance',
            ],
        ]);
        $trendsRes->assertJsonPath('data.category_contribution.0.category', 'Electrical');
        $trendsRes->assertJsonPath('data.category_contribution.0.invoice_count', 2);

        $payRes = $this->getJson('/api/analytics/invoices/payment-analysis?from=2026-09-01&to=2026-10-31');
        $payRes->assertOk();
        $payRes->assertJsonStructure([
            'success',
            'data' => [
                'status_breakdown',
                'payment_methods',
                'summary' => ['total_billed', 'allocated_paid', 'cash_collections', 'outstanding_receivables', 'collection_rate_pct'],
                'invoices',
                'meta',
            ],
        ]);
    }
}
