<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SecurityFirewallEvent extends Model
{
    public $timestamps = false;

    protected $table = 'security_firewall_events';

    protected $fillable = [
        'ip_address',
        'user_id',
        'company_id',
        'branch_id',
        'request_method',
        'endpoint',
        'user_agent',
        'event_type',
        'severity',
        'risk_delta',
        'reason',
        'metadata',
        'created_at',
    ];

    protected $casts = [
        'user_id'    => 'integer',
        'company_id' => 'integer',
        'branch_id'  => 'integer',
        'risk_delta' => 'integer',
        'metadata'   => 'array',
        'created_at' => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}
