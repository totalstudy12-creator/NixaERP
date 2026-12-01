<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DiagnosticsSetting extends Model
{
    protected $table = 'diagnostics_settings';

    protected $fillable = [
        'company_id',
        'is_enabled',
        'activated_at',
        'expires_at',
        'last_enabled_by',
        'last_disabled_by',
        'last_changed_at',
        'last_reason',
        'slow_request_threshold_ms',
        'slow_query_threshold_ms',
        'capture_slow_queries',
        'capture_frontend_errors',
        'capture_validation_failures',
        'log_retention_days',
        'updated_by',
    ];

    protected $casts = [
        'company_id'                  => 'integer',
        'is_enabled'                  => 'boolean',
        'activated_at'                => 'datetime',
        'expires_at'                  => 'datetime',
        'last_enabled_by'             => 'integer',
        'last_disabled_by'            => 'integer',
        'last_changed_at'             => 'datetime',
        'slow_request_threshold_ms'   => 'integer',
        'slow_query_threshold_ms'     => 'integer',
        'capture_slow_queries'        => 'boolean',
        'capture_frontend_errors'     => 'boolean',
        'capture_validation_failures' => 'boolean',
        'log_retention_days'          => 'integer',
        'updated_by'                  => 'integer',
    ];

    public function lastEnabledByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'last_enabled_by');
    }

    public function lastDisabledByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'last_disabled_by');
    }
}
