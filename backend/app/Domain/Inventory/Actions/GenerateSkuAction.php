<?php

namespace App\Domain\Inventory\Actions;

use App\Models\Product;
use Illuminate\Support\Str;

class GenerateSkuAction
{
    /**
     * Generate a unique SKU for a product.
     *
     * @param string $productName Product name to base prefix on
     * @param int|null $categoryId Category ID if present
     * @param int|null $companyId Company ID if multi-tenant scoped
     * @return string Unique uppercase SKU
     */
    public function execute(string $productName, ?int $categoryId = null, ?int $companyId = null): string
    {
        $prefix = strtoupper(substr(preg_replace('/[^A-Za-z0-9]/', '', $productName), 0, 3));
        if (strlen($prefix) < 3) {
            $prefix = str_pad($prefix, 3, 'X');
        }

        $categoryPrefix = $categoryId ? str_pad((string) $categoryId, 2, '0', STR_PAD_LEFT) : '00';

        do {
            $randomDigits = mt_rand(1000, 9999);
            $sku = sprintf('%s-%s-%d', $prefix, $categoryPrefix, $randomDigits);

            $query = Product::where('sku', $sku);
            if ($companyId) {
                $query->where('company_id', $companyId);
            }
            $exists = $query->exists();
        } while ($exists);

        return $sku;
    }
}
