<?php

namespace App\Services\DemandIntelligence;

use App\Models\Customer;
use App\Models\CustomerPurchasePrediction;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Services\TenantContext;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class CustomerPurchasePredictionService
{
    /**
     * Compute and store predictions for all or selected customers within authorized tenant scope.
     *
     * @param array $filters ['company_id', 'branch_id', 'customer_id']
     * @return Collection
     */
    public function generatePredictions(array $filters = []): Collection
    {
        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            isset($filters['company_id']) ? (int) $filters['company_id'] : null,
            isset($filters['branch_id']) ? (int) $filters['branch_id'] : null
        );

        $customerQuery = Customer::query()->where('status', 'active');
        if ($scopedCompanyId) {
            $customerQuery->where('company_id', $scopedCompanyId);
        }
        if ($scopedBranchId) {
            $customerQuery->where('branch_id', $scopedBranchId);
        }
        if (!empty($filters['customer_id'])) {
            $customerQuery->where('id', (int) $filters['customer_id']);
        }

        $customers = $customerQuery->get();
        $results = collect();
        $today = Carbon::today();

        foreach ($customers as $customer) {
            // Fetch chronological valid invoices for this customer
            $invoices = Invoice::query()
                ->where('customer_id', $customer->id)
                ->whereNull('deleted_at')
                ->whereNotIn('status', ['draft', 'cancelled', 'void'])
                ->whereNotNull('invoice_date')
                ->orderBy('invoice_date', 'asc')
                ->select('id', 'invoice_date', 'total_amount')
                ->get();

            $prediction = $this->analyzeCustomerPurchases($customer, $invoices, $today);

            $record = CustomerPurchasePrediction::updateOrCreate(
                [
                    'company_id'  => $customer->company_id,
                    'branch_id'   => $customer->branch_id,
                    'customer_id' => $customer->id,
                ],
                [
                    'last_purchase_date'           => $prediction['last_purchase_date'],
                    'days_since_last_purchase'     => $prediction['days_since_last_purchase'],
                    'avg_purchase_interval_days'   => $prediction['avg_purchase_interval_days'],
                    'predicted_next_purchase_date' => $prediction['predicted_next_purchase_date'],
                    'repeat_probability'           => $prediction['repeat_probability'],
                    'predicted_order_value'        => $prediction['predicted_order_value'],
                    'avg_order_value'              => $prediction['avg_order_value'],
                    'total_orders_count'           => $prediction['total_orders_count'],
                    'engagement_trend'             => $prediction['engagement_trend'],
                    'likely_products'              => $prediction['likely_products'],
                    'recommended_action'           => $prediction['recommended_action'],
                    'data_quality_status'          => $prediction['data_quality_status'],
                    'calculated_at'                => Carbon::now(),
                ]
            );

            $record->setRelation('customer', $customer);
            $results->push($record);
        }

        return $results;
    }

    /**
     * Analyze actual purchasing sequence and compute metrics.
     */
    public function analyzeCustomerPurchases(Customer $customer, Collection $invoices, Carbon $today): array
    {
        $orderCount = $invoices->count();

        // If no purchase history
        if ($orderCount === 0) {
            return [
                'last_purchase_date'           => null,
                'days_since_last_purchase'     => 0,
                'avg_purchase_interval_days'   => 0.0,
                'predicted_next_purchase_date' => null,
                'repeat_probability'           => 0.0,
                'predicted_order_value'        => 0.0,
                'avg_order_value'              => 0.0,
                'total_orders_count'           => 0,
                'engagement_trend'             => 'new_customer',
                'likely_products'              => [],
                'recommended_action'           => 'New client with no invoice history. Introduce catalog or introductory offer.',
                'data_quality_status'          => 'insufficient_data',
            ];
        }

        $lastInvoice = $invoices->last();
        $lastDate = Carbon::parse($lastInvoice->invoice_date);
        $daysSinceLast = (int) $lastDate->diffInDays($today);

        $totalSpent = (float) $invoices->sum('total_amount');
        $avgOrderValue = round($totalSpent / max(1, $orderCount), 2);

        // Calculate intervals between consecutive orders
        $intervals = [];
        for ($i = 1; $i < $orderCount; $i++) {
            $prevDate = Carbon::parse($invoices[$i - 1]->invoice_date);
            $currDate = Carbon::parse($invoices[$i]->invoice_date);
            $diff = $prevDate->diffInDays($currDate);
            if ($diff > 0) {
                $intervals[] = $diff;
            }
        }

        $avgInterval = !empty($intervals) ? (array_sum($intervals) / count($intervals)) : 30.0;
        $avgInterval = max(1.0, round($avgInterval, 1));

        // Predicted next purchase date = last purchase date + average interval
        $predictedNextDate = $lastDate->copy()->addDays((int) round($avgInterval))->toDateString();

        // Repeat purchase probability decay formula: P = max(5, min(95, 100 * exp(-0.6 * (days_since / avg_interval))))
        $ratio = $daysSinceLast / $avgInterval;
        $repeatProbability = $orderCount === 1
            ? round(max(10.0, min(60.0, 50.0 * exp(-0.4 * min(3.0, $ratio)))), 1)
            : round(max(5.0, min(98.0, 100.0 * exp(-0.5 * min(4.0, $ratio)))), 1);

        // Engagement trend categorization
        if ($orderCount === 1) {
            $engagementTrend = ($daysSinceLast <= 45) ? 'new_customer' : 'churned';
            $recommendedAction = ($daysSinceLast <= 45)
                ? 'Follow up on first purchase satisfaction and share complementary items.'
                : 'First-time buyer has stalled (>45d). Re-engagement reach-out suggested.';
        } elseif ($daysSinceLast <= ($avgInterval * 0.8)) {
            $engagementTrend = 'active_repeat';
            $recommendedAction = 'Customer actively repurchasing on regular cadence. Standard relationship maintenance.';
        } elseif ($daysSinceLast <= ($avgInterval * 1.25)) {
            $engagementTrend = 'reorder_window_open';
            $recommendedAction = 'Predicted reorder window open. Optimal timing for sales contact or quotation.';
        } elseif ($daysSinceLast <= ($avgInterval * 2.0)) {
            $engagementTrend = 'declining_frequency';
            $recommendedAction = 'Order cadence slowing (approaching 2x typical cycle). Check in on stock levels.';
        } elseif ($daysSinceLast <= ($avgInterval * 3.0)) {
            $engagementTrend = 'at_risk_churn';
            $recommendedAction = 'High churn risk: overdue past typical cadence. Sales representative follow-up recommended.';
        } else {
            $engagementTrend = 'churned';
            $recommendedAction = 'Inactive account (>3x typical interval). Account review or win-back campaign needed.';
        }

        // Identify likely products based on past line-item purchases
        $likelyProducts = $this->extractLikelyProducts($invoices->pluck('id')->all());

        return [
            'last_purchase_date'           => $lastDate->toDateString(),
            'days_since_last_purchase'     => $daysSinceLast,
            'avg_purchase_interval_days'   => $avgInterval,
            'predicted_next_purchase_date' => $predictedNextDate,
            'repeat_probability'           => $repeatProbability,
            'predicted_order_value'        => $avgOrderValue,
            'avg_order_value'              => $avgOrderValue,
            'total_orders_count'           => $orderCount,
            'engagement_trend'             => $engagementTrend,
            'likely_products'              => $likelyProducts,
            'recommended_action'           => $recommendedAction,
            'data_quality_status'          => $orderCount >= 3 ? 'sufficient' : 'moderate',
        ];
    }

    /**
     * Determine top products purchased by the customer with quantities and frequencies.
     */
    protected function extractLikelyProducts(array $invoiceIds): array
    {
        if (empty($invoiceIds)) {
            return [];
        }

        $items = InvoiceItem::query()
            ->join('products', 'invoice_items.product_id', '=', 'products.id')
            ->whereIn('invoice_items.invoice_id', $invoiceIds)
            ->whereNull('products.deleted_at')
            ->select(
                'products.id as product_id',
                'products.name as product_name',
                'products.sku',
                'products.sale_price',
                DB::raw('COUNT(invoice_items.id) as times_bought'),
                DB::raw('SUM(invoice_items.quantity) as total_qty'),
                DB::raw('AVG(invoice_items.quantity) as avg_qty'),
                DB::raw('AVG(invoice_items.unit_price) as avg_unit_price')
            )
            ->groupBy('products.id', 'products.name', 'products.sku', 'products.sale_price')
            ->orderByDesc('times_bought')
            ->orderByDesc('total_qty')
            ->limit(5)
            ->get();

        return $items->map(fn ($item) => [
            'product_id'     => (int) $item->product_id,
            'name'           => $item->product_name,
            'sku'            => $item->sku,
            'times_bought'   => (int) $item->times_bought,
            'total_qty'      => round((float) $item->total_qty, 2),
            'avg_qty'        => round((float) $item->avg_qty, 2),
            'avg_unit_price' => round((float) ($item->avg_unit_price ?: $item->sale_price), 2),
        ])->all();
    }
}
