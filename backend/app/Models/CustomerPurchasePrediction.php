<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CustomerPurchasePrediction extends Model
{
    use HasFactory;

    protected $fillable = [
        'company_id',
        'branch_id',
        'customer_id',
        'last_purchase_date',
        'days_since_last_purchase',
        'avg_purchase_interval_days',
        'predicted_next_purchase_date',
        'repeat_probability',
        'predicted_order_value',
        'avg_order_value',
        'total_orders_count',
        'engagement_trend',
        'likely_products',
        'recommended_action',
        'data_quality_status',
        'calculated_at',
    ];

    protected $casts = [
        'last_purchase_date'           => 'date',
        'predicted_next_purchase_date' => 'date',
        'days_since_last_purchase'     => 'integer',
        'avg_purchase_interval_days'   => 'decimal:1',
        'repeat_probability'           => 'decimal:2',
        'predicted_order_value'        => 'decimal:2',
        'avg_order_value'              => 'decimal:2',
        'total_orders_count'           => 'integer',
        'likely_products'              => 'array',
        'calculated_at'                => 'datetime',
    ];

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
