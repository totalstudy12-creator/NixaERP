<?php

namespace App\Services;

use App\Models\Branch;
use App\Models\Company;
use App\Models\Customer;
use App\Models\SupportTicket;
use App\Models\SupportTicketAttachment;
use App\Models\SupportTicketAudit;
use App\Models\SupportTicketMessage;
use App\Models\User;
use Carbon\Carbon;
use Exception;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class SupportTicketService
{
    public const ALLOWED_EXTENSIONS = [
        'jpg', 'jpeg', 'png', 'webp', 'gif', 'pdf', 'csv', 'xlsx', 'docx', 'txt',
    ];

    public const ALLOWED_MIME_TYPES = [
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif',
        'application/pdf',
        'text/csv',
        'text/plain',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/msword',
        'application/vnd.ms-excel',
    ];

    public const VALID_TRANSITIONS = [
        'new'         => ['open', 'in_progress', 'closed'],
        'open'        => ['in_progress', 'pending', 'resolved', 'closed'],
        'in_progress' => ['open', 'pending', 'resolved', 'closed'],
        'pending'     => ['open', 'in_progress', 'resolved', 'closed'],
        'resolved'    => ['closed', 'open', 'in_progress'],
        'closed'      => ['open'], // Reopen
    ];

    public function __construct(
        protected SupportTicketNotificationService $notificationService
    ) {}

    /**
     * Generate an atomic, concurrency-safe unique ticket number.
     * Pattern: TCK-YYYYMM-XXXX
     */
    public function generateTicketNumber(): string
    {
        $prefix = 'TCK-' . now()->format('Ym') . '-';

        return DB::transaction(function () use ($prefix) {
            $latest = DB::table('support_tickets')
                ->where('ticket_number', 'like', $prefix . '%')
                ->lockForUpdate()
                ->orderByDesc('id')
                ->value('ticket_number');

            if ($latest && preg_match('/' . preg_quote($prefix, '/') . '(\d+)/', $latest, $matches)) {
                $nextSeq = (int) $matches[1] + 1;
            } else {
                $nextSeq = 1;
            }

            return sprintf('%s%04d', $prefix, $nextSeq);
        });
    }

    /**
     * Calculate SLA response and resolution targets by priority.
     */
    public function calculateSlaDueDates(string $priority, ?Carbon $from = null): array
    {
        $start = $from ? $from->copy() : now();

        return match (strtolower($priority)) {
            'urgent' => [
                'response_due'   => $start->copy()->addHour(),
                'resolution_due' => $start->copy()->addHours(4),
            ],
            'high' => [
                'response_due'   => $start->copy()->addHours(2),
                'resolution_due' => $start->copy()->addHours(8),
            ],
            'low' => [
                'response_due'   => $start->copy()->addHours(8),
                'resolution_due' => $start->copy()->addHours(48),
            ],
            default => [ // medium
                'response_due'   => $start->copy()->addHours(4),
                'resolution_due' => $start->copy()->addHours(24),
            ],
        };
    }

    /**
     * Create a new support ticket.
     */
    public function createTicket(array $data, User $creator): SupportTicket
    {
        // Enforce company isolation
        $companyId = $data['company_id'] ?? $creator->company_id;
        if (! $companyId) {
            $companyId = Company::first()?->id ?? 1;
        }

        // Validate assignee if provided
        $assignedToId = $data['assigned_to'] ?? null;
        if ($assignedToId) {
            $assignee = User::findOrFail($assignedToId);
            if ($assignee->company_id && $assignee->company_id !== (int) $companyId && ! $this->isSuperAdmin($creator)) {
                throw new Exception('Assigned staff member does not belong to the selected company.');
            }
        }

        // Validate customer if provided
        $customerId = $data['customer_id'] ?? null;
        $customer = null;
        if ($customerId) {
            $customer = Customer::findOrFail($customerId);
            if ($customer->company_id && $customer->company_id !== (int) $companyId && ! $this->isSuperAdmin($creator)) {
                throw new Exception('Customer does not belong to the selected company.');
            }
        }

        $priority = strtolower($data['priority'] ?? 'medium');
        $sla = $this->calculateSlaDueDates($priority);

        $dueDate = ! empty($data['due_date'])
            ? Carbon::parse($data['due_date'])
            : $sla['resolution_due'];

        return DB::transaction(function () use ($data, $creator, $companyId, $customerId, $customer, $assignedToId, $priority, $sla, $dueDate) {
            $ticketNumber = $this->generateTicketNumber();

            $ticket = SupportTicket::create([
                'ticket_number'         => $ticketNumber,
                'company_id'            => $companyId,
                'branch_id'             => $data['branch_id'] ?? $creator->branch_id,
                'customer_id'           => $customerId,
                'contact_person'        => $data['contact_person'] ?? $customer?->contact_person ?? $customer?->name,
                'phone'                 => $data['phone'] ?? $customer?->phone,
                'email'                 => $data['email'] ?? $customer?->email,
                'subject'               => $data['subject'],
                'description'           => $data['description'],
                'category'              => strtolower($data['category'] ?? 'general'),
                'priority'              => $priority,
                'status'                => strtolower($data['status'] ?? 'new'),
                'source'                => strtolower($data['source'] ?? 'erp'),
                'source_reference'      => $data['source_reference'] ?? null,
                'assigned_to'           => $assignedToId,
                'assigned_at'           => $assignedToId ? now() : null,
                'created_by'            => $creator->id,
                'due_date'              => $dueDate,
                'sla_response_due_at'   => $sla['response_due'],
                'sla_resolution_due_at' => $sla['resolution_due'],
                'sla_breached'          => false,
                'custom_fields'         => $data['custom_fields'] ?? null,
            ]);

            // Create initial message
            SupportTicketMessage::create([
                'ticket_id'    => $ticket->id,
                'user_id'      => $creator->id,
                'author_type'  => 'staff',
                'author_name'  => $creator->name,
                'author_email' => $creator->email,
                'type'         => 'public_reply',
                'message'      => $ticket->description,
            ]);

            // Audit
            SupportTicketAudit::create([
                'ticket_id'  => $ticket->id,
                'user_id'    => $creator->id,
                'action'     => 'created',
                'new_values' => [
                    'ticket_number' => $ticket->ticket_number,
                    'subject'       => $ticket->subject,
                    'priority'      => $ticket->priority,
                    'status'        => $ticket->status,
                    'assigned_to'   => $ticket->assigned_to,
                ],
                'reason'     => 'Ticket logged in system',
            ]);

            $this->notificationService->notifyTicketCreated($ticket);

            return $ticket;
        });
    }

    /**
     * Update ticket metadata (subject, category, priority, due date).
     */
    public function updateTicket(SupportTicket $ticket, array $data, User $actor): SupportTicket
    {
        $oldValues = [
            'subject'  => $ticket->subject,
            'category' => $ticket->category,
            'priority' => $ticket->priority,
            'due_date' => $ticket->due_date?->toISOString(),
        ];

        $fillData = [];
        if (isset($data['subject'])) {
            $fillData['subject'] = $data['subject'];
        }
        if (isset($data['category'])) {
            $fillData['category'] = strtolower($data['category']);
        }
        if (isset($data['contact_person'])) {
            $fillData['contact_person'] = $data['contact_person'];
        }
        if (isset($data['phone'])) {
            $fillData['phone'] = $data['phone'];
        }
        if (isset($data['email'])) {
            $fillData['email'] = $data['email'];
        }
        if (isset($data['due_date'])) {
            $fillData['due_date'] = Carbon::parse($data['due_date']);
        }

        // If priority changed, recalculate SLA targets if active
        if (isset($data['priority']) && strtolower($data['priority']) !== $ticket->priority) {
            $newPriority = strtolower($data['priority']);
            $fillData['priority'] = $newPriority;

            if (! in_array($ticket->status, ['resolved', 'closed'], true)) {
                $sla = $this->calculateSlaDueDates($newPriority, $ticket->created_at);
                $fillData['sla_response_due_at'] = $sla['response_due'];
                $fillData['sla_resolution_due_at'] = $sla['resolution_due'];
            }
        }

        $ticket->fill($fillData)->save();

        SupportTicketAudit::create([
            'ticket_id'  => $ticket->id,
            'user_id'    => $actor->id,
            'action'     => 'updated',
            'old_values' => $oldValues,
            'new_values' => array_intersect_key($ticket->toArray(), $fillData),
            'reason'     => 'Ticket details modified',
        ]);

        return $ticket;
    }

    /**
     * Transition ticket status following state machine rules.
     */
    public function transitionStatus(
        SupportTicket $ticket,
        string $newStatus,
        User $actor,
        ?string $note = null
    ): SupportTicket {
        $newStatus = strtolower($newStatus);
        $currentStatus = strtolower($ticket->status);

        if ($currentStatus === $newStatus) {
            return $ticket;
        }

        $allowed = self::VALID_TRANSITIONS[$currentStatus] ?? [];
        if (! in_array($newStatus, $allowed, true)) {
            throw new Exception("Invalid status transition from '{$currentStatus}' to '{$newStatus}'.");
        }

        // Reopening check
        if (in_array($currentStatus, ['resolved', 'closed'], true) && in_array($newStatus, ['open', 'in_progress'], true)) {
            if (! $actor->hasPermission('support_tickets.reopen') && ! $this->isSuperAdmin($actor)) {
                throw new Exception('You do not have permission to reopen this ticket.');
            }
        }

        // Resolving check
        if ($newStatus === 'resolved') {
            if (! $actor->hasPermission('support_tickets.resolve') && ! $this->isSuperAdmin($actor)) {
                throw new Exception('You do not have permission to resolve this ticket.');
            }
        }

        // Closing check
        if ($newStatus === 'closed') {
            if (! $actor->hasPermission('support_tickets.close') && ! $this->isSuperAdmin($actor)) {
                throw new Exception('You do not have permission to close this ticket.');
            }
        }

        return DB::transaction(function () use ($ticket, $currentStatus, $newStatus, $actor, $note) {
            $updates = [
                'status' => $newStatus,
            ];

            if ($newStatus === 'resolved') {
                $updates['resolved_by'] = $actor->id;
                $updates['resolved_at'] = now();
                $updates['resolution_notes'] = $note;
            } elseif ($newStatus === 'closed') {
                $updates['closed_by'] = $actor->id;
                $updates['closed_at'] = now();
                $updates['closing_notes'] = $note;
            } elseif (in_array($currentStatus, ['resolved', 'closed'], true) && in_array($newStatus, ['open', 'in_progress'], true)) {
                $updates['reopened_by'] = $actor->id;
                $updates['reopened_at'] = now();
            }

            $ticket->fill($updates)->save();

            // Record system message
            $actionText = match ($newStatus) {
                'resolved' => 'resolved the ticket: ' . ($note ?: 'No resolution note provided'),
                'closed'   => 'closed the ticket: ' . ($note ?: 'No closing note provided'),
                'open'     => ($currentStatus === 'closed' || $currentStatus === 'resolved') ? 'reopened the ticket: ' . ($note ?: 'Ticket reopened') : 'changed status to Open',
                default    => "changed status to " . ucfirst(str_replace('_', ' ', $newStatus)),
            };

            SupportTicketMessage::create([
                'ticket_id'    => $ticket->id,
                'user_id'      => $actor->id,
                'author_type'  => 'system',
                'author_name'  => $actor->name,
                'author_email' => $actor->email,
                'type'         => 'status_change',
                'message'      => "{$actor->name} {$actionText}",
                'metadata'     => [
                    'from' => $currentStatus,
                    'to'   => $newStatus,
                    'note' => $note,
                ],
            ]);

            SupportTicketAudit::create([
                'ticket_id'  => $ticket->id,
                'user_id'    => $actor->id,
                'action'     => 'status_changed',
                'old_values' => ['status' => $currentStatus],
                'new_values' => ['status' => $newStatus],
                'reason'     => $note ?: "Status transitioned to {$newStatus}",
            ]);

            if ($newStatus === 'resolved') {
                $this->notificationService->notifyTicketResolved($ticket);
            }

            return $ticket;
        });
    }

    /**
     * Assign or reassign ticket to an employee.
     */
    public function assignTicket(SupportTicket $ticket, ?int $userId, User $actor): SupportTicket
    {
        $oldAssigneeId = $ticket->assigned_to;
        $assignee = null;

        if ($userId) {
            $assignee = User::findOrFail($userId);
            if ($assignee->company_id && $assignee->company_id !== (int) $ticket->company_id && ! $this->isSuperAdmin($actor)) {
                throw new Exception('Assignee does not belong to the ticket company.');
            }
        }

        return DB::transaction(function () use ($ticket, $userId, $assignee, $oldAssigneeId, $actor) {
            $ticket->assigned_to = $userId;
            $ticket->assigned_at = $userId ? now() : null;

            // If ticket was 'new', assigning can move it to 'open'
            if ($userId && $ticket->status === 'new') {
                $ticket->status = 'open';
            }

            $ticket->save();

            $msg = $assignee
                ? "{$actor->name} assigned this ticket to {$assignee->name}."
                : "{$actor->name} unassigned this ticket.";

            SupportTicketMessage::create([
                'ticket_id'    => $ticket->id,
                'user_id'      => $actor->id,
                'author_type'  => 'system',
                'author_name'  => $actor->name,
                'author_email' => $actor->email,
                'type'         => 'assignment_change',
                'message'      => $msg,
                'metadata'     => [
                    'assigned_to' => $userId,
                    'assignee'    => $assignee?->name,
                ],
            ]);

            SupportTicketAudit::create([
                'ticket_id'  => $ticket->id,
                'user_id'    => $actor->id,
                'action'     => 'assigned',
                'old_values' => ['assigned_to' => $oldAssigneeId],
                'new_values' => ['assigned_to' => $userId],
                'reason'     => $msg,
            ]);

            if ($assignee) {
                $this->notificationService->notifyTicketAssigned($ticket, $assignee, $actor);
            }

            return $ticket;
        });
    }

    /**
     * Add a comment or internal note to a ticket.
     */
    public function addMessage(
        SupportTicket $ticket,
        string $message,
        string $type,
        User $actor,
        array $metadata = []
    ): SupportTicketMessage {
        $type = in_array($type, ['internal_note', 'public_reply'], true) ? $type : 'public_reply';

        if ($type === 'internal_note') {
            if (! $actor->hasPermission('support_tickets.internal_note') && ! $this->isSuperAdmin($actor)) {
                throw new Exception('You do not have permission to post internal notes.');
            }
        }

        return DB::transaction(function () use ($ticket, $message, $type, $actor, $metadata) {
            $msg = SupportTicketMessage::create([
                'ticket_id'    => $ticket->id,
                'user_id'      => $actor->id,
                'author_type'  => 'staff',
                'author_name'  => $actor->name,
                'author_email' => $actor->email,
                'type'         => $type,
                'message'      => $message,
                'metadata'     => $metadata,
            ]);

            // First staff response tracking
            if ($type === 'public_reply' && ! $ticket->first_response_at) {
                $ticket->first_response_at = now();
                $ticket->first_response_by = $actor->id;

                if ($ticket->status === 'new') {
                    $ticket->status = 'open';
                }

                $ticket->save();
            }

            return $msg;
        });
    }

    /**
     * Store and attach a file securely.
     */
    public function storeAttachment(
        SupportTicket $ticket,
        UploadedFile $file,
        User $uploader,
        ?int $messageId = null,
        bool $isInternal = false
    ): SupportTicketAttachment {
        $extension = strtolower($file->getClientOriginalExtension());
        $mime = $file->getMimeType();

        if (! in_array($extension, self::ALLOWED_EXTENSIONS, true)) {
            throw new Exception("File extension '{$extension}' is not allowed.");
        }

        if (! in_array($mime, self::ALLOWED_MIME_TYPES, true)) {
            throw new Exception("File mime type '{$mime}' is not permitted.");
        }

        if ($file->getSize() > 15 * 1024 * 1024) { // 15MB limit
            throw new Exception('File size exceeds the 15MB maximum limit.');
        }

        // Anti path-traversal check
        $originalName = basename($file->getClientOriginalName());
        $cleanName = preg_replace('/[^a-zA-Z0-9_\-\.]/', '_', $originalName);

        $path = $file->store('tickets/' . date('Y/m'), 'local');

        return SupportTicketAttachment::create([
            'ticket_id'     => $ticket->id,
            'message_id'    => $messageId,
            'uploaded_by'   => $uploader->id,
            'original_name' => $cleanName,
            'file_path'     => $path,
            'file_size'     => $file->getSize(),
            'mime_type'     => $mime,
            'is_internal'   => $isInternal,
        ]);
    }

    /**
     * Calculate comprehensive, real database-backed KPI statistics.
     */
    public function getDashboardStats(User $user, ?int $companyId = null): array
    {
        $query = SupportTicket::query();

        if (! $this->isSuperAdmin($user) || $companyId) {
            $effectiveCompany = $companyId ?: $user->company_id;
            if ($effectiveCompany) {
                $query->where('company_id', $effectiveCompany);
            }
        }

        $now = now();

        $total = (clone $query)->count();
        $open = (clone $query)->where('status', 'open')->count();
        $new = (clone $query)->where('status', 'new')->count();
        $inProgress = (clone $query)->where('status', 'in_progress')->count();
        $pending = (clone $query)->where('status', 'pending')->count();
        $resolved = (clone $query)->where('status', 'resolved')->count();
        $closed = (clone $query)->where('status', 'closed')->count();

        $unassigned = (clone $query)->whereNull('assigned_to')->whereNotIn('status', ['resolved', 'closed'])->count();
        $highPriority = (clone $query)->whereIn('priority', ['high', 'urgent'])->whereNotIn('status', ['resolved', 'closed'])->count();
        $assignedToMe = (clone $query)->where('assigned_to', $user->id)->whereNotIn('status', ['resolved', 'closed'])->count();

        $overdue = (clone $query)
            ->whereNotIn('status', ['resolved', 'closed'])
            ->where(function (Builder $q) use ($now) {
                $q->where(fn ($sub) => $sub->whereNotNull('due_date')->where('due_date', '<', $now))
                  ->orWhere(fn ($sub) => $sub->whereNotNull('sla_resolution_due_at')->where('sla_resolution_due_at', '<', $now));
            })
            ->count();

        return [
            'total'          => $total,
            'open'           => $open,
            'new'            => $new,
            'in_progress'    => $inProgress,
            'pending'        => $pending,
            'resolved'       => $resolved,
            'closed'         => $closed,
            'overdue'        => $overdue,
            'unassigned'     => $unassigned,
            'high_priority'  => $highPriority,
            'assigned_to_me' => $assignedToMe,
        ];
    }

    /**
     * Check if user is Super Admin or Admin.
     */
    protected function isSuperAdmin(User $user): bool
    {
        return $user->hasRole('Super Admin') || $user->hasRole('Admin');
    }
}
