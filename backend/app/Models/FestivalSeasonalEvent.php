<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class FestivalSeasonalEvent extends Model
{
    use HasFactory;

    protected $fillable = [
        'company_id',
        'name',
        'season_type',
        'start_date',
        'end_date',
        'lead_up_days',
        'description',
        'is_active',
    ];

    protected $casts = [
        'start_date'   => 'date',
        'end_date'     => 'date',
        'lead_up_days' => 'integer',
        'is_active'    => 'boolean',
    ];

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }
}
