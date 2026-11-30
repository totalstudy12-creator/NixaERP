<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Customer;
use App\Models\DemandForecast;
use App\Models\FestivalSeasonalEvent;
use App\Models\InventoryReorderRecommendation;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Product;
use App\Models\PurchaseInvoice;
use App\Models\ReturnItem;
use App\Models\SalesReturn;
use App\Models\Supplier;
use App\Models\User;
use App\Services\DemandIntelligence\DemandForecastService;
use App\Services\DemandIntelligence\InventoryReorderService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DemandIntelligenceApiTest extends TestCase
{
    use RefreshDatabase;
    use InteractsWithPermissions;

    protected User $adminUser;
    protected Company $companyA;
    protected Company $companyB;
    protected Product $productA;
    protected Customer $customerA;
    protected Supplier $supplierA;

    protected function setUp(): void
    {
        parent::setUp();

        $this->adminUser = User::factory()->create();

        $this->companyA = Company::create([
            'name'   => 'Bihar Retailers Pvt Ltd',
            'code'   => 'BIH-01',
            'email'  => 'bihar@example.com',
            'active' => true,
        ]);

        $this->companyB = Company::create([
            'name'   => 'Bengal Wholesale Ltd',
            'code'   => 'BEN-01',
            'email'  => 'bengal@example.com',
            'active' => true,
        ]);

        $this->productA = Product::create([
            'company_id'     => $this->companyA->id,
            'name'           => 'Mustard Oil 1L Pouch',
            'sku'            => 'OIL-MUST-1L',
            'barcode'        => '8901234567890',
            'brand'          => 'Kisan Gold',
            'unit'           => 'LTR',
            'purchase_price' => 120.00,
            'sale_price'     => 150.00,
            'stock_quantity' => 20.00,
            'reorder_level'  => 30.00,
            'active'         => true,
        ]);

        $this->customerA = Customer::create([
            'company_id'    => $this->companyA->id,
            'name'          => 'Patna Kirana Store',
            'email'         => 'patna.kirana@example.com',
            'phone'         => '9876543210',
            'billing_city'  => 'Patna',
            'billing_state' => 'Bihar',
            'status'        => 'active',
        ]);

        $this->supplierA = Supplier::create([
            'company_id' => $this->companyA->id,
            'name'       => 'Bihar Agro Refinery',
            'email'      => 'refinery@example.com',
            'phone'      => '9123456780',
            'is_active'  => true,
        ]);
    }

    public function test_demand_overview_endpoint_returns_kpis(): void
    {
        $response = $this->actingAsWithPermissions($this->adminUser, ['demand_intelligence.view', 'dashboard.view'])
            ->getJson('/api/demand-intelligence/overview');

        $response->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonStructure([
                'success',
                'data' => [
                    'kpis' => [
                        'active_products_count',
                        'forecasted_products',
                        'critical_stockout_count',
                        'reorder_needed_count',
                        'reorder_soon_count',
                        'overstock_count',
                        'reorder_window_clients',
                        'at_risk_clients',
                        'active_festivals_count',
                        'dead_capital_locked',
                        'total_capital_in_stock',
                    ],
                    'upcoming_festivals',
                    'top_reorders',
                ],
            ]);
    }

    public function test_statistical_product_demand_forecast_calculation(): void
    {
        // Record 10 invoices over past 30 days for productA
        for ($i = 25; $i >= 5; $i -= 2) {
            $inv = Invoice::create([
                'company_id'   => $this->companyA->id,
                'customer_id'  => $this->customerA->id,
                'invoice_no'   => "INV-TEST-{$i}",
                'invoice_date' => Carbon::today()->subDays($i)->toDateString(),
                'total_amount' => 750.00,
                'status'       => 'paid',
            ]);

            InvoiceItem::create([
                'invoice_id' => $inv->id,
                'product_id' => $this->productA->id,
                'quantity'   => 5.0,
                'unit_price' => 150.00,
                'subtotal'   => 750.00,
                'total'      => 750.00,
            ]);
        }

        $service = app(DemandForecastService::class);
        $forecasts = $service->generateForecasts([
            'company_id' => $this->companyA->id,
            'product_id' => $this->productA->id,
            'horizon'    => '30d',
        ]);

        $this->assertNotEmpty($forecasts);
        $record = $forecasts->first();
        $this->assertEquals($this->productA->id, $record->product_id);
        $this->assertGreaterThan(0, (float) $record->forecast_quantity);
        $this->assertEquals('sufficient', $record->data_quality_status);
        $this->assertNotNull($record->confidence_score);
    }

    public function test_customer_purchase_prediction_and_reorder_window(): void
    {
        // 3 consecutive orders 10 days apart
        for ($i = 20; $i >= 0; $i -= 10) {
            $inv = Invoice::create([
                'company_id'   => $this->companyA->id,
                'customer_id'  => $this->customerA->id,
                'invoice_no'   => "INV-CUST-{$i}",
                'invoice_date' => Carbon::today()->subDays($i)->toDateString(),
                'total_amount' => 1500.00,
                'status'       => 'paid',
            ]);

            InvoiceItem::create([
                'invoice_id' => $inv->id,
                'product_id' => $this->productA->id,
                'quantity'   => 10.0,
                'unit_price' => 150.00,
                'subtotal'   => 1500.00,
                'total'      => 1500.00,
            ]);
        }

        $response = $this->actingAsWithPermissions($this->adminUser, ['demand_intelligence.customer.view'])
            ->getJson('/api/demand-intelligence/customer-predictions');

        $response->assertOk()
            ->assertJsonPath('success', true);

        $data = $response->json('data.data');
        $this->assertNotEmpty($data);
        $custPred = collect($data)->firstWhere('customer_id', $this->customerA->id);
        $this->assertNotNull($custPred);
        $this->assertEquals(3, $custPred['total_orders_count']);
        $this->assertGreaterThan(50, (float) $custPred['repeat_probability']);
        $this->assertNotEmpty($custPred['likely_products']);
    }

    public function test_reorder_recommendation_and_draft_po_conversion(): void
    {
        // Product has stock = 20, ROP = 30 -> needs reorder
        $reorderService = app(InventoryReorderService::class);
        $reorders = $reorderService->generateRecommendations([
            'company_id' => $this->companyA->id,
            'product_id' => $this->productA->id,
        ]);

        $this->assertNotEmpty($reorders);
        $rec = $reorders->first();
        $this->assertTrue(in_array($rec->urgency_status, ['critical_stockout', 'reorder_now', 'reorder_soon']));

        // Test API conversion into Draft Purchase Invoice
        $response = $this->actingAsWithPermissions($this->adminUser, ['demand_intelligence.reorder.manage'])
            ->postJson("/api/demand-intelligence/reorder-recommendations/{$rec->id}/create-po");

        $response->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.status', 'draft');

        $poId = $response->json('data.purchase_invoice_id');
        $this->assertNotNull($poId);

        $po = PurchaseInvoice::find($poId);
        $this->assertNotNull($po);
        $this->assertEquals('draft', $po->status);
        $this->assertEquals($this->companyA->id, $po->company_id);

        // Verify recommendation status updated
        $rec->refresh();
        $this->assertEquals('converted_to_po', $rec->approval_status);
        $this->assertEquals($poId, $rec->purchase_invoice_id);
    }

    public function test_seasonal_festival_intelligence(): void
    {
        FestivalSeasonalEvent::create([
            'name'         => 'Chhath Puja Mahaparv',
            'season_type'  => 'festival',
            'start_date'   => Carbon::today()->addDays(5)->toDateString(),
            'end_date'     => Carbon::today()->addDays(10)->toDateString(),
            'lead_up_days' => 14,
            'description'  => 'Festive demand surge in Bihar',
            'is_active'    => true,
        ]);

        $response = $this->actingAsWithPermissions($this->adminUser, ['demand_intelligence.forecast.view'])
            ->getJson('/api/demand-intelligence/seasonal-forecasts');

        $response->assertOk()
            ->assertJsonPath('success', true);

        $calendar = $response->json('data.calendar_events');
        $this->assertNotEmpty($calendar);
        $event = collect($calendar)->firstWhere('name', 'Chhath Puja Mahaparv');
        $this->assertNotNull($event);
        $this->assertTrue($event['is_active_now']);
    }

    public function test_slow_moving_and_dead_stock_detection(): void
    {
        // Create an inactive product with zero sales and positive stock
        $deadProduct = Product::create([
            'company_id'     => $this->companyA->id,
            'name'           => 'Outdated Wall Clock',
            'sku'            => 'CLK-OLD-01',
            'purchase_price' => 500.00,
            'sale_price'     => 800.00,
            'stock_quantity' => 15.00,
            'active'         => true,
        ]);

        $response = $this->actingAsWithPermissions($this->adminUser, ['demand_intelligence.inventory.view'])
            ->getJson('/api/demand-intelligence/slow-moving');

        $response->assertOk()
            ->assertJsonPath('success', true);

        $deadStock = $response->json('data.dead_stock');
        $found = collect($deadStock)->firstWhere('product_id', $deadProduct->id);
        $this->assertNotNull($found);
        $this->assertEquals('dead_stock', $found['severity']);
        $this->assertEquals(7500.00, (float) $found['capital_locked']);
    }

    public function test_tenant_isolation_prevents_cross_company_leakage(): void
    {
        // Product in Company B
        $productB = Product::create([
            'company_id'     => $this->companyB->id,
            'name'           => 'Bengal Jute Bag',
            'sku'            => 'JUTE-BAG-01',
            'stock_quantity' => 10.00,
            'active'         => true,
        ]);

        // Request with company_id = companyA
        $response = $this->actingAsWithPermissions($this->adminUser, ['demand_intelligence.forecast.view'])
            ->getJson("/api/demand-intelligence/forecasts?company_id={$this->companyA->id}");

        $response->assertOk();
        $items = $response->json('data.data') ?: [];
        $hasProductB = collect($items)->contains('product_id', $productB->id);
        $this->assertFalse($hasProductB, 'Company A scope must never leak Company B products');
    }

    public function test_ai_explanation_fallback_works_when_ai_offline(): void
    {
        $response = $this->actingAsWithPermissions($this->adminUser, ['demand_intelligence.view'])
            ->getJson("/api/demand-intelligence/explain/{$this->productA->id}");

        $response->assertOk()
            ->assertJsonPath('success', true);

        $this->assertNotEmpty($response->json('data.explanation'));
        $this->assertNotEmpty($response->json('data.source'));
    }
}
