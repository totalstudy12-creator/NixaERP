<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class MaintenanceSchedule extends Model
{
    protected $table = 'maintenance_schedules';

    protected $fillable = [
        'company_id',
        'title',
        'message',
        'mode',
        'timezone',
        'start_at',
        'end_at',
        'status',
        'auto_restore',
        'notify_advance_minutes',
        'notify_channels',
        'advance_notified_at',
        'activated_at',
        'completed_at',
        'cancelled_at',
        'reason',
        'created_by',
        'updated_by',
    ];

    protected $casts = [
        'company_id'             => 'integer',
        'auto_restore'           => 'boolean',
        'notify_advance_minutes' => 'integer',
        'notify_channels'        => 'array',
        'start_at'               => 'datetime',
        'end_at'                 => 'datetime',
        'advance_notified_at'    => 'datetime',
        'activated_at'           => 'datetime',
        'completed_at'           => 'datetime',
        'cancelled_at'           => 'datetime',
        'created_by'             => 'integer',
        'updated_by'             => 'integer',
    ];

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
