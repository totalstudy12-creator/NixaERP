<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class WhatsAppAccount extends Model
{
    use HasFactory;

    protected $table = 'whatsapp_accounts';

    protected $fillable = [
        'company_id',
        'branch_id',
        'account_id',
        'name',
        'phone',
        'status',
        'profile_name',
        'proxy_location',
        'qr_code_url',
        'pairing_code',
        'pairing_code_expires_at',
        'is_active',
        'is_default',
        'last_connected_at',
        'disconnect_reason',
    ];

    protected $casts = [
        'proxy_location' => 'array',
        'is_active' => 'boolean',
        'is_default' => 'boolean',
        'pairing_code_expires_at' => 'datetime',
        'last_connected_at' => 'datetime',
    ];

    public function messages()
    {
        return $this->hasMany(WhatsAppMessage::class, 'account_id', 'account_id');
    }

    public function company()
    {
        return $this->belongsTo(Company::class);
    }

    public function branch()
    {
        return $this->belongsTo(Branch::class);
    }
}
