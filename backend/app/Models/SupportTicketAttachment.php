<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SupportTicketAttachment extends Model
{
    use HasFactory;

    protected $table = 'support_ticket_attachments';

    protected $fillable = [
        'ticket_id',
        'message_id',
        'uploaded_by',
        'original_name',
        'file_path',
        'file_size',
        'mime_type',
        'is_internal',
    ];

    protected $casts = [
        'is_internal' => 'boolean',
        'file_size'   => 'integer',
    ];

    public function ticket(): BelongsTo
    {
        return $this->belongsTo(SupportTicket::class, 'ticket_id');
    }

    public function message(): BelongsTo
    {
        return $this->belongsTo(SupportTicketMessage::class, 'message_id');
    }

    public function uploadedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by');
    }
}
