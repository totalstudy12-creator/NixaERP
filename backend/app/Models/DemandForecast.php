<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DemandForecast extends Model
{
    use HasFactory;

    protected $fillable = [
        'company_id',
        'branch_id',
        'warehouse_id',
        'product_id',
        'forecast_period',
        'forecast_quantity',
        'daily_avg_demand',
        'demand_trend',
        'confidence_score',
        'confidence_lower',
        'confidence_upper',
        'forecast_method',
        'historical_sales_qty',
        'historical_days_evaluated',
        'stockout_days_count',
        'data_quality_status',
        'forecast_date',
        'generated_at',
    ];

    protected $casts = [
        'forecast_quantity'         => 'decimal:3',
        'daily_avg_demand'          => 'decimal:3',
        'confidence_score'          => 'decimal:2',
        'confidence_lower'          => 'decimal:3',
        'confidence_upper'          => 'decimal:3',
        'historical_sales_qty'      => 'decimal:3',
        'historical_days_evaluated' => 'integer',
        'stockout_days_count'       => 'integer',
        'forecast_date'             => 'date',
        'generated_at'              => 'datetime',
    ];

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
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
}
