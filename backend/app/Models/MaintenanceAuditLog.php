<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MaintenanceAuditLog extends Model
{
    public $timestamps = false;

    protected $table = 'maintenance_audit_logs';

    protected $fillable = [
        'company_id',
        'event',
        'previous_mode',
        'new_mode',
        'action_performed',
        'user_id',
        'user_name',
        'user_email',
        'scheduled_start_at',
        'scheduled_end_at',
        'reason',
        'ip_address',
        'request_id',
        'metadata',
        'created_at',
    ];

    protected $casts = [
        'company_id'         => 'integer',
        'user_id'            => 'integer',
        'scheduled_start_at' => 'datetime',
        'scheduled_end_at'   => 'datetime',
        'metadata'           => 'array',
        'created_at'         => 'datetime',
    ];
}
