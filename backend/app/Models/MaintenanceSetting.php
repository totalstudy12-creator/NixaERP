<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class MaintenanceSetting extends Model
{
    protected $table = 'maintenance_settings';

    protected $fillable = [
        'company_id',
        'is_enabled',
        'mode',
        'title',
        'message',
        'support_email',
        'support_phone',
        'support_url',
        'logo_url',
        'primary_color',
        'timezone',
        'scheduled_start_at',
        'scheduled_end_at',
        'estimated_completion_at',
        'schedule_state',
        'auto_restore',
        'notify_advance_minutes',
        'notify_channels',
        'advance_notified_at',
        'activated_notified_at',
        'activated_at',
        'disabled_at',
        'reason',
        'updated_by',
    ];

    protected $casts = [
        'company_id'              => 'integer',
        'is_enabled'              => 'boolean',
        'auto_restore'            => 'boolean',
        'notify_advance_minutes'  => 'integer',
        'notify_channels'         => 'array',
        'scheduled_start_at'      => 'datetime',
        'scheduled_end_at'        => 'datetime',
        'estimated_completion_at' => 'datetime',
        'advance_notified_at'     => 'datetime',
        'activated_notified_at'   => 'datetime',
        'activated_at'            => 'datetime',
        'disabled_at'             => 'datetime',
        'updated_by'              => 'integer',
    ];

    public function updatedByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }
}
