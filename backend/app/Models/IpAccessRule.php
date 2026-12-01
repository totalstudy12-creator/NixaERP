<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class IpAccessRule extends Model
{
    use HasFactory;

    protected $table = 'ip_access_rules';

    protected $fillable = [
        'company_id',
        'ip_address',
        'type',
        'block_scope',
        'is_permanent',
        'risk_score',
        'hit_count',
        'last_hit_at',
        'reason',
        'notes',
        'created_by',
        'updated_by',
        'unblocked_by',
        'unblocked_at',
        'unblock_reason',
        'is_active',
        'expires_at',
    ];

    protected $casts = [
        'company_id'   => 'integer',
        'is_permanent' => 'boolean',
        'risk_score'   => 'integer',
        'hit_count'    => 'integer',
        'last_hit_at'  => 'datetime',
        'is_active'    => 'boolean',
        'expires_at'   => 'datetime',
        'unblocked_at' => 'datetime',
    ];

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function unblockedByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'unblocked_by');
    }
}
