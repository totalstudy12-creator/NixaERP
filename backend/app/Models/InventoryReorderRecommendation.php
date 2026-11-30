<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InventoryReorderRecommendation extends Model
{
    use HasFactory;

    protected $fillable = [
        'company_id',
        'branch_id',
        'warehouse_id',
        'product_id',
        'supplier_id',
        'current_stock',
        'reserved_stock',
        'available_stock',
        'pending_po_qty',
        'avg_daily_demand',
        'lead_time_days',
        'safety_stock',
        'reorder_point',
        'suggested_reorder_qty',
        'estimated_cost',
        'expected_stockout_date',
        'suggested_reorder_date',
        'urgency_status',
        'approval_status',
        'approved_by',
        'approved_at',
        'purchase_invoice_id',
        'admin_notes',
    ];

    protected $casts = [
        'current_stock'          => 'decimal:3',
        'reserved_stock'         => 'decimal:3',
        'available_stock'        => 'decimal:3',
        'pending_po_qty'         => 'decimal:3',
        'avg_daily_demand'       => 'decimal:3',
        'lead_time_days'         => 'integer',
        'safety_stock'           => 'decimal:3',
        'reorder_point'          => 'decimal:3',
        'suggested_reorder_qty'  => 'decimal:3',
        'estimated_cost'         => 'decimal:2',
        'expected_stockout_date' => 'date',
        'suggested_reorder_date' => 'date',
        'approved_at'            => 'datetime',
    ];

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function warehouse(): BelongsTo
    {
        return $this->belongsTo(Warehouse::class);
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    public function purchaseInvoice(): BelongsTo
    {
        return $this->belongsTo(PurchaseInvoice::class);
    }
}
