<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DiagnosticsAuditLog extends Model
{
    public $timestamps = false;

    protected $table = 'diagnostics_audit_logs';

    protected $fillable = [
        'action',
        'actor_id',
        'actor_name',
        'actor_email',
        'duration_minutes',
        'expires_at',
        'reason',
        'ip_address',
        'request_id',
        'created_at',
    ];

    protected $casts = [
        'actor_id'         => 'integer',
        'duration_minutes' => 'integer',
        'expires_at'       => 'datetime',
        'created_at'       => 'datetime',
    ];
}
