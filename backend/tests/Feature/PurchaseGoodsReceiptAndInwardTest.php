<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Company;
use App\Models\Product;
use App\Models\ProductWarehouseStock;
use App\Models\PurchaseInvoice;
use App\Models\PurchaseInvoiceItem;
use App\Models\StockMovement;
use App\Models\Supplier;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PurchaseGoodsReceiptAndInwardTest extends TestCase
{
    use RefreshDatabase;
    use InteractsWithPermissions;

    protected function setupPurchaseScenario(): array
    {
        $company = Company::create([
            'name' => 'Nixa ERP Test Corp',
            'code' => 'NIXATEST',
            'email' => 'test@nixaerp.com',
            'phone' => '9999999999',
            'active' => true,
        ]);

        $branch = Branch::create([
            'company_id' => $company->id,
            'name' => 'Central Hub',
            'code' => 'CHUB',
            'active' => true,
        ]);

        $warehouse = Warehouse::create([
            'company_id' => $company->id,
            'branch_id' => $branch->id,
            'name' => 'Main Receiving Depot',
            'code' => 'MRD01',
            'is_active' => true,
        ]);

        $supplier = Supplier::create([
            'company_id' => $company->id,
            'name' => 'Acme Industrial Supplies',
            'email' => 'acme@example.com',
            'phone' => '9888888888',
        ]);

        $product1 = Product::create([
            'company_id' => $company->id,
            'name' => 'Steel Widget A',
            'sku' => 'WIDGET-A',
            'purchase_price' => 80.00,
            'sale_price' => 100.00,
            'stock_quantity' => 10,
            'active' => true,
        ]);

        $product2 = Product::create([
            'company_id' => $company->id,
            'name' => 'Brass Widget B',
            'sku' => 'WIDGET-B',
            'purchase_price' => 150.00,
            'sale_price' => 200.00,
            'stock_quantity' => 5,
            'active' => true,
        ]);

        // Initial warehouse stock
        ProductWarehouseStock::create([
            'product_id' => $product1->id,
            'warehouse_id' => $warehouse->id,
            'quantity' => 10,
        ]);

        ProductWarehouseStock::create([
            'product_id' => $product2->id,
            'warehouse_id' => $warehouse->id,
            'quantity' => 5,
        ]);

        $purchase = PurchaseInvoice::create([
            'company_id' => $company->id,
            'branch_id' => $branch->id,
            'warehouse_id' => $warehouse->id,
            'supplier_id' => $supplier->id,
            'purchase_number' => 'PUR-2026-TEST-GRN',
            'purchase_date' => '2026-11-24',
            'status' => 'ordered',
            'payment_status' => 'unpaid',
            'subtotal' => 2300.00,
            'grand_total' => 2300.00,
            'paid_amount' => 0.00,
        ]);

        $item1 = PurchaseInvoiceItem::create([
            'purchase_invoice_id' => $purchase->id,
            'product_id' => $product1->id,
            'quantity' => 10,
            'received_quantity' => 0,
            'unit_price' => 80.00,
            'total' => 800.00,
        ]);

        $item2 = PurchaseInvoiceItem::create([
            'purchase_invoice_id' => $purchase->id,
            'product_id' => $product2->id,
            'quantity' => 10,
            'received_quantity' => 0,
            'unit_price' => 150.00,
            'total' => 1500.00,
        ]);

        $user = User::factory()->create([
            'company_id' => $company->id,
            'email' => 'warehouse_mgr@nixaerp.com',
        ]);

        return compact('company', 'branch', 'warehouse', 'supplier', 'product1', 'product2', 'purchase', 'item1', 'item2', 'user');
    }

    public function test_can_fetch_goods_receipts_for_purchase(): void
    {
        $data = $this->setupPurchaseScenario();

        $res = $this->actingAsWithPermissions($data['user'], ['view purchase invoices'])
            ->getJson("/api/purchase-invoices/{$data['purchase']->id}/goods-receipts");

        $res->assertStatus(200)
            ->assertJsonPath('success', true)
            ->assertJsonPath('data', []);
    }

    public function test_can_create_partial_and_full_goods_receipt_with_stock_inward(): void
    {
        $data = $this->setupPurchaseScenario();

        // 1. First partial receipt: Receive 6 of Product 1 and 4 of Product 2
        $payload1 = [
            'warehouse_id' => $data['warehouse']->id,
            'receipt_date' => '2026-11-24',
            'notes' => 'First partial delivery from Acme',
            'items' => [
                [
                    'purchase_invoice_item_id' => $data['item1']->id,
                    'received_quantity' => 6,
                ],
                [
                    'purchase_invoice_item_id' => $data['item2']->id,
                    'received_quantity' => 4,
                ],
            ],
        ];

        $res1 = $this->actingAsWithPermissions($data['user'], ['edit purchase invoices'])
            ->postJson("/api/purchase-invoices/{$data['purchase']->id}/goods-receipts", $payload1);

        $res1->assertStatus(201)
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.purchase.status', 'partially_received');

        // Check DB stock increments
        $this->assertEquals(16, $data['product1']->fresh()->stock_quantity); // 10 + 6
        $this->assertEquals(9, $data['product2']->fresh()->stock_quantity);  // 5 + 4

        $pws1 = ProductWarehouseStock::where('product_id', $data['product1']->id)
            ->where('warehouse_id', $data['warehouse']->id)->first();
        $this->assertEquals(16, $pws1->quantity);

        // Check purchase status
        $this->assertEquals('partially_received', $data['purchase']->fresh()->status);
        $this->assertEquals('partially_received', $data['purchase']->fresh()->receipt_status);
        $this->assertEquals(6, $data['item1']->fresh()->received_quantity);
        $this->assertEquals(4, $data['item2']->fresh()->received_quantity);

        // Check StockMovement ledger
        $movements = StockMovement::where('reference_type', 'purchase')->get();
        $this->assertCount(2, $movements);
        $this->assertEquals('IN', $movements[0]->transaction_type);

        // 2. Second receipt to complete the order: Receive remaining 4 of Product 1 and 6 of Product 2
        $payload2 = [
            'warehouse_id' => $data['warehouse']->id,
            'receipt_date' => '2026-11-24',
            'notes' => 'Final delivery from Acme',
            'items' => [
                [
                    'purchase_invoice_item_id' => $data['item1']->id,
                    'received_quantity' => 4,
                ],
                [
                    'purchase_invoice_item_id' => $data['item2']->id,
                    'received_quantity' => 6,
                ],
            ],
        ];

        $res2 = $this->actingAsWithPermissions($data['user'], ['edit purchase invoices'])
            ->postJson("/api/purchase-invoices/{$data['purchase']->id}/goods-receipts", $payload2);

        $res2->assertStatus(201)
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.purchase.status', 'received');

        // Stock now 10 + 10 = 20 for product 1, 5 + 10 = 15 for product 2
        $this->assertEquals(20, $data['product1']->fresh()->stock_quantity);
        $this->assertEquals(15, $data['product2']->fresh()->stock_quantity);

        // Purchase is now fully received
        $this->assertEquals('received', $data['purchase']->fresh()->status);
        $this->assertEquals('received', $data['purchase']->fresh()->receipt_status);
        $this->assertEquals(10, $data['item1']->fresh()->received_quantity);
        $this->assertEquals(10, $data['item2']->fresh()->received_quantity);
    }

    public function test_cannot_receive_more_than_remaining_ordered_quantity(): void
    {
        $data = $this->setupPurchaseScenario();

        $payload = [
            'warehouse_id' => $data['warehouse']->id,
            'receipt_date' => '2026-11-24',
            'items' => [
                [
                    'purchase_invoice_item_id' => $data['item1']->id,
                    'received_quantity' => 15, // Ordered is 10
                ],
            ],
        ];

        $res = $this->actingAsWithPermissions($data['user'], ['edit purchase invoices'])
            ->postJson("/api/purchase-invoices/{$data['purchase']->id}/goods-receipts", $payload);

        $res->assertStatus(422)
            ->assertJsonValidationErrors('items');

        // Stock must remain unchanged
        $this->assertEquals(10, $data['product1']->fresh()->stock_quantity);
    }

    public function test_idempotency_prevents_duplicate_stock_increment(): void
    {
        $data = $this->setupPurchaseScenario();

        $payload = [
            'warehouse_id' => $data['warehouse']->id,
            'receipt_date' => '2026-11-24',
            'items' => [
                [
                    'purchase_invoice_item_id' => $data['item1']->id,
                    'received_quantity' => 5,
                ],
            ],
        ];

        $headers = [
            'X-Idempotency-Key' => 'idem-grn-test-key-123456',
        ];

        // First attempt
        $res1 = $this->actingAsWithPermissions($data['user'], ['edit purchase invoices'])
            ->withHeaders($headers)
            ->postJson("/api/purchase-invoices/{$data['purchase']->id}/goods-receipts", $payload);

        $res1->assertStatus(201);
        $this->assertEquals(15, $data['product1']->fresh()->stock_quantity);

        // Duplicate replay with identical key
        $res2 = $this->actingAsWithPermissions($data['user'], ['edit purchase invoices'])
            ->withHeaders($headers)
            ->postJson("/api/purchase-invoices/{$data['purchase']->id}/goods-receipts", $payload);

        // Must succeed with same status code and NOT increase stock a second time
        $this->assertEquals(201, $res2->status());
        $this->assertEquals(15, $data['product1']->fresh()->stock_quantity);
        $this->assertEquals(5, $data['item1']->fresh()->received_quantity);
    }

    public function test_can_duplicate_purchase_invoice(): void
    {
        $data = $this->setupPurchaseScenario();

        $res = $this->actingAsWithPermissions($data['user'], ['create purchase invoices'])
            ->postJson("/api/purchase-invoices/{$data['purchase']->id}/duplicate");

        $res->assertStatus(201)
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.payment_status', 'unpaid')
            ->assertJsonPath('data.paid_amount', '0.00');

        $newPurchaseId = $res->json('data.id');
        $this->assertNotEquals($data['purchase']->id, $newPurchaseId);

        // Check cloned items
        $this->assertDatabaseHas('purchase_invoice_items', [
            'purchase_invoice_id' => $newPurchaseId,
            'product_id' => $data['product1']->id,
            'quantity' => 10,
            'received_quantity' => 0,
        ]);
    }

    public function test_can_update_purchase_status(): void
    {
        $data = $this->setupPurchaseScenario();

        $res = $this->actingAsWithPermissions($data['user'], ['edit purchase invoices'])
            ->patchJson("/api/purchase-invoices/{$data['purchase']->id}/status", [
                'status' => 'cancelled',
            ]);

        $res->assertStatus(200)
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.status', 'cancelled');

        $this->assertEquals('cancelled', $data['purchase']->fresh()->status);
    }
}
