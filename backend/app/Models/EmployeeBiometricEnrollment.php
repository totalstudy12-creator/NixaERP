<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class EmployeeBiometricEnrollment extends Model
{
    use HasFactory;

    protected $table = 'employee_biometric_enrollments';

    protected $fillable = [
        'company_id',
        'branch_id',
        'biometric_device_id',
        'employee_id',
        'finger_slot_id',
        'finger_label',
        'status',
        'enrolled_at',
        'last_verified_at',
    ];

    protected $casts = [
        'finger_slot_id'   => 'integer',
        'enrolled_at'      => 'datetime',
        'last_verified_at' => 'datetime',
    ];

    public function company()
    {
        return $this->belongsTo(Company::class);
    }

    public function branch()
    {
        return $this->belongsTo(Branch::class);
    }

    public function device()
    {
        return $this->belongsTo(BiometricDevice::class, 'biometric_device_id');
    }

    public function employee()
    {
        return $this->belongsTo(Employee::class);
    }
}
