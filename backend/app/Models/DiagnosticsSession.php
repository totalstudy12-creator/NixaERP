<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DiagnosticsSession extends Model
{
    protected $table = 'diagnostics_sessions';

    protected $fillable = [
        'company_id',
        'enabled_by',
        'disabled_by',
        'duration_minutes',
        'started_at',
        'expires_at',
        'ended_at',
        'end_reason',
        'reason',
    ];

    protected $casts = [
        'company_id'       => 'integer',
        'enabled_by'       => 'integer',
        'disabled_by'      => 'integer',
        'duration_minutes' => 'integer',
        'started_at'       => 'datetime',
        'expires_at'       => 'datetime',
        'ended_at'         => 'datetime',
    ];
}
