<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ForecastAccuracySnapshot extends Model
{
    use HasFactory;

    protected $fillable = [
        'company_id',
        'branch_id',
        'product_id',
        'forecast_period',
        'forecast_method',
        'evaluation_date',
        'predicted_quantity',
        'actual_quantity',
        'absolute_error',
        'percentage_error',
        'bias',
    ];

    protected $casts = [
        'evaluation_date'    => 'date',
        'predicted_quantity' => 'decimal:3',
        'actual_quantity'    => 'decimal:3',
        'absolute_error'     => 'decimal:3',
        'percentage_error'   => 'decimal:2',
        'bias'               => 'decimal:3',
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
}
