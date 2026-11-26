<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class ScheduledJobHeartbeat extends Model
{
    use HasFactory;

    protected $table = 'scheduled_job_heartbeats';

    protected $fillable = [
        'last_heartbeat_at',
        'source',
        'status',
        'execution_count',
        'payload',
    ];

    protected $casts = [
        'last_heartbeat_at' => 'datetime',
        'execution_count' => 'integer',
        'payload' => 'array',
    ];
}
