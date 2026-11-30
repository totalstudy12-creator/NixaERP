<?php

namespace App\Services\Wuapi;

use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Setting;
use App\Models\WhatsAppMessage;
use App\Services\CustomerBalanceService;
use Illuminate\Support\Facades\Log;
use Exception;

class WuapiDueReminderService
{
    public function __construct(
        protected WuapiMessageService $messageService,
        protected CustomerBalanceService $balanceService
    ) {}

    /**
     * Send payment reminder to a specific customer.
     */
    public function sendReminderForCustomer(Customer $customer, bool $isManual = false): ?WhatsAppMessage
    {
        if (!$isManual) {
            $autoReminders = (bool) Setting::where('key', 'whatsapp_auto_send_reminders')->value('value');
            if (!$autoReminders) {
                return null;
            }
        }

        if (!$customer->hasWhatsAppConsent()) {
            if ($isManual) {
                throw new Exception("Customer has opted out of WhatsApp communications.");
            }
            return null;
        }

        $phone = $customer->effective_whats_app_number ?: $customer->phone ?: $customer->contact_no;
        if (empty($phone)) {
            if ($isManual) {
                throw new Exception("Customer does not have a valid mobile/WhatsApp number.");
            }
            return null;
        }

        // Check deduplication window for automatic runs (1 reminder per 3 days)
        if (!$isManual) {
            $recent = WhatsAppMessage::where('customer_id', $customer->id)
                ->where('category', 'reminder')
                ->where('created_at', '>=', now()->subDays(3))
                ->whereIn('status', ['queued', 'sent', 'delivered', 'read'])
                ->exists();
            if ($recent) {
                return null;
            }
        }

        // Calculate accurate outstanding
        $map = CustomerBalanceService::computeOutstandingMap([$customer]);
        $outstanding = isset($map[$customer->id]) && $map[$customer->id] > 0
            ? (float) $map[$customer->id]
            : (float) ($customer->outstanding_amount ?? 0);
        $minThreshold = (float) (Setting::where('key', 'whatsapp_reminder_min_amount')->value('value') ?: 100);

        if ($outstanding < $minThreshold) {
            if ($isManual) {
                throw new Exception("Customer has no significant outstanding balance (INR {$outstanding}).");
            }
            return null;
        }

        $unpaidCount = Invoice::where('customer_id', $customer->id)
            ->whereIn('status', ['unpaid', 'partial', 'overdue'])
            ->count();

        $companyName = Setting::where('key', 'company_name')->value('value') ?? 'NixaERP';
        $formattedAmount = number_format($outstanding, 2);

        $text = "Dear *{$customer->name}*,\n\n"
            . "Greetings from *{$companyName}*.\n\n"
            . "This is a friendly reminder that you have a total outstanding balance of *INR {$formattedAmount}*"
            . ($unpaidCount > 0 ? " across {$unpaidCount} pending invoice(s)" : "") . ".\n\n"
            . "Kindly arrange the settlement at your earliest convenience to ensure uninterrupted supply and services.\n\n"
            . "If you have already processed this payment, kindly share the payment reference or disregard this reminder.\n\n"
            . "Thank you for your valued partnership!\n— *{$companyName}*";

        return $this->messageService->sendText($phone, $text, [
            'customer'       => $customer,
            'company_id'     => $customer->company_id,
            'branch_id'      => $customer->branch_id,
            'category'       => 'reminder',
            'reference_type' => 'customer',
            'reference_id'   => $customer->id,
            'idempotency_key'=> 'wuapi-rem-' . $customer->id . '-' . date('Ymd'),
        ]);
    }

    /**
     * Dispatch daily due reminders in batch for all customers with outstanding balance.
     */
    public function dispatchBatchReminders(?int $companyId = null, ?int $branchId = null): array
    {
        $autoReminders = (bool) Setting::where('key', 'whatsapp_auto_send_reminders')->value('value');
        if (!$autoReminders) {
            return ['status' => 'skipped', 'reason' => 'Auto reminders toggle disabled'];
        }

        $query = Customer::query()
            ->where('whatsapp_consent_status', '!=', 'opted_out')
            ->where(function ($q) {
                $q->whereNotNull('whatsapp_number')
                  ->orWhereNotNull('phone')
                  ->orWhereNotNull('contact_no');
            });

        if ($companyId) {
            $query->where('company_id', $companyId);
        }
        if ($branchId) {
            $query->where('branch_id', $branchId);
        }

        $customers = $query->get();
        $dispatched = 0;
        $skipped = 0;

        foreach ($customers as $customer) {
            try {
                $msg = $this->sendReminderForCustomer($customer, false);
                if ($msg) {
                    $dispatched++;
                } else {
                    $skipped++;
                }
            } catch (\Throwable $e) {
                Log::warning("Batch WhatsApp reminder failed for customer #{$customer->id}: " . $e->getMessage());
                $skipped++;
            }
        }

        return [
            'status'     => 'completed',
            'dispatched' => $dispatched,
            'skipped'    => $skipped,
            'total'      => count($customers),
        ];
    }
}
