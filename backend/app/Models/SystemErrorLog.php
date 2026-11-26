<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SystemErrorLog extends Model
{
    use HasFactory;

    protected $table = 'system_error_logs';

    protected $fillable = [
        'error_id',
        'error_hash',
        'exception_class',
        'message',
        'file',
        'line',
        'stack_trace',
        'module',
        'endpoint',
        'http_method',
        'request_id',
        'user_id',
        'company_id',
        'branch_id',
        'occurrence_count',
        'first_seen_at',
        'last_seen_at',
        'status',
        'resolved_by',
        'resolved_at',
        'resolution_notes',
    ];

    protected $casts = [
        'line'             => 'integer',
        'occurrence_count' => 'integer',
        'first_seen_at'    => 'datetime',
        'last_seen_at'     => 'datetime',
        'resolved_at'      => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function resolver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'resolved_by');
    }
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

}
