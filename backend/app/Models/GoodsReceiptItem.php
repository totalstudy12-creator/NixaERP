<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class GoodsReceiptItem extends Model
{
    use HasFactory;

    protected $fillable = [
        'goods_receipt_id',
        'purchase_invoice_item_id',
        'product_id',
        'ordered_quantity',
        'received_quantity',
        'unit_price',
        'remarks',
    ];

    protected $casts = [
        'goods_receipt_id'         => 'integer',
        'purchase_invoice_item_id' => 'integer',
        'product_id'               => 'integer',
        'ordered_quantity'         => 'decimal:3',
        'received_quantity'        => 'decimal:3',
        'unit_price'               => 'decimal:2',
    ];

    public function goodsReceipt(): BelongsTo
    {
        return $this->belongsTo(GoodsReceipt::class, 'goods_receipt_id');
    }

    public function purchaseInvoiceItem(): BelongsTo
    {
        return $this->belongsTo(PurchaseInvoiceItem::class, 'purchase_invoice_item_id');
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class, 'product_id');
    }
}
