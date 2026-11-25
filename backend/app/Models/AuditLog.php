<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AuditLog extends Model
{
    use HasFactory;

    protected $table = 'audit_logs';

    protected $fillable = [
        'event_id',
        'user_id',
        'user_name',
        'user_email',
        'user_role',
        'company_id',
        'branch_id',
        'module',
        'action',
        'resource_type',
        'resource_id',
        'status',
        'message',
        'previous_values',
        'changed_values',
        'ip_address',
        'user_agent',
        'http_method',
        'route_path',
        'request_id',
        'reason',
        'tamper_hash',
        'is_tampered',
    ];

    protected $casts = [
        'previous_values' => 'array',
        'changed_values'  => 'array',
        'company_id'      => 'integer',
        'branch_id'       => 'integer',
        'is_tampered'     => 'boolean',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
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
