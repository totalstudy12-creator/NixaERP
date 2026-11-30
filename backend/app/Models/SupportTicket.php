<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class SupportTicket extends Model
{
    use HasFactory, SoftDeletes;

    protected $table = 'support_tickets';

    protected $fillable = [
        'ticket_number',
        'company_id',
        'branch_id',
        'customer_id',
        'contact_person',
        'phone',
        'email',
        'subject',
        'description',
        'category',
        'priority',
        'status',
        'source',
        'source_reference',
        'assigned_to',
        'assigned_at',
        'created_by',
        'resolved_by',
        'resolved_at',
        'resolution_notes',
        'closed_by',
        'closed_at',
        'closing_notes',
        'reopened_by',
        'reopened_at',
        'first_response_by',
        'first_response_at',
        'due_date',
        'sla_response_due_at',
        'sla_resolution_due_at',
        'sla_breached',
        'custom_fields',
    ];

    protected $casts = [
        'assigned_at'           => 'datetime',
        'resolved_at'           => 'datetime',
        'closed_at'             => 'datetime',
        'reopened_at'           => 'datetime',
        'first_response_at'     => 'datetime',
        'due_date'              => 'datetime',
        'sla_response_due_at'   => 'datetime',
        'sla_resolution_due_at' => 'datetime',
        'sla_breached'          => 'boolean',
        'custom_fields'         => 'array',
    ];

    /* ========================== RELATIONSHIPS ========================== */

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function assignedTo(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function resolvedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'resolved_by');
    }

    public function closedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'closed_by');
    }

    public function reopenedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reopened_by');
    }

    public function firstResponseBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'first_response_by');
    }

    public function messages(): HasMany
    {
        return $this->hasMany(SupportTicketMessage::class, 'ticket_id')->orderBy('created_at', 'asc');
    }

    public function attachments(): HasMany
    {
        return $this->hasMany(SupportTicketAttachment::class, 'ticket_id');
    }

    public function audits(): HasMany
    {
        return $this->hasMany(SupportTicketAudit::class, 'ticket_id')->orderBy('created_at', 'desc');
    }

    /* ============================ HELPERS ============================ */

    public function isOverdue(): bool
    {
        if (in_array($this->status, ['resolved', 'closed'], true)) {
            return false;
        }

        $now = now();
        if ($this->due_date && $now->greaterThan($this->due_date)) {
            return true;
        }

        if ($this->sla_resolution_due_at && $now->greaterThan($this->sla_resolution_due_at)) {
            return true;
        }

        return false;
    }
}
