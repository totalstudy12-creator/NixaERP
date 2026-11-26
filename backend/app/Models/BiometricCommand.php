<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class BiometricCommand extends Model
{
    use HasFactory;

    protected $fillable = [
        'uuid',
        'biometric_device_id',
        'user_id',
        'command_type',
        'payload',
        'status',
        'device_ack_at',
        'execution_result',
        'error_details',
        'expires_at',
        'completed_at',
    ];

    protected $casts = [
        'payload'          => 'array',
        'execution_result' => 'array',
        'device_ack_at'    => 'datetime',
        'expires_at'       => 'datetime',
        'completed_at'     => 'datetime',
    ];

    protected static function booted()
    {
        static::creating(function ($command) {
            if (empty($command->uuid)) {
                $command->uuid = (string) Str::uuid();
            }
            if (empty($command->status)) {
                $command->status = 'pending';
            }
            if (empty($command->expires_at)) {
                $command->expires_at = now()->addMinutes(15);
            }
        });
    }

    public function device()
    {
        return $this->belongsTo(BiometricDevice::class, 'biometric_device_id');
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function scopePending($query)
    {
        return $query->where('status', 'pending')
            ->where(function ($q) {
                $q->whereNull('expires_at')->orWhere('expires_at', '>', now());
            });
    }

    public function scopeForDevice($query, $deviceId)
    {
        return $query->where('biometric_device_id', $deviceId);
    }
}
