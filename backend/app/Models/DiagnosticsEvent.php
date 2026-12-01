<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DiagnosticsEvent extends Model
{
    public $timestamps = false;

    protected $table = 'diagnostics_events';

    protected $fillable = [
        'incident_id',
        'category',
        'severity',
        'exception_class',
        'message',
        'sanitized_trace',
        'module',
        'http_method',
        'endpoint',
        'http_status',
        'duration_ms',
        'memory_mb',
        'request_id',
        'user_id',
        'company_id',
        'branch_id',
        'environment',
        'status',
        'resolution_notes',
        'resolved_by',
        'resolved_at',
        'context',
        'created_at',
    ];

    protected $casts = [
        'http_status' => 'integer',
        'duration_ms' => 'float',
        'memory_mb'   => 'float',
        'user_id'     => 'integer',
        'company_id'  => 'integer',
        'branch_id'   => 'integer',
        'resolved_by' => 'integer',
        'resolved_at' => 'datetime',
        'context'     => 'array',
        'created_at'  => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    public function resolvedByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'resolved_by');
    }
}
