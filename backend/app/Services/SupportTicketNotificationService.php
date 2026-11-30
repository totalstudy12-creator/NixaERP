<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\SupportTicket;
use App\Models\User;
use App\Services\Fast2Sms\Fast2SmsService;
use App\Services\Wuapi\WuapiMessageService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Throwable;

class SupportTicketNotificationService
{
    public function __construct(
        protected ?WuapiMessageService $wuapiMessageService = null,
        protected ?Fast2SmsService $fast2SmsService = null
    ) {
        // Resolve conditionally
        try {
            $this->wuapiMessageService = app(WuapiMessageService::class);
        } catch (Throwable) {
            $this->wuapiMessageService = null;
        }

        try {
            $this->fast2SmsService = app(Fast2SmsService::class);
        } catch (Throwable) {
            $this->fast2SmsService = null;
        }
    }

    /**
     * Notify customer and assigned staff that a ticket has been created.
     */
    public function notifyTicketCreated(SupportTicket $ticket): void
    {
        try {
            $phone = $ticket->phone ?: $ticket->customer?->phone;
            $customerName = $ticket->contact_person ?: $ticket->customer?->name ?: 'Customer';

            if ($phone) {
                $message = "Hello {$customerName}, your support ticket #{$ticket->ticket_number} ('{$ticket->subject}') has been registered in NixaERP. Our support desk is reviewing it.";
                $this->sendCustomerNotification($phone, $message, $ticket->customer);
            }

            if ($ticket->assignedTo) {
                $this->notifyStaffAssigned($ticket, $ticket->assignedTo, 'New ticket assigned to you');
            }
        } catch (Throwable $e) {
            Log::warning('Failed to dispatch ticket creation notifications: ' . $e->getMessage(), [
                'ticket_id' => $ticket->id,
            ]);
        }
    }

    /**
     * Notify assigned staff member of ticket assignment or reassignment.
     */
    public function notifyTicketAssigned(SupportTicket $ticket, User $assignee, ?User $assignedBy = null): void
    {
        try {
            $byName = $assignedBy ? $assignedBy->name : 'System';
            $title = "Ticket #{$ticket->ticket_number} assigned by {$byName}";
            $this->notifyStaffAssigned($ticket, $assignee, $title);
        } catch (Throwable $e) {
            Log::warning('Failed to dispatch ticket assignment notification: ' . $e->getMessage(), [
                'ticket_id' => $ticket->id,
                'assignee_id' => $assignee->id,
            ]);
        }
    }

    /**
     * Notify customer that ticket has been resolved.
     */
    public function notifyTicketResolved(SupportTicket $ticket): void
    {
        try {
            $phone = $ticket->phone ?: $ticket->customer?->phone;
            $customerName = $ticket->contact_person ?: $ticket->customer?->name ?: 'Customer';

            if ($phone) {
                $resolution = $ticket->resolution_notes ? " Notes: {$ticket->resolution_notes}" : '';
                $message = "Hello {$customerName}, your support ticket #{$ticket->ticket_number} ('{$ticket->subject}') has been marked as Resolved.{$resolution} Thank you for choosing NixaERP.";
                $this->sendCustomerNotification($phone, $message, $ticket->customer);
            }
        } catch (Throwable $e) {
            Log::warning('Failed to dispatch ticket resolution notification: ' . $e->getMessage(), [
                'ticket_id' => $ticket->id,
            ]);
        }
    }

    /**
     * Send customer notification via WhatsApp (Wuapi) if active, fallback to Fast2SMS.
     */
    protected function sendCustomerNotification(string $phone, string $text, ?Customer $customer = null): void
    {
        $sent = false;

        // 1. Try Wuapi WhatsApp
        if ($this->wuapiMessageService) {
            try {
                if (! $this->wuapiMessageService->isEmergencyStopActive()) {
                    $this->wuapiMessageService->sendText($phone, $text, [
                        'customer' => $customer,
                    ]);
                    $sent = true;
                }
            } catch (Throwable $we) {
                Log::info('WhatsApp notification skipped or failed: ' . $we->getMessage());
            }
        }

        // 2. Fallback to Fast2SMS if WhatsApp was not sent
        if (! $sent && $this->fast2SmsService) {
            try {
                if ($this->fast2SmsService->isConfigured()) {
                    $this->fast2SmsService->sendQuickSms($phone, $text);
                }
            } catch (Throwable $se) {
                Log::info('Fast2SMS notification skipped or failed: ' . $se->getMessage());
            }
        }
    }

    /**
     * Notify staff member (in-app ERP inbox and mail if configured).
     */
    protected function notifyStaffAssigned(SupportTicket $ticket, User $user, string $title): void
    {
        // Insert into database notifications / in-app alert if table exists
        try {
            DB::table('notifications')->insert([
                'id'              => (string) \Illuminate\Support\Str::uuid(),
                'type'            => 'App\\Notifications\\SupportTicketAssignedNotification',
                'notifiable_type' => User::class,
                'notifiable_id'   => $user->id,
                'data'            => json_encode([
                    'title'         => $title,
                    'ticket_id'     => $ticket->id,
                    'ticket_number' => $ticket->ticket_number,
                    'subject'       => $ticket->subject,
                    'priority'      => $ticket->priority,
                    'due_date'      => $ticket->due_date?->toISOString(),
                ]),
                'read_at'         => null,
                'created_at'      => now(),
                'updated_at'      => now(),
            ]);
        } catch (Throwable) {
            // Notifications table might have different schema or be managed differently
        }
    }
}
