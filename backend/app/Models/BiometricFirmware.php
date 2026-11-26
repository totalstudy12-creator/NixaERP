<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class BiometricFirmware extends Model
{
    use HasFactory;

    protected $table = 'biometric_firmwares';

    protected $fillable = [
        'company_id',
        'version',
        'model',
        'chip_family',
        'file_path',
        'file_size',
        'sha256_hash',
        'signature',
        'release_notes',
        'is_active',
        'uploaded_by_user_id',
    ];

    protected $casts = [
        'is_active' => 'boolean',
        'file_size' => 'integer',
    ];

    public function company()
    {
        return $this->belongsTo(Company::class);
    }

    public function uploader()
    {
        return $this->belongsTo(User::class, 'uploaded_by_user_id');
    }
}
