<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Setting;
use App\Models\User;
use App\Models\WhatsAppAccount;
use App\Models\WhatsAppMessage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class WuapiIntegrationTest extends TestCase
{
    use RefreshDatabase;
    use InteractsWithPermissions;

    protected User $adminUser;
    protected Company $company;

    protected function setUp(): void
    {
        parent::setUp();

        $this->company = Company::create([
            'name'   => 'NixaERP Demo Corp',
            'code'   => 'NXA-01',
            'email'  => 'info@nixaerp.test',
            'active' => true,
        ]);

        $this->adminUser = User::factory()->create([
            'company_id' => $this->company->id,
        ]);

        $this->actingAsWithPermissions($this->adminUser, [
            'whatsapp.view',
            'whatsapp.manage_settings',
            'whatsapp.send_invoice',
            'whatsapp.send_ledger',
            'whatsapp.send_receipt',
            'whatsapp.send_reminder',
            'customers.manage',
        ]);
    }

    public function test_settings_endpoint_masks_credentials(): void
    {
        $plainKey = 'wu_live_1234567890abcdef1234567890';
        $encryptedKey = Crypt::encryptString($plainKey);

        Setting::updateOrCreate(
            ['key' => 'whatsapp_wuapi_api_key'],
            ['value' => $encryptedKey, 'group' => 'whatsapp', 'is_secret' => true]
        );

        $response = $this->getJson('/api/whatsapp/settings');

        $response->assertOk();
        $response->assertJson([
            'success' => true,
            'settings' => [
                'is_configured' => true,
            ],
        ]);

        $masked = $response->json('settings.api_key_masked');
        $this->assertNotEmpty($masked);
        $this->assertStringContainsString('•', $masked);
        $this->assertStringNotContainsString($plainKey, $masked);
    }

    public function test_save_settings_encrypts_api_key_at_rest(): void
    {
        $newApiKey = 'wu_live_testkey_998877665544332211';

        $response = $this->postJson('/api/whatsapp/settings', [
            'api_key'             => $newApiKey,
            'emergency_stop'      => false,
            'auto_send_invoices'  => true,
            'auto_send_reminders' => true,
            'reminder_min_amount' => 500,
        ]);

        $response->assertOk();

        $storedSetting = Setting::where('key', 'whatsapp_wuapi_api_key')->first();
        $this->assertNotNull($storedSetting);
        $this->assertNotEquals($newApiKey, $storedSetting->value); // Must NOT be plaintext
        $this->assertEquals($newApiKey, Crypt::decryptString($storedSetting->value));
    }

    public function test_verify_connection_endpoint(): void
    {
        Http::fake([
            'https://api.wuapi.dev/v1/me' => Http::response([
                'id'    => 'usr_123',
                'email' => 'admin@wuapi.dev',
                'name'  => 'Business Team',
            ], 200),
        ]);

        $response = $this->postJson('/api/whatsapp/verify-connection', [
            'api_key' => 'wu_live_valid_test_key',
        ]);

        $response->assertOk();
        $response->assertJson([
            'success' => true,
            'message' => 'Wuapi connection verified successfully!',
        ]);
    }

    public function test_webhook_rejects_unauthorized_requests(): void
    {
        $response = $this->postJson('/api/webhooks/wuapi', [
            'event' => 'message.delivered',
            'data'  => ['id' => 'msg_123'],
        ]);

        $response->assertStatus(401);
    }

    public function test_webhook_verifies_signature_and_processes_opt_out(): void
    {
        $secret = 'whsec_test_secret_abc123xyz456';
        Setting::updateOrCreate(
            ['key' => 'whatsapp_wuapi_webhook_secret'],
            ['value' => Crypt::encryptString($secret), 'group' => 'whatsapp']
        );

        $customer = Customer::create([
            'company_id'               => $this->company->id,
            'name'                     => 'Rohan Sharma',
            'phone'                    => '9876543210',
            'whatsapp_number'          => '919876543210',
            'whatsapp_consent_status'  => 'opted_in',
        ]);

        $payload = [
            'id'    => 'wh_event_' . uniqid(),
            'event' => 'message.received',
            'data'  => [
                'from' => '919876543210',
                'text' => 'STOP',
            ],
        ];

        $rawBody = json_encode($payload);
        $timestamp = time();
        $signature = hash_hmac('sha256', "{$timestamp}.{$rawBody}", $secret);

        $response = $this->call(
            'POST',
            '/api/webhooks/wuapi',
            [],
            [],
            [],
            [
                'HTTP_Wuapi-Signature' => "t={$timestamp},v1={$signature}",
                'CONTENT_TYPE'         => 'application/json',
            ],
            $rawBody
        );

        $response->assertOk();

        $customer->refresh();
        $this->assertEquals('opted_out', $customer->whatsapp_consent_status);
        $this->assertNotNull($customer->whatsapp_opt_out_at);
    }

    public function test_send_invoice_generates_pdf_and_dispatches(): void
    {
        Http::fake([
            'https://api.wuapi.dev/v1/uploads' => Http::response([
                'id'       => 'upl_test_999',
                'filename' => 'Invoice-INV-TEST.pdf',
            ], 200),
            'https://api.wuapi.dev/v1/messages' => Http::response([
                'id'     => 'msg_wuapi_777',
                'status' => 'queued',
            ], 200),
        ]);

        $customer = Customer::create([
            'company_id'              => $this->company->id,
            'name'                    => 'Karan Patel',
            'phone'                   => '9876543211',
            'whatsapp_number'         => '919876543211',
            'whatsapp_consent_status' => 'opted_in',
        ]);

        WhatsAppAccount::create([
            'company_id' => $this->company->id,
            'account_id' => 'acc_test_1',
            'name'       => 'Default Account',
            'status'     => 'ready',
            'is_active'  => true,
            'is_default' => true,
        ]);

        Setting::updateOrCreate(
            ['key' => 'whatsapp_wuapi_api_key'],
            ['value' => Crypt::encryptString('wu_live_fake_key_123'), 'group' => 'whatsapp']
        );

        $invoice = Invoice::create([
            'company_id'    => $this->company->id,
            'invoice_no'    => 'INV-202611-0001',
            'customer_id'   => $customer->id,
            'customer_name' => $customer->name,
            'total_amount'  => 15000.00,
            'status'        => 'unpaid',
            'invoice_date'  => '2026-11-28',
            'due_date'      => '2026-12-05',
        ]);

        $response = $this->postJson("/api/whatsapp/invoices/{$invoice->id}/send");

        $response->assertOk();
        $response->assertJson([
            'success' => true,
        ]);

        $this->assertDatabaseHas('whatsapp_messages', [
            'category'       => 'invoice',
            'reference_type' => 'invoice',
            'reference_id'   => $invoice->id,
            'status'         => 'sent',
        ]);
    }

    public function test_customer_due_reminder_dispatches_successfully(): void
    {
        Http::fake([
            'https://api.wuapi.dev/v1/messages' => Http::response([
                'id'     => 'msg_wuapi_reminder_123',
                'status' => 'queued',
            ], 200),
        ]);

        $customer = Customer::create([
            'company_id'              => $this->company->id,
            'name'                    => 'Sunil Verma',
            'phone'                   => '9876543212',
            'whatsapp_number'         => '919876543212',
            'whatsapp_consent_status' => 'opted_in',
            'outstanding_amount'      => 45000.00,
        ]);

        WhatsAppAccount::create([
            'company_id' => $this->company->id,
            'account_id' => 'acc_test_2',
            'name'       => 'Default Account',
            'status'     => 'ready',
            'is_active'  => true,
            'is_default' => true,
        ]);

        Setting::updateOrCreate(
            ['key' => 'whatsapp_wuapi_api_key'],
            ['value' => Crypt::encryptString('wu_live_fake_key_123'), 'group' => 'whatsapp']
        );

        $response = $this->postJson("/api/whatsapp/customers/{$customer->id}/send-reminder");

        $response->assertOk();
        $response->assertJson([
            'success' => true,
        ]);

        $this->assertDatabaseHas('whatsapp_messages', [
            'category'       => 'reminder',
            'customer_id'    => $customer->id,
            'status'         => 'sent',
        ]);
    }

    public function test_customer_consent_update_endpoint(): void
    {
        $customer = Customer::create([
            'company_id'              => $this->company->id,
            'name'                    => 'Meera Sen',
            'phone'                   => '9876543213',
            'whatsapp_consent_status' => 'unconfirmed',
        ]);

        $response = $this->postJson("/api/whatsapp/customers/{$customer->id}/consent", [
            'whatsapp_consent_status' => 'opted_in',
            'whatsapp_number'         => '919876543213',
            'whatsapp_preferred_language' => 'hi',
        ]);

        $response->assertOk();
        $response->assertJson([
            'success' => true,
        ]);

        $customer->refresh();
        $this->assertEquals('opted_in', $customer->whatsapp_consent_status);
        $this->assertEquals('919876543213', $customer->whatsapp_number);
        $this->assertEquals('hi', $customer->whatsapp_preferred_language);
        $this->assertNotNull($customer->whatsapp_consent_at);
    }

    public function test_webhook_handles_contact_picture_updated_event(): void
    {
        $secret = 'whsec_test_secret_abc123xyz456';
        Setting::updateOrCreate(
            ['key' => 'whatsapp_wuapi_webhook_secret'],
            ['value' => Crypt::encryptString($secret), 'group' => 'whatsapp']
        );

        $payload = [
            'id'    => 'wh_pic_' . uniqid(),
            'event' => 'contact.picture_updated',
            'data'  => [
                'phone'      => '919876543210',
                'pictureUrl' => 'https://pps.whatsapp.net/v/t61.24694-24/test.jpg',
            ],
        ];

        $rawBody = json_encode($payload);
        $timestamp = time();
        $signature = hash_hmac('sha256', "{$timestamp}.{$rawBody}", $secret);

        $response = $this->call(
            'POST',
            '/api/webhooks/wuapi',
            [],
            [],
            [],
            [
                'HTTP_Wuapi-Signature' => "t={$timestamp},v1={$signature}",
                'CONTENT_TYPE'         => 'application/json',
            ],
            $rawBody
        );

        $response->assertOk();
        $response->assertJson(['success' => true]);
    }

    public function test_webhook_handles_story_received_event(): void
    {
        $secret = 'whsec_test_secret_abc123xyz456';
        Setting::updateOrCreate(
            ['key' => 'whatsapp_wuapi_webhook_secret'],
            ['value' => Crypt::encryptString($secret), 'group' => 'whatsapp']
        );

        $payload = [
            'id'    => 'wh_story_' . uniqid(),
            'event' => 'story.received',
            'data'  => [
                'from' => '919876543210@s.whatsapp.net',
                'type' => 'image',
            ],
        ];

        $rawBody = json_encode($payload);
        $timestamp = time();
        $signature = hash_hmac('sha256', "{$timestamp}.{$rawBody}", $secret);

        $response = $this->call(
            'POST',
            '/api/webhooks/wuapi',
            [],
            [],
            [],
            [
                'HTTP_Wuapi-Signature' => "t={$timestamp},v1={$signature}",
                'CONTENT_TYPE'         => 'application/json',
            ],
            $rawBody
        );

        $response->assertOk();
        $response->assertJson(['success' => true]);
    }

    public function test_save_settings_clears_credentials_when_requested(): void
    {
        Setting::updateOrCreate(
            ['key' => 'whatsapp_wuapi_api_key'],
            ['value' => Crypt::encryptString('wu_live_some_secret'), 'group' => 'whatsapp', 'is_secret' => true]
        );
        Setting::updateOrCreate(
            ['key' => 'whatsapp_wuapi_webhook_secret'],
            ['value' => Crypt::encryptString('whsec_some_secret'), 'group' => 'whatsapp', 'is_secret' => true]
        );

        $response = $this->postJson('/api/whatsapp/settings', [
            'clear_credentials' => true,
        ]);

        $response->assertOk();
        $this->assertNull(Setting::where('key', 'whatsapp_wuapi_api_key')->first());
        $this->assertNull(Setting::where('key', 'whatsapp_wuapi_webhook_secret')->first());
    }

    public function test_send_customer_ledger_statement_with_payments_succeeds(): void
    {
        Http::fake([
            'https://api.wuapi.dev/v1/uploads' => Http::response([
                'data' => [
                    'id'       => 'upl_ledger_123',
                    'filename' => 'Statement.pdf',
                ],
            ], 200),
            'https://api.wuapi.dev/v1/messages' => Http::response([
                'data' => [
                    'id'     => 'msg_wuapi_ledger_888',
                    'status' => 'queued',
                ],
            ], 200),
        ]);

        $customer = Customer::create([
            'company_id'              => $this->company->id,
            'name'                    => 'Vikas Gupta',
            'phone'                   => '9876543219',
            'whatsapp_number'         => '919876543219',
            'whatsapp_consent_status' => 'opted_in',
            'opening_balance'         => 1000.00,
            'outstanding_amount'      => 6000.00,
        ]);

        WhatsAppAccount::create([
            'company_id' => $this->company->id,
            'account_id' => 'acc_test_ldg',
            'name'       => 'Default Account',
            'status'     => 'ready',
            'is_active'  => true,
            'is_default' => true,
        ]);

        Setting::updateOrCreate(
            ['key' => 'whatsapp_wuapi_api_key'],
            ['value' => Crypt::encryptString('wu_live_fake_key_ldg'), 'group' => 'whatsapp']
        );

        Invoice::create([
            'company_id'    => $this->company->id,
            'invoice_no'    => 'INV-202611-0099',
            'customer_id'   => $customer->id,
            'customer_name' => $customer->name,
            'total_amount'  => 10000.00,
            'status'        => 'unpaid',
            'invoice_date'  => '2026-11-05',
            'due_date'      => '2026-11-20',
        ]);

        Payment::create([
            'company_id'        => $this->company->id,
            'customer_id'       => $customer->id,
            'payment_direction' => 'inward',
            'payment_method'    => 'bank_transfer',
            'amount'            => 5000.00,
            'transaction_date'  => '2026-11-10',
            'reference_no'      => 'REC-202611-01',
            'status'            => 'completed',
        ]);

        $response = $this->postJson("/api/whatsapp/customers/{$customer->id}/send-ledger", [
            'start_date' => '2026-11-01',
            'end_date'   => '2026-11-30',
        ]);

        $response->assertOk();
        $response->assertJson([
            'success' => true,
        ]);

        $this->assertDatabaseHas('whatsapp_messages', [
            'category'       => 'ledger',
            'reference_type' => 'customer',
            'reference_id'   => $customer->id,
            'message_id'     => 'msg_wuapi_ledger_888',
            'status'         => 'sent',
        ]);
    }

    public function test_save_settings_normalizes_and_clears_multiple_admin_briefing_numbers(): void
    {
        $response = $this->postJson('/api/whatsapp/settings', [
            'auto_admin_summary' => true,
            'admin_numbers'      => '9876543210, +91 98765 43210, 09812345678',
        ]);

        $response->assertOk();
        $response->assertJson([
            'success'            => true,
            'admin_numbers'      => '919876543210, 919812345678',
            'admin_numbers_list' => ['919876543210', '919812345678'],
        ]);

        $getResponse = $this->getJson('/api/whatsapp/settings');
        $getResponse->assertOk();
        $getResponse->assertJson([
            'success'  => true,
            'settings' => [
                'auto_admin_summary' => true,
                'admin_numbers'      => '919876543210, 919812345678',
                'admin_numbers_list' => ['919876543210', '919812345678'],
            ],
        ]);

        // Clearing admin numbers explicitly should empty them without resetting auto_admin_summary
        $clearResponse = $this->postJson('/api/whatsapp/settings', [
            'admin_numbers_list' => [],
        ]);
        $clearResponse->assertOk();
        $clearResponse->assertJson([
            'success'            => true,
            'admin_numbers'      => '',
            'admin_numbers_list' => [],
        ]);

        $afterClear = $this->getJson('/api/whatsapp/settings');
        $afterClear->assertJson([
            'settings' => [
                'auto_admin_summary' => true,
                'admin_numbers'      => '',
                'admin_numbers_list' => [],
            ],
        ]);
    }

    public function test_broadcast_admin_summary_dispatches_to_multiple_numbers(): void
    {
        Http::fake([
            'https://api.wuapi.dev/v1/messages' => Http::response([
                'data' => [
                    'id'     => 'msg_wuapi_admin_101',
                    'status' => 'queued',
                ],
            ], 200),
        ]);

        WhatsAppAccount::create([
            'company_id' => $this->company->id,
            'account_id' => 'acc_test_adm',
            'name'       => 'Default Account',
            'status'     => 'ready',
            'is_active'  => true,
            'is_default' => true,
        ]);

        Setting::updateOrCreate(
            ['key' => 'whatsapp_wuapi_api_key'],
            ['value' => Crypt::encryptString('wu_live_fake_key_adm'), 'group' => 'whatsapp']
        );
        Setting::updateOrCreate(
            ['key' => 'whatsapp_admin_numbers'],
            ['value' => '919876543210, 919812345678', 'group' => 'whatsapp']
        );

        $today = now('Asia/Kolkata')->format('Y-m-d');
        $customer = Customer::create([
            'company_id' => $this->company->id,
            'name'       => 'Briefing Customer',
            'phone'      => '9876500001',
        ]);

        Invoice::create([
            'company_id'    => $this->company->id,
            'invoice_no'    => 'INV-BRIEF-001',
            'customer_id'   => $customer->id,
            'customer_name' => $customer->name,
            'total_amount'  => 25000.00,
            'status'        => 'paid',
            'invoice_date'  => $today,
        ]);

        Payment::create([
            'company_id'        => $this->company->id,
            'customer_id'       => $customer->id,
            'payment_direction' => 'inward',
            'payment_method'    => 'upi',
            'amount'            => 12500.00,
            'transaction_date'  => $today,
            'status'            => 'completed',
        ]);

        $response = $this->postJson('/api/whatsapp/admin-summary/broadcast');

        $response->assertOk();
        $response->assertJson([
            'success' => true,
            'data'    => [
                'status'     => 'completed',
                'dispatched' => 2,
                'failed'     => 0,
                'recipients' => 2,
            ],
        ]);

        $this->assertDatabaseHas('whatsapp_messages', [
            'category'  => 'admin_summary',
            'to_number' => '919876543210',
            'status'    => 'sent',
        ]);
        $this->assertDatabaseHas('whatsapp_messages', [
            'category'  => 'admin_summary',
            'to_number' => '919812345678',
            'status'    => 'sent',
        ]);
    }

    public function test_manual_whatsapp_send_supports_multiple_numbers(): void
    {
        Http::fake([
            'https://api.wuapi.dev/v1/messages' => Http::response([
                'data' => [
                    'id'     => 'msg_wuapi_bulk_202',
                    'status' => 'queued',
                ],
            ], 200),
        ]);

        WhatsAppAccount::create([
            'company_id' => $this->company->id,
            'account_id' => 'acc_test_bulk',
            'name'       => 'Default Account',
            'status'     => 'ready',
            'is_active'  => true,
            'is_default' => true,
        ]);

        Setting::updateOrCreate(
            ['key' => 'whatsapp_wuapi_api_key'],
            ['value' => Crypt::encryptString('wu_live_fake_key_bulk'), 'group' => 'whatsapp']
        );

        $response = $this->postJson('/api/whatsapp/messages/send', [
            'to_numbers' => ['9876543210', '+91 98123 45678', '919876543210'],
            'text'       => 'Urgent dispatch update for all managers.',
        ]);

        $response->assertOk();
        $response->assertJson([
            'success'    => true,
            'dispatched' => 2,
            'failed'     => 0,
            'recipients' => 2,
        ]);

        $this->assertDatabaseHas('whatsapp_messages', [
            'category'  => 'manual',
            'to_number' => '919876543210',
            'status'    => 'sent',
        ]);
        $this->assertDatabaseHas('whatsapp_messages', [
            'category'  => 'manual',
            'to_number' => '919812345678',
            'status'    => 'sent',
        ]);
    }
}
