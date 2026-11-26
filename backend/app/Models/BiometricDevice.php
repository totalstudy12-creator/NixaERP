<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class BiometricDevice extends Model
{
    use HasFactory;

    protected $hidden = ['api_token_hash'];

    protected $fillable = [
        'company_id',
        'branch_id',
        'device_uid',
        'api_token_hash',
        'name',
        'model',
        'sensor_model',
        'sensor_capacity',
        'enrolled_count',
        'free_heap',
        'cpu',
        'memory',
        'flash',
        'temperature',
        'uptime',
        'signal',
        'wifi',
        'power',
        'ip_address',
        'firmware_version',
        'status',
        'last_sync_at',
        'settings',
        'enrollment_status',
        'enrollment_employee_id',
        'restart_count',
        'last_restart_reason',
    ];

    protected $casts = [
        'settings'        => 'array',
        'last_sync_at'    => 'datetime',
        'temperature'     => 'float',
        'sensor_capacity' => 'integer',
        'enrolled_count'  => 'integer',
        'free_heap'       => 'integer',
    ];

    protected $appends = ['is_online'];

    public function getIsOnlineAttribute(): bool
    {
        if (!$this->last_sync_at) {
            return false;
        }
        return $this->last_sync_at->diffInSeconds(now()) <= 90;
    }

    public function company()
    {
        return $this->belongsTo(Company::class);
    }

    public function branch()
    {
        return $this->belongsTo(Branch::class);
    }

    public function commands()
    {
        return $this->hasMany(BiometricCommand::class, 'biometric_device_id');
    }

    public function enrollments()
    {
        return $this->hasMany(EmployeeBiometricEnrollment::class, 'biometric_device_id');
    }

    public function scans()
    {
        return $this->hasMany(BiometricScan::class, 'biometric_device_id');
    }
}
