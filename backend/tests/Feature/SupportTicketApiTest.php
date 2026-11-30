<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Customer;
use App\Models\SupportTicket;
use App\Models\SupportTicketAttachment;
use App\Models\SupportTicketMessage;
use App\Models\User;
use App\Models\WhatsAppAccount;
use App\Models\WhatsAppMessage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class SupportTicketApiTest extends TestCase
{
    use RefreshDatabase;
    use InteractsWithPermissions;

    protected Company $companyA;
    protected Company $companyB;
    protected User $adminUser;
    protected User $staffUser;
    protected User $restrictedUser;
    protected Customer $customerA;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('local');

        $this->companyA = Company::create([
            'name'   => 'Alpha Tech Corp',
            'code'   => 'ALPHA-01',
            'email'  => 'contact@alpha.test',
            'active' => true,
        ]);

        $this->companyB = Company::create([
            'name'   => 'Beta Retail Ltd',
            'code'   => 'BETA-02',
            'email'  => 'contact@beta.test',
            'active' => true,
        ]);

        $this->customerA = Customer::create([
            'company_id'     => $this->companyA->id,
            'name'           => 'Acme Solutions',
            'phone'          => '9876543210',
            'email'          => 'billing@acme.test',
            'contact_person' => 'Rajesh Sharma',
        ]);

        $this->adminUser = User::factory()->create([
            'company_id' => $this->companyA->id,
            'email'      => 'admin@alpha.test',
            'name'       => 'Admin User',
        ]);

        $this->staffUser = User::factory()->create([
            'company_id' => $this->companyA->id,
            'email'      => 'staff@alpha.test',
            'name'       => 'Support Staff',
        ]);

        $this->restrictedUser = User::factory()->create([
            'company_id' => $this->companyA->id,
            'email'      => 'restricted@alpha.test',
            'name'       => 'Restricted Agent',
        ]);
    }

    public function test_unauthenticated_request_is_rejected(): void
    {
        $response = $this->getJson('/api/support-tickets');
        $response->assertStatus(401);
    }

    public function test_user_without_permission_cannot_access_tickets(): void
    {
        $this->actingAsWithPermissions($this->restrictedUser, []);

        $response = $this->getJson('/api/support-tickets');
        $response->assertStatus(403);
    }

    public function test_authorized_user_can_create_ticket_with_atomic_number_and_sla(): void
    {
        $this->actingAsWithPermissions($this->staffUser, [
            'support_tickets.view',
            'support_tickets.create',
        ]);

        $payload = [
            'subject'        => 'POS Printer not responding to print commands',
            'description'    => 'Thermal printer stops responding after 3 consecutive receipts.',
            'category'       => 'technical',
            'priority'       => 'urgent',
            'customer_id'    => $this->customerA->id,
            'contact_person' => 'Rajesh Sharma',
            'phone'          => '9876543210',
            'email'          => 'billing@acme.test',
        ];

        $response = $this->postJson('/api/support-tickets', $payload);

        $response->assertStatus(201)
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.subject', 'POS Printer not responding to print commands')
            ->assertJsonPath('data.priority', 'urgent')
            ->assertJsonPath('data.status', 'new');

        $ticket = SupportTicket::first();
        $this->assertNotNull($ticket);
        $this->assertStringStartsWith('TCK-', $ticket->ticket_number);
        $this->assertNotNull($ticket->sla_response_due_at);
        $this->assertNotNull($ticket->sla_resolution_due_at);

        // Urgent SLA resolution is ~4 hours from creation
        $diffHours = $ticket->created_at->diffInHours($ticket->sla_resolution_due_at);
        $this->assertEquals(4, $diffHours);
    }

    public function test_ticket_listing_and_kpi_dashboard_stats(): void
    {
        $this->actingAsWithPermissions($this->staffUser, [
            'support_tickets.view',
            'support_tickets.view_all',
            'support_tickets.create',
        ]);

        // Create 2 tickets
        SupportTicket::create([
            'ticket_number' => 'TCK-202611-0001',
            'company_id'    => $this->companyA->id,
            'subject'       => 'First Ticket',
            'description'   => 'Description 1',
            'status'        => 'new',
            'priority'      => 'high',
            'created_by'    => $this->staffUser->id,
        ]);

        SupportTicket::create([
            'ticket_number' => 'TCK-202611-0002',
            'company_id'    => $this->companyA->id,
            'subject'       => 'Second Ticket',
            'description'   => 'Description 2',
            'status'        => 'resolved',
            'priority'      => 'low',
            'created_by'    => $this->staffUser->id,
        ]);

        $response = $this->getJson('/api/support-tickets');

        $response->assertStatus(200)
            ->assertJsonPath('success', true)
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('stats.total', 2)
            ->assertJsonPath('stats.new', 1)
            ->assertJsonPath('stats.resolved', 1);
    }

    public function test_state_machine_transition_validation(): void
    {
        $this->actingAsWithPermissions($this->staffUser, [
            'support_tickets.view',
            'support_tickets.change_status',
            'support_tickets.resolve',
            'support_tickets.close',
            'support_tickets.reopen',
        ]);

        $ticket = SupportTicket::create([
            'ticket_number' => 'TCK-202611-0010',
            'company_id'    => $this->companyA->id,
            'subject'       => 'Test Transitions',
            'description'   => 'Testing finite state machine',
            'status'        => 'new',
            'created_by'    => $this->staffUser->id,
        ]);

        // Transition: new -> open
        $res1 = $this->postJson("/api/support-tickets/{$ticket->id}/status", [
            'status' => 'open',
        ]);
        $res1->assertStatus(200)->assertJsonPath('data.status', 'open');

        // Transition: open -> in_progress
        $res2 = $this->postJson("/api/support-tickets/{$ticket->id}/status", [
            'status' => 'in_progress',
        ]);
        $res2->assertStatus(200)->assertJsonPath('data.status', 'in_progress');

        // Transition: in_progress -> resolved
        $res3 = $this->postJson("/api/support-tickets/{$ticket->id}/resolve", [
            'resolution_notes' => 'Fixed printer USB driver configuration.',
        ]);
        $res3->assertStatus(200)->assertJsonPath('data.status', 'resolved');

        // Transition: resolved -> closed
        $res4 = $this->postJson("/api/support-tickets/{$ticket->id}/close", [
            'closing_notes' => 'Customer confirmed printer is operational.',
        ]);
        $res4->assertStatus(200)->assertJsonPath('data.status', 'closed');

        // Invalid transition: closed -> in_progress directly (must reopen to open first)
        $res5 = $this->postJson("/api/support-tickets/{$ticket->id}/status", [
            'status' => 'in_progress',
        ]);
        $res5->assertStatus(400);

        // Valid transition: closed -> open (Reopen)
        $res6 = $this->postJson("/api/support-tickets/{$ticket->id}/reopen", [
            'reason' => 'Customer reported recurrence of error.',
        ]);
        $res6->assertStatus(200)->assertJsonPath('data.status', 'open');
    }

    public function test_internal_notes_are_strictly_hidden_from_unauthorized_users(): void
    {
        $ticket = SupportTicket::create([
            'ticket_number' => 'TCK-202611-0020',
            'company_id'    => $this->companyA->id,
            'subject'       => 'Security barrier test',
            'description'   => 'Confidential note testing',
            'status'        => 'open',
            'created_by'    => $this->staffUser->id,
        ]);

        // Add public reply
        SupportTicketMessage::create([
            'ticket_id'    => $ticket->id,
            'user_id'      => $this->staffUser->id,
            'author_type'  => 'staff',
            'author_name'  => $this->staffUser->name,
            'type'         => 'public_reply',
            'message'      => 'Public response for customer.',
        ]);

        // Add confidential internal note
        SupportTicketMessage::create([
            'ticket_id'    => $ticket->id,
            'user_id'      => $this->staffUser->id,
            'author_type'  => 'staff',
            'author_name'  => $this->staffUser->name,
            'type'         => 'internal_note',
            'message'      => 'CONFIDENTIAL: Customer account has unpaid invoices.',
        ]);

        // Case 1: User WITHOUT view_internal_notes permission
        $this->actingAsWithPermissions($this->restrictedUser, [
            'support_tickets.view',
            'support_tickets.view_all',
        ]);

        $resWithout = $this->getJson("/api/support-tickets/{$ticket->id}");
        $resWithout->assertStatus(200);

        $messagesWithout = $resWithout->json('data.messages');
        $this->assertCount(1, $messagesWithout);
        $this->assertEquals('public_reply', $messagesWithout[0]['type']);

        // Case 2: User WITH view_internal_notes permission
        $this->actingAsWithPermissions($this->staffUser, [
            'support_tickets.view',
            'support_tickets.view_all',
            'support_tickets.view_internal_notes',
        ]);

        $resWith = $this->getJson("/api/support-tickets/{$ticket->id}");
        $resWith->assertStatus(200);

        $messagesWith = $resWith->json('data.messages');
        $this->assertCount(2, $messagesWith);
        $this->assertContains('CONFIDENTIAL: Customer account has unpaid invoices.', array_column($messagesWith, 'message'));
    }

    public function test_protected_attachment_upload_and_download(): void
    {
        $this->actingAsWithPermissions($this->staffUser, [
            'support_tickets.view',
            'support_tickets.view_all',
            'support_tickets.manage_attachments',
            'support_tickets.download_attachments',
        ]);

        $ticket = SupportTicket::create([
            'ticket_number' => 'TCK-202611-0030',
            'company_id'    => $this->companyA->id,
            'subject'       => 'Attachment test',
            'description'   => 'Attachment upload test',
            'status'        => 'open',
            'created_by'    => $this->staffUser->id,
        ]);

        $file = UploadedFile::fake()->create('error_log.pdf', 250, 'application/pdf');

        $uploadRes = $this->postJson("/api/support-tickets/{$ticket->id}/attachments", [
            'file' => $file,
        ]);

        $uploadRes->assertStatus(201)
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.original_name', 'error_log.pdf');

        $attachmentId = $uploadRes->json('data.id');

        // Download attachment
        $downloadRes = $this->get("/api/support-tickets/attachments/{$attachmentId}/download");
        $downloadRes->assertStatus(200);
        $this->assertEquals('application/pdf', $downloadRes->headers->get('Content-Type'));
    }

    public function test_multi_tenant_isolation_prevents_cross_company_access(): void
    {
        // Ticket belongs to Company B
        $ticketB = SupportTicket::create([
            'ticket_number' => 'TCK-202611-0099',
            'company_id'    => $this->companyB->id,
            'subject'       => 'Beta Private Ticket',
            'description'   => 'Strict company B data',
            'status'        => 'open',
        ]);

        // User belongs to Company A
        $this->actingAsWithPermissions($this->staffUser, [
            'support_tickets.view',
            'support_tickets.view_all',
        ]);

        $res = $this->getJson("/api/support-tickets/{$ticketB->id}");
        $res->assertStatus(403);
    }

    public function test_convert_whatsapp_message_to_support_ticket(): void
    {
        $this->actingAsWithPermissions($this->staffUser, [
            'support_tickets.view',
            'support_tickets.create',
        ]);

        $waAccount = WhatsAppAccount::create([
            'company_id'   => $this->companyA->id,
            'account_id'   => 'act_raptor_test_01',
            'name'         => 'Support Desk Line',
            'phone'        => '919876543210',
            'status'       => 'connected',
        ]);

        $waMsg = WhatsAppMessage::create([
            'whatsapp_account_id' => $waAccount->id,
            'customer_id'         => $this->customerA->id,
            'direction'           => 'inbound',
            'from_number'         => '919876543210',
            'to_number'           => '919876543210',
            'body'                => 'Hi, our invoice #INV-2026-004 has an incorrect GST rate for item #3.',
            'status'              => 'received',
            'message_type'        => 'text',
        ]);

        $response = $this->postJson('/api/support-tickets/convert-whatsapp', [
            'whatsapp_message_id' => $waMsg->id,
            'subject'             => 'Invoice GST discrepancy on #INV-2026-004',
            'category'            => 'billing',
            'priority'            => 'high',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.source', 'whatsapp')
            ->assertJsonPath('data.source_reference', (string) $waMsg->id)
            ->assertJsonPath('data.priority', 'high');

        $this->assertDatabaseHas('support_tickets', [
            'source'           => 'whatsapp',
            'source_reference' => (string) $waMsg->id,
            'customer_id'      => $this->customerA->id,
        ]);
    }
}
