<?php

namespace Tests\Unit;

use App\Domain\Inventory\Actions\GenerateSkuAction;
use App\Domain\Sales\Actions\CalculateInvoiceTotalsAction;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DomainActionsTest extends TestCase
{
    use RefreshDatabase;
    public function test_calculate_invoice_totals_action(): void
    {
        $action = new CalculateInvoiceTotalsAction();

        $items = [
            [
                'product_id' => 1,
                'quantity' => 2,
                'unit_price' => 500,
                'discount_type' => 'percent',
                'discount_percent' => 10,
                'gst_slab' => 18,
                'is_inter_state' => false,
            ],
            [
                'product_id' => 2,
                'quantity' => 1,
                'unit_price' => 1000,
                'discount_type' => 'amount',
                'discount_amount' => 100,
                'gst_slab' => 12,
                'is_inter_state' => true,
            ],
        ];

        $totals = $action->execute($items, 1.0, 50.0, 100.0, 50.0);

        $this->assertEquals(2000.0, $totals['subtotal']);
        $this->assertGreaterThan(0, $totals['tax_amount']);
        $this->assertGreaterThan(0, $totals['cgst_amount']);
        $this->assertGreaterThan(0, $totals['sgst_amount']);
        $this->assertGreaterThan(0, $totals['igst_amount']);
        $this->assertGreaterThan(0, $totals['total_amount']);
    }

    public function test_generate_sku_action_format(): void
    {
        $action = new GenerateSkuAction();
        $sku = $action->execute('Industrial Widget', 5);

        $this->assertMatchesRegularExpression('/^IND-05-\d{4}$/', $sku);
    }
}
