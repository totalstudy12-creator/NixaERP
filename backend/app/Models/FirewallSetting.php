<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class FirewallSetting extends Model
{
    protected $table = 'firewall_settings';

    protected $fillable = [
        'company_id',
        'firewall_enabled',
        'auto_block_enabled',
        'rate_limiting_enabled',
        'auto_block_duration_minutes',
        'failed_login_threshold',
        'failed_login_window_minutes',
        'invalid_token_threshold',
        'rate_limit_violation_threshold',
        'suspicious_403_threshold',
        'risk_score_block_threshold',
        'rate_limits',
        'trusted_proxies',
        'notify_admins_on_auto_block',
        'log_retention_days',
        'updated_by',
    ];

    protected $casts = [
        'company_id'                    => 'integer',
        'firewall_enabled'              => 'boolean',
        'auto_block_enabled'            => 'boolean',
        'rate_limiting_enabled'         => 'boolean',
        'auto_block_duration_minutes'   => 'integer',
        'failed_login_threshold'        => 'integer',
        'failed_login_window_minutes'   => 'integer',
        'invalid_token_threshold'       => 'integer',
        'rate_limit_violation_threshold'=> 'integer',
        'suspicious_403_threshold'      => 'integer',
        'risk_score_block_threshold'    => 'integer',
        'rate_limits'                   => 'array',
        'notify_admins_on_auto_block'   => 'boolean',
        'log_retention_days'            => 'integer',
        'updated_by'                    => 'integer',
    ];

    public function updatedByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }

    /**
     * Default production rate-limit categories.
     *
     * @return array<string, array{max_attempts: int, decay_seconds: int, burst: int, scope: string}>
     */
    public static function defaultRateLimits(): array
    {
        return [
            'login'          => ['max_attempts' => 5,   'decay_seconds' => 60,  'burst' => 2,  'scope' => 'ip'],
            'otp'            => ['max_attempts' => 5,   'decay_seconds' => 60,  'burst' => 2,  'scope' => 'ip'],
            'password_reset' => ['max_attempts' => 3,   'decay_seconds' => 600, 'burst' => 1,  'scope' => 'ip'],
            'general_api'    => ['max_attempts' => 120, 'decay_seconds' => 60,  'burst' => 20, 'scope' => 'user'],
            'public_api'     => ['max_attempts' => 60,  'decay_seconds' => 60,  'burst' => 10, 'scope' => 'ip'],
            'search_api'     => ['max_attempts' => 30,  'decay_seconds' => 60,  'burst' => 5,  'scope' => 'user'],
            'sensitive_api'  => ['max_attempts' => 20,  'decay_seconds' => 60,  'burst' => 5,  'scope' => 'user'],
        ];
    }
}
