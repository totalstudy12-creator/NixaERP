<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class ScheduledJobSetting extends Model
{
    use HasFactory;

    protected $table = 'scheduled_job_settings';

    protected $fillable = [
        'job_key',
        'is_enabled',
        'last_run_at',
        'last_status',
        'last_duration_ms',
        'consecutive_failures',
    ];

    protected $casts = [
        'is_enabled' => 'boolean',
        'last_run_at' => 'datetime',
        'last_duration_ms' => 'integer',
        'consecutive_failures' => 'integer',
    ];
}
