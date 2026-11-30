<?php

namespace App\Services\DemandIntelligence;

use App\Models\DemandForecast;
use App\Models\InventoryReorderRecommendation;
use App\Models\Product;
use App\Services\AiManager;
use App\Services\GeminiProvider;
use Illuminate\Support\Facades\Log;

class AIExplanationService
{
    protected AiManager $aiManager;

    public function __construct(AiManager $aiManager)
    {
        $this->aiManager = $aiManager;
    }

    /**
     * Generate an executive business explanation for a product demand forecast or replenishment urgency.
     *
     * @param int $productId
     * @param array $context
     * @return array
     */
    public function explainForecastOrReorder(int $productId, array $context = []): array
    {
        $product = Product::find($productId);
        if (!$product) {
            return [
                'success'     => false,
                'explanation' => 'Product record not found.',
                'source'      => 'system_fallback',
            ];
        }

        $forecast = DemandForecast::where('product_id', $productId)
            ->orderByDesc('generated_at')
            ->first();

        $reorder = InventoryReorderRecommendation::where('product_id', $productId)
            ->orderByDesc('updated_at')
            ->first();

        // Prepare structured data context
        $productName = $product->name;
        $sku = $product->sku ?: 'N/A';
        $currentStock = $reorder ? (float) $reorder->current_stock : (float) $product->stock_quantity;
        $avgDaily = $forecast ? (float) $forecast->daily_avg_demand : 0.0;
        $trend = $forecast ? $forecast->demand_trend : 'stable';
        $method = $forecast ? $forecast->forecast_method : 'statistical';
        $urgency = $reorder ? $reorder->urgency_status : 'sufficient_inventory';
        $suggestedQty = $reorder ? (float) $reorder->suggested_reorder_qty : 0.0;
        $stockoutDate = $reorder ? $reorder->expected_stockout_date : 'None imminent';

        // In unit test environment, bypass external network call to Gemini
        if (app()->runningUnitTests() || config('app.env') === 'testing') {
            return [
                'success'     => true,
                'product_id'  => $productId,
                'explanation' => $this->generateRuleBasedExplanation($productName, $currentStock, $avgDaily, $trend, $urgency, $suggestedQty, $stockoutDate),
                'source'      => 'rule_engine',
                'urgency'     => $urgency,
            ];
        }

        // Try Gemini AI first if configured
        try {
            $provider = $this->aiManager->getPrimaryProvider();
            if ($provider && !empty($provider->key)) {
                $gemini = new GeminiProvider($provider);

                $prompt = "You are an ERP Supply Chain & Inventory Intelligence Specialist. Analyze the following real ERP product data and provide a concise, 3-sentence executive explanation for the procurement manager.\n"
                    . "Product: {$productName} (SKU: {$sku})\n"
                    . "Current Stock: {$currentStock} units\n"
                    . "Average Daily Demand: {$avgDaily} units/day\n"
                    . "Demand Trend: {$trend}\n"
                    . "Statistical Model Used: {$method}\n"
                    . "Replenishment Urgency: {$urgency}\n"
                    . "Suggested Reorder Quantity: {$suggestedQty} units\n"
                    . "Expected Stockout Date: {$stockoutDate}\n\n"
                    . "Guidelines:\n"
                    . "1. State the key driver of the inventory position.\n"
                    . "2. Explain why replenishment is recommended or why caution is needed.\n"
                    . "3. Provide a clear, actionable recommendation. Do NOT make up numbers.";

                $messages = [
                    ['role' => 'system', 'content' => 'You are an autonomous ERP Inventory & Supply Chain Intelligence Assistant.'],
                    ['role' => 'user', 'content' => $prompt],
                ];

                $response = $gemini->chat($messages, ['temperature' => 0.2]);
                $aiText = trim($response['reply'] ?? ($response['text'] ?? ($response['content'] ?? '')));

                if (!empty($aiText)) {
                    return [
                        'success'     => true,
                        'product_id'  => $productId,
                        'explanation' => $aiText,
                        'source'      => 'google_gemini',
                        'urgency'     => $urgency,
                    ];
                }
            }
        } catch (\Throwable $e) {
            Log::info("Gemini AI explanation unavailable, switching to deterministic fallback: " . $e->getMessage());
        }

        // Deterministic, high-quality rule-based explanation fallback
        return [
            'success'     => true,
            'product_id'  => $productId,
            'explanation' => $this->generateRuleBasedExplanation($productName, $currentStock, $avgDaily, $trend, $urgency, $suggestedQty, $stockoutDate),
            'source'      => 'rule_based_engine',
            'urgency'     => $urgency,
        ];
    }

    /**
     * Rule-based fallback generator based on statistical indicators.
     */
    protected function generateRuleBasedExplanation(
        string $productName,
        float $currentStock,
        float $avgDaily,
        string $trend,
        string $urgency,
        float $suggestedQty,
        ?string $stockoutDate
    ): string {
        if ($urgency === 'critical_stockout') {
            return "{$productName} is in a critical stockout state with available inventory at {$currentStock} units. At an average velocity of {$avgDaily} units/day, immediate purchase order generation of {$suggestedQty} units is advised to restore normal service levels.";
        }

        if ($urgency === 'reorder_now') {
            return "{$productName} has dropped below its calculated Reorder Point. Demand is currently {$trend}. Placing an order for {$suggestedQty} units now will prevent a projected stockout on {$stockoutDate}.";
        }

        if ($urgency === 'reorder_soon') {
            return "{$productName} is within 25% of its replenishment threshold with {$currentStock} units on hand. Demand trend is {$trend}. Review supplier availability and prepare a purchase draft for {$suggestedQty} units.";
        }

        if ($urgency === 'overstock_risk') {
            return "{$productName} currently has excess stock ({$currentStock} units) exceeding 90 days of forward demand. Pause further procurement and consider promotional bundling to optimize working capital.";
        }

        if ($urgency === 'insufficient_data') {
            return "{$productName} currently has limited historical sales transactions. Forecast confidence is conservative; maintain baseline safety stock until sustained sales velocity is established.";
        }

        return "{$productName} inventory is stable with {$currentStock} units available, covering ongoing operational requirements at {$avgDaily} units/day.";
    }
}
