<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AnalyticsFilterPreset extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
        'company_id',
        'scope',
        'name',
        'filters',
        'is_default',
    ];

    protected $casts = [
        'filters'    => 'array',
        'is_default' => 'boolean',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
