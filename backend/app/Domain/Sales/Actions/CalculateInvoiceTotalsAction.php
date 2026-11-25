<?php

namespace App\Domain\Sales\Actions;

class CalculateInvoiceTotalsAction
{
    /**
     * Calculate line item totals, discounts, taxes, TCS, and round-off for an invoice.
     *
     * @param array $items Array of line items
     * @param float $tcsPercent Optional TCS percentage
     * @param float $generalDiscount Optional header-level discount
     * @param float $shippingCharges Optional shipping charges
     * @param float $packingCharges Optional packing charges
     * @return array Calculated totals payload
     */
    public function execute(
        array $items,
        float $tcsPercent = 0.0,
        float $generalDiscount = 0.0,
        float $shippingCharges = 0.0,
        float $packingCharges = 0.0
    ): array {
        $subtotal = 0.0;
        $totalDiscount = 0.0;
        $totalTax = 0.0;
        $totalCgst = 0.0;
        $totalSgst = 0.0;
        $totalIgst = 0.0;
        $calculatedItems = [];

        foreach ($items as $item) {
            $qty = (float) ($item['quantity'] ?? 0);
            $price = (float) ($item['unit_price'] ?? 0);
            $itemSubtotal = $qty * $price;

            $discountType = $item['discount_type'] ?? 'percent';
            $discountAmount = $discountType === 'amount'
                ? (float) ($item['discount_amount'] ?? 0)
                : $itemSubtotal * ((float) ($item['discount_percent'] ?? 0) / 100);

            $discountAmount = min(max($discountAmount, 0), $itemSubtotal);
            $taxableValue = max(0, $itemSubtotal - $discountAmount);

            $gstSlab = (float) ($item['gst_slab'] ?? 0);
            $isInterState = (bool) ($item['is_inter_state'] ?? false);

            if ($isInterState) {
                $igstPercent = (float) ($item['igst_percent'] ?? $gstSlab);
                $cgstPercent = 0.0;
                $sgstPercent = 0.0;
            } else {
                $igstPercent = 0.0;
                $cgstPercent = (float) ($item['cgst_percent'] ?? ($gstSlab / 2));
                $sgstPercent = (float) ($item['sgst_percent'] ?? ($gstSlab / 2));
            }

            $cgstAmount = round($taxableValue * ($cgstPercent / 100), 2);
            $sgstAmount = round($taxableValue * ($sgstPercent / 100), 2);
            $igstAmount = round($taxableValue * ($igstPercent / 100), 2);
            $itemTax = $cgstAmount + $sgstAmount + $igstAmount;
            $itemTotal = round($taxableValue + $itemTax, 2);

            $subtotal += $itemSubtotal;
            $totalDiscount += $discountAmount;
            $totalTax += $itemTax;
            $totalCgst += $cgstAmount;
            $totalSgst += $sgstAmount;
            $totalIgst += $igstAmount;

            $calculatedItems[] = array_merge($item, [
                'subtotal'        => round($itemSubtotal, 2),
                'discount_amount' => round($discountAmount, 2),
                'taxable_amount'  => round($taxableValue, 2),
                'cgst_amount'     => $cgstAmount,
                'sgst_amount'     => $sgstAmount,
                'igst_amount'     => $igstAmount,
                'tax_amount'      => round($itemTax, 2),
                'total'           => $itemTotal,
            ]);
        }

        $netBeforeTaxDiscount = max(0, $subtotal - ($totalDiscount + $generalDiscount));
        $totalBeforeTcs = $netBeforeTaxDiscount + $totalTax + $packingCharges + $shippingCharges;
        $tcsAmount = round($totalBeforeTcs * ($tcsPercent / 100), 2);

        $rawGrandTotal = $totalBeforeTcs + $tcsAmount;
        $grandTotal = round($rawGrandTotal);
        $roundOff = round($grandTotal - $rawGrandTotal, 2);

        return [
            'items'            => $calculatedItems,
            'subtotal'         => round($subtotal, 2),
            'discount_amount'  => round($totalDiscount + $generalDiscount, 2),
            'tax_amount'       => round($totalTax, 2),
            'cgst_amount'      => round($totalCgst, 2),
            'sgst_amount'      => round($totalSgst, 2),
            'igst_amount'      => round($totalIgst, 2),
            'tcs_amount'       => $tcsAmount,
            'round_off'        => $roundOff,
            'total_amount'     => round($grandTotal, 2),
        ];
    }
}
