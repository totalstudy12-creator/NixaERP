<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ApiRequestLog extends Model
{
    use HasFactory;

    protected $table = 'api_request_logs';

    public $timestamps = false;

    protected $fillable = [
        'request_id',
        'method',
        'endpoint',
        'route_name',
        'status_code',
        'duration_ms',
        'user_id',
        'company_id',
        'branch_id',
        'ip_address',
        'user_agent',
        'is_slow',
        'error_message',
        'created_at',
    ];

    protected $casts = [
        'status_code' => 'integer',
        'duration_ms' => 'float',
        'is_slow'     => 'boolean',
        'created_at'  => 'datetime',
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
