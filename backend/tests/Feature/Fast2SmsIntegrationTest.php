<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Setting;
use App\Models\User;
use App\Services\Fast2Sms\Fast2SmsClient;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class Fast2SmsIntegrationTest extends TestCase
{
    use RefreshDatabase;
    use InteractsWithPermissions;

    protected User $adminUser;
    protected \App\Models\Company $company;

    protected function setUp(): void
    {
        parent::setUp();

        $this->company = \App\Models\Company::create([
            'name'   => 'Raptor Demo Corp',
            'code'   => 'RPT-01',
            'email'  => 'info@raptor.test',
            'active' => true,
        ]);

        $this->adminUser = User::factory()->create([
            'company_id' => $this->company->id,
            'email'      => 'admin@example.com',
        ]);

        $this->actingAsWithPermissions($this->adminUser, [
            'sms.view',
            'sms.manage_settings',
            'sms.send',
            'invoices.view',
            'customers.view',
            'settings.view',
            'settings.update',
        ]);
    }

    public function test_settings_endpoint_masks_credentials(): void
    {
        Http::fake([
            Fast2SmsClient::WALLET_URL => Http::response([
                'return' => true,
                'wallet' => 250.75,
            ], 200),
        ]);

        Setting::updateOrCreate(
            ['key' => 'fast2sms_api_key'],
            ['value' => Crypt::encryptString('Fast2SmsSuperSecretApiKey123456789')]
        );

        $response = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/fast2sms/settings');

        $response->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('settings.is_configured', true)
            ->assertJsonPath('settings.wallet_balance', 250.75);

        $masked = $response->json('settings.api_key_masked');
        $this->assertStringContainsString('••••', $masked);
        $this->assertStringNotContainsString('SuperSecret', $masked);
    }

    public function test_save_settings_encrypts_api_key_at_rest(): void
    {
        Http::fake([
            Fast2SmsClient::WALLET_URL => Http::response([
                'return' => true,
                'wallet' => 100.0,
            ], 200),
        ]);

        $response = $this->actingAs($this->adminUser, 'sanctum')
            ->postJson('/api/fast2sms/settings', [
                'api_key'               => 'NEW_VALID_FAST2SMS_KEY_987654321',
                'default_route'         => 'q',
                'sender_id'             => 'RAPTOR',
                'entity_id'             => '1234567890',
                'primary_provider'      => 'fast2sms',
                'auto_send_invoices'    => true,
                'auto_send_receipts'    => true,
                'auto_send_reminders'   => false,
                'auto_low_stock_alerts' => true,
                'admin_mobile_numbers'  => '9876543210',
            ]);

        $response->assertOk()
            ->assertJsonPath('success', true);

        $saved = Setting::where('key', 'fast2sms_api_key')->value('value');
        $this->assertNotEmpty($saved);
        $this->assertNotEquals('NEW_VALID_FAST2SMS_KEY_987654321', $saved);
        $this->assertEquals('NEW_VALID_FAST2SMS_KEY_987654321', Crypt::decryptString($saved));
    }

    public function test_send_test_sms_dispatches_via_client(): void
    {
        Http::fake([
            Fast2SmsClient::API_BASE_URL => Http::response([
                'return'     => true,
                'request_id' => 'req_test_12345',
                'message'    => ['SMS sent successfully.'],
            ], 200),
        ]);

        Setting::updateOrCreate(
            ['key' => 'fast2sms_api_key'],
            ['value' => Crypt::encryptString('VALID_API_KEY_TEST')]
        );

        $response = $this->actingAs($this->adminUser, 'sanctum')
            ->postJson('/api/fast2sms/send-test', [
                'phone'   => '9876543210',
                'route'   => 'q',
                'message' => 'Test message from RaptorERP.',
            ]);

        $response->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('request_id', 'req_test_12345');
    }

    public function test_send_invoice_sms_formats_and_dispatches(): void
    {
        Http::fake([
            Fast2SmsClient::API_BASE_URL => Http::response([
                'return'     => true,
                'request_id' => 'req_inv_8899',
                'message'    => ['SMS sent successfully.'],
            ], 200),
        ]);

        Setting::updateOrCreate(
            ['key' => 'fast2sms_api_key'],
            ['value' => Crypt::encryptString('VALID_API_KEY_TEST')]
        );

        $customer = Customer::create([
            'company_id' => $this->company->id,
            'name'       => 'Rahul Sharma',
            'phone'      => '9876543210',
        ]);

        $invoice = Invoice::create([
            'company_id'    => $this->company->id,
            'invoice_no'    => 'INV-2026-001',
            'customer_id'   => $customer->id,
            'customer_name' => $customer->name,
            'total_amount'  => 5400.00,
            'status'        => 'unpaid',
            'invoice_date'  => '2026-11-28',
            'due_date'      => '2026-12-15',
        ]);

        $response = $this->actingAs($this->adminUser, 'sanctum')
            ->postJson("/api/fast2sms/invoices/{$invoice->id}/send");

        $response->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('request_id', 'req_inv_8899');
    }

    public function test_templates_customization_roundtrip(): void
    {
        $response = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson('/api/fast2sms/templates');

        $response->assertOk()
            ->assertJsonPath('success', true);

        $templates = $response->json('templates');
        $this->assertArrayHasKey('invoice_created', $templates);

        $templates['invoice_created']['body'] = 'Custom text for {customer_name}: Rs.{amount}';

        $updateResponse = $this->actingAs($this->adminUser, 'sanctum')
            ->putJson('/api/fast2sms/templates', [
                'templates' => $templates,
            ]);

        $updateResponse->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('templates.invoice_created.body', 'Custom text for {customer_name}: Rs.{amount}');
    }
}
