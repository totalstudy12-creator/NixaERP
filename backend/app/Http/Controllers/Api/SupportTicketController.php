<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SupportTicket;
use App\Models\SupportTicketAttachment;
use App\Models\SupportTicketMessage;
use App\Models\WhatsAppMessage;
use App\Services\AuditLogger;
use App\Services\SupportTicketService;
use App\Services\TenantContext;
use Exception;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class SupportTicketController extends Controller
{
    public function __construct(
        protected SupportTicketService $ticketService
    ) {}

    /**
     * List support tickets with filters, company scoping, and KPI stats.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $query = SupportTicket::with(['customer:id,name,phone,email', 'assignedTo:id,name,email', 'branch:id,name']);

        // Multi-tenant company enforcement
        if (! $this->canAccessAllCompanies($user) || ! $request->filled('company_id')) {
            if ($user->company_id) {
                $query->where('company_id', $user->company_id);
            }
        } elseif ($request->filled('company_id')) {
            $query->where('company_id', (int) $request->input('company_id'));
        }

        // Branch scoping
        if ($request->filled('branch_id')) {
            $query->where('branch_id', (int) $request->input('branch_id'));
        }

        // View all vs assigned only permission
        if (! $user->hasPermission('support_tickets.view_all') && ! $this->isSuperAdmin($user)) {
            $query->where(function ($q) use ($user) {
                $q->where('assigned_to', $user->id)
                  ->orWhere('created_by', $user->id);
            });
        }

        // Search
        if ($request->filled('search')) {
            $s = trim((string) $request->input('search'));
            $query->where(function ($q) use ($s) {
                $q->where('ticket_number', 'like', "%{$s}%")
                  ->orWhere('subject', 'like', "%{$s}%")
                  ->orWhere('contact_person', 'like', "%{$s}%")
                  ->orWhere('phone', 'like', "%{$s}%")
                  ->orWhere('email', 'like', "%{$s}%")
                  ->orWhereHas('customer', fn ($cq) => $cq->where('name', 'like', "%{$s}%"));
            });
        }

        // Filters
        if ($request->filled('status')) {
            $query->where('status', strtolower((string) $request->input('status')));
        }
        if ($request->filled('priority')) {
            $query->where('priority', strtolower((string) $request->input('priority')));
        }
        if ($request->filled('category')) {
            $query->where('category', strtolower((string) $request->input('category')));
        }
        if ($request->filled('assigned_to')) {
            $val = $request->input('assigned_to');
            if ($val === 'unassigned') {
                $query->whereNull('assigned_to');
            } else {
                $query->where('assigned_to', (int) $val);
            }
        }
        if ($request->filled('customer_id')) {
            $query->where('customer_id', (int) $request->input('customer_id'));
        }
        if ($request->boolean('overdue')) {
            $now = now();
            $query->whereNotIn('status', ['resolved', 'closed'])
                  ->where(function ($q) use ($now) {
                      $q->where(fn ($sub) => $sub->whereNotNull('due_date')->where('due_date', '<', $now))
                        ->orWhere(fn ($sub) => $sub->whereNotNull('sla_resolution_due_at')->where('sla_resolution_due_at', '<', $now));
                  });
        }

        // Date ranges
        if ($request->filled('created_from')) {
            $query->where('created_at', '>=', $request->input('created_from'));
        }
        if ($request->filled('created_to')) {
            $query->where('created_at', '<=', $request->input('created_to') . ' 23:59:59');
        }

        $perPage = min(max((int) $request->input('per_page', 15), 1), 100);
        $tickets = $query->orderByDesc('id')->paginate($perPage);

        $stats = $this->ticketService->getDashboardStats($user, $request->input('company_id'));

        return response()->json([
            'success' => true,
            'data'    => $tickets->items(),
            'meta'    => [
                'current_page' => $tickets->currentPage(),
                'last_page'    => $tickets->lastPage(),
                'per_page'     => $tickets->perPage(),
                'total'        => $tickets->total(),
            ],
            'stats'   => $stats,
        ]);
    }

    /**
     * Get dashboard KPI metrics directly.
     */
    public function stats(Request $request): JsonResponse
    {
        $user = $request->user();
        $stats = $this->ticketService->getDashboardStats($user, $request->input('company_id'));

        return response()->json([
            'success' => true,
            'data'    => $stats,
        ]);
    }

    /**
     * Create a new support ticket.
     */
    public function store(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'subject'        => 'required|string|max:255',
            'description'    => 'required|string',
            'category'       => 'nullable|string|max:50',
            'priority'       => 'nullable|string|in:low,medium,high,urgent',
            'status'         => 'nullable|string|in:new,open,in_progress,pending',
            'customer_id'    => 'nullable|integer|exists:customers,id',
            'contact_person' => 'nullable|string|max:255',
            'phone'          => 'nullable|string|max:50',
            'email'          => 'nullable|email|max:255',
            'company_id'     => 'nullable|integer|exists:companies,id',
            'branch_id'      => 'nullable|integer|exists:branches,id',
            'assigned_to'    => 'nullable|integer|exists:users,id',
            'due_date'       => 'nullable|date',
            'source'         => 'nullable|string|max:30',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed',
                'errors'  => $validator->errors(),
            ], 422);
        }

        try {
            $ticket = $this->ticketService->createTicket($request->all(), $request->user());

            // Handle optional initial attachments
            if ($request->hasFile('attachments')) {
                foreach ($request->file('attachments') as $file) {
                    $this->ticketService->storeAttachment($ticket, $file, $request->user());
                }
            }

            return response()->json([
                'success' => true,
                'message' => 'Support ticket created successfully',
                'data'    => $ticket->load(['customer', 'assignedTo', 'createdBy', 'branch']),
            ], 201);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Show single ticket detail with messages, audits, and attachments.
     */
    public function show(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        $ticket = SupportTicket::with([
            'company:id,name',
            'branch:id,name',
            'customer',
            'assignedTo:id,name,email,phone',
            'createdBy:id,name,email',
            'resolvedBy:id,name,email',
            'closedBy:id,name,email',
            'reopenedBy:id,name,email',
            'audits.user:id,name',
            'attachments.uploadedBy:id,name',
        ])->findOrFail($id);

        $this->authorizeCompanyAccess($user, $ticket);

        $canViewInternalNotes = $user->hasPermission('support_tickets.view_internal_notes') || $this->isSuperAdmin($user);

        // Fetch messages with strict visibility barrier
        $messagesQuery = SupportTicketMessage::with(['user:id,name,email', 'attachments'])
            ->where('ticket_id', $ticket->id)
            ->orderBy('created_at', 'asc');

        if (! $canViewInternalNotes) {
            $messagesQuery->where('type', '!=', 'internal_note');
        }

        $messages = $messagesQuery->get();

        // Filter attachments if cannot view internal
        $attachments = $ticket->attachments->filter(function (SupportTicketAttachment $att) use ($canViewInternalNotes) {
            if ($att->is_internal && ! $canViewInternalNotes) {
                return false;
            }
            return true;
        })->values();

        $data = $ticket->toArray();
        $data['messages'] = $messages;
        $data['attachments'] = $attachments;
        $data['is_overdue'] = $ticket->isOverdue();
        $data['can_view_internal_notes'] = $canViewInternalNotes;

        return response()->json([
            'success' => true,
            'data'    => $data,
        ]);
    }

    /**
     * Update ticket metadata.
     */
    public function update(Request $request, int $id): JsonResponse
    {
        $ticket = SupportTicket::findOrFail($id);
        $this->authorizeCompanyAccess($request->user(), $ticket);

        $validator = Validator::make($request->all(), [
            'subject'        => 'sometimes|required|string|max:255',
            'category'       => 'sometimes|string|max:50',
            'priority'       => 'sometimes|string|in:low,medium,high,urgent',
            'contact_person' => 'nullable|string|max:255',
            'phone'          => 'nullable|string|max:50',
            'email'          => 'nullable|email|max:255',
            'due_date'       => 'nullable|date',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed',
                'errors'  => $validator->errors(),
            ], 422);
        }

        try {
            $updated = $this->ticketService->updateTicket($ticket, $request->all(), $request->user());

            return response()->json([
                'success' => true,
                'message' => 'Ticket updated successfully',
                'data'    => $updated->fresh(['customer', 'assignedTo', 'branch']),
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Soft delete ticket.
     */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $ticket = SupportTicket::findOrFail($id);
        $this->authorizeCompanyAccess($request->user(), $ticket);

        $ticket->delete();

        AuditLogger::log(
            'Support Tickets',
            'Ticket Deleted',
            'warning',
            "Ticket #{$ticket->ticket_number} was deleted by {$request->user()->name}",
            'SupportTicket',
            $ticket->id,
            $ticket->company_id,
            $ticket->branch_id,
            null,
            $request->user(),
            $request
        );

        return response()->json([
            'success' => true,
            'message' => 'Support ticket deleted successfully',
        ]);
    }

    /**
     * Assign / Reassign ticket.
     */
    public function assign(Request $request, int $id): JsonResponse
    {
        $ticket = SupportTicket::findOrFail($id);
        $this->authorizeCompanyAccess($request->user(), $ticket);

        $validator = Validator::make($request->all(), [
            'assigned_to' => 'nullable|integer|exists:users,id',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed',
                'errors'  => $validator->errors(),
            ], 422);
        }

        try {
            $assigned = $this->ticketService->assignTicket(
                $ticket,
                $request->input('assigned_to'),
                $request->user()
            );

            return response()->json([
                'success' => true,
                'message' => 'Ticket assignment updated successfully',
                'data'    => $assigned->fresh(['assignedTo']),
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Change ticket status.
     */
    public function status(Request $request, int $id): JsonResponse
    {
        $ticket = SupportTicket::findOrFail($id);
        $this->authorizeCompanyAccess($request->user(), $ticket);

        $validator = Validator::make($request->all(), [
            'status' => 'required|string|in:new,open,in_progress,pending,resolved,closed',
            'note'   => 'nullable|string|max:1000',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed',
                'errors'  => $validator->errors(),
            ], 422);
        }

        try {
            $updated = $this->ticketService->transitionStatus(
                $ticket,
                $request->input('status'),
                $request->user(),
                $request->input('note')
            );

            return response()->json([
                'success' => true,
                'message' => 'Ticket status updated to ' . $updated->status,
                'data'    => $updated->fresh(['resolvedBy', 'closedBy', 'reopenedBy']),
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Resolve ticket directly.
     */
    public function resolve(Request $request, int $id): JsonResponse
    {
        $ticket = SupportTicket::findOrFail($id);
        $this->authorizeCompanyAccess($request->user(), $ticket);

        $validator = Validator::make($request->all(), [
            'resolution_notes' => 'required|string|min:3|max:2000',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed',
                'errors'  => $validator->errors(),
            ], 422);
        }

        try {
            $updated = $this->ticketService->transitionStatus(
                $ticket,
                'resolved',
                $request->user(),
                $request->input('resolution_notes')
            );

            return response()->json([
                'success' => true,
                'message' => 'Ticket resolved successfully',
                'data'    => $updated->fresh(['resolvedBy']),
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Reopen ticket.
     */
    public function reopen(Request $request, int $id): JsonResponse
    {
        $ticket = SupportTicket::findOrFail($id);
        $this->authorizeCompanyAccess($request->user(), $ticket);

        $validator = Validator::make($request->all(), [
            'reason' => 'required|string|min:3|max:1000',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed',
                'errors'  => $validator->errors(),
            ], 422);
        }

        try {
            $updated = $this->ticketService->transitionStatus(
                $ticket,
                'open',
                $request->user(),
                $request->input('reason')
            );

            return response()->json([
                'success' => true,
                'message' => 'Ticket reopened successfully',
                'data'    => $updated->fresh(['reopenedBy']),
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Close ticket.
     */
    public function close(Request $request, int $id): JsonResponse
    {
        $ticket = SupportTicket::findOrFail($id);
        $this->authorizeCompanyAccess($request->user(), $ticket);

        $validator = Validator::make($request->all(), [
            'closing_notes' => 'nullable|string|max:1000',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed',
                'errors'  => $validator->errors(),
            ], 422);
        }

        try {
            $updated = $this->ticketService->transitionStatus(
                $ticket,
                'closed',
                $request->user(),
                $request->input('closing_notes')
            );

            return response()->json([
                'success' => true,
                'message' => 'Ticket closed successfully',
                'data'    => $updated->fresh(['closedBy']),
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Add comment or internal staff note to a ticket.
     */
    public function addMessage(Request $request, int $id): JsonResponse
    {
        $ticket = SupportTicket::findOrFail($id);
        $this->authorizeCompanyAccess($request->user(), $ticket);

        $validator = Validator::make($request->all(), [
            'message' => 'required|string|min:1',
            'type'    => 'required|string|in:public_reply,internal_note',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed',
                'errors'  => $validator->errors(),
            ], 422);
        }

        try {
            $type = $request->input('type');
            $msg = $this->ticketService->addMessage(
                $ticket,
                $request->input('message'),
                $type,
                $request->user()
            );

            // Handle optional attachments for this message
            if ($request->hasFile('attachments')) {
                foreach ($request->file('attachments') as $file) {
                    $this->ticketService->storeAttachment(
                        $ticket,
                        $file,
                        $request->user(),
                        $msg->id,
                        $type === 'internal_note'
                    );
                }
            }

            return response()->json([
                'success' => true,
                'message' => $type === 'internal_note' ? 'Internal note added' : 'Reply posted',
                'data'    => $msg->load(['user:id,name,email', 'attachments']),
            ], 201);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Upload an attachment to a ticket.
     */
    public function uploadAttachment(Request $request, int $id): JsonResponse
    {
        $ticket = SupportTicket::findOrFail($id);
        $this->authorizeCompanyAccess($request->user(), $ticket);

        $validator = Validator::make($request->all(), [
            'file'        => 'required|file|max:15360', // 15MB
            'is_internal' => 'nullable|boolean',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed',
                'errors'  => $validator->errors(),
            ], 422);
        }

        try {
            $isInternal = $request->boolean('is_internal', false);
            if ($isInternal && ! $request->user()->hasPermission('support_tickets.internal_note') && ! $this->isSuperAdmin($request->user())) {
                return response()->json(['message' => 'Permission denied for internal attachments.'], 403);
            }

            $attachment = $this->ticketService->storeAttachment(
                $ticket,
                $request->file('file'),
                $request->user(),
                null,
                $isInternal
            );

            return response()->json([
                'success' => true,
                'message' => 'File uploaded successfully',
                'data'    => $attachment->load('uploadedBy:id,name'),
            ], 201);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Stream protected attachment download.
     */
    public function downloadAttachment(Request $request, int $attachmentId): BinaryFileResponse|JsonResponse
    {
        $user = $request->user();
        $attachment = SupportTicketAttachment::with('ticket')->findOrFail($attachmentId);

        $this->authorizeCompanyAccess($user, $attachment->ticket);

        // Security check for internal attachments
        if ($attachment->is_internal && ! $user->hasPermission('support_tickets.view_internal_notes') && ! $this->isSuperAdmin($user)) {
            return response()->json(['message' => 'Permission denied to access internal attachment.'], 403);
        }

        $fullPath = Storage::disk('local')->path($attachment->file_path);

        if (! file_exists($fullPath)) {
            return response()->json(['message' => 'Attachment file not found.'], 404);
        }

        return response()->download($fullPath, $attachment->original_name, [
            'Content-Type' => $attachment->mime_type,
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /**
     * Convert incoming WhatsApp message into a support ticket.
     */
    public function convertWhatsApp(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'whatsapp_message_id' => 'required|integer|exists:whatsapp_messages,id',
            'subject'             => 'required|string|max:255',
            'category'            => 'nullable|string|max:50',
            'priority'            => 'nullable|string|in:low,medium,high,urgent',
            'assigned_to'         => 'nullable|integer|exists:users,id',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed',
                'errors'  => $validator->errors(),
            ], 422);
        }

        $waMsg = WhatsAppMessage::with('account')->findOrFail($request->input('whatsapp_message_id'));

        $data = [
            'company_id'       => $waMsg->account?->company_id ?: $request->user()->company_id,
            'customer_id'      => $waMsg->customer_id,
            'phone'            => $waMsg->to_number,
            'subject'          => $request->input('subject'),
            'description'      => "Created from WhatsApp Message #{$waMsg->id}:\n\n" . $waMsg->body,
            'category'         => $request->input('category', 'general'),
            'priority'         => $request->input('priority', 'medium'),
            'source'           => 'whatsapp',
            'source_reference' => (string) $waMsg->id,
            'assigned_to'      => $request->input('assigned_to'),
        ];

        try {
            $ticket = $this->ticketService->createTicket($data, $request->user());

            return response()->json([
                'success' => true,
                'message' => 'Ticket created from WhatsApp message',
                'data'    => $ticket->load(['customer', 'assignedTo']),
            ], 201);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 400);
        }
    }

    /* ========================= SECURITY HELPERS ========================= */

    protected function authorizeCompanyAccess($user, SupportTicket $ticket): void
    {
        if ($this->canAccessAllCompanies($user)) {
            return;
        }

        if ($user->company_id && (int) $user->company_id !== (int) $ticket->company_id) {
            abort(403, 'Unauthorized company access.');
        }
    }

    protected function canAccessAllCompanies($user): bool
    {
        return $this->isSuperAdmin($user) || TenantContext::canSwitchCompany($user);
    }

    protected function isSuperAdmin($user): bool
    {
        return $user && ($user->hasRole('Super Admin') || $user->hasRole('Admin'));
    }
}
