<?php

namespace App\Services\Wuapi;

use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Setting;
use App\Models\WhatsAppMessage;
use Exception;

class WuapiAdminSummaryService
{
    public function __construct(protected WuapiMessageService $messageService)
    {
    }

    /**
     * Compile and send daily business KPI digest to admin WhatsApp numbers.
     */
    public function sendDailySummary(bool $isManual = false): array
    {
        if (!$isManual) {
            $enabled = (bool) Setting::where('key', 'whatsapp_auto_admin_summary')->value('value');
            if (!$enabled) {
                return ['status' => 'skipped', 'reason' => 'Auto admin summary toggle disabled'];
            }
        }

        $adminNumbersStr = Setting::where('key', 'whatsapp_admin_numbers')->value('value');
        if (empty($adminNumbersStr)) {
            if ($isManual) {
                throw new Exception("No admin WhatsApp numbers configured. Please add them in Settings.");
            }
            return ['status' => 'skipped', 'reason' => 'No admin numbers configured'];
        }

        $numbers = array_filter(array_map('trim', explode(',', $adminNumbersStr)));
        if (empty($numbers)) {
            return ['status' => 'skipped', 'reason' => 'No valid phone numbers'];
        }

        $companyName = Setting::where('key', 'company_name')->value('value') ?? 'NixaERP Enterprise';
        $today = now()->format('Y-m-d');

        // Today's Sales
        $todayInvoices = Invoice::whereDate('invoice_date', $today)
            ->whereNotIn('status', ['draft', 'cancelled'])
            ->get();
        $salesCount = $todayInvoices->count();
        $salesTotal = (float) $todayInvoices->sum('total_amount');

        // Today's Collections
        $collectionsTotal = (float) Payment::whereDate('payment_date', $today)
            ->where('payment_direction', 'inward')
            ->sum('amount');

        // WhatsApp stats today
        $waSent = WhatsAppMessage::whereDate('created_at', $today)->whereIn('status', ['sent', 'delivered', 'read'])->count();
        $waFailed = WhatsAppMessage::whereDate('created_at', $today)->where('status', 'failed')->count();

        $text = "*{$companyName} — Daily Business Briefing*\n"
            . "Date: *" . now()->format('d M Y, h:i A') . "*\n\n"
            . "• *Today's Invoices:* {$salesCount} bills (INR " . number_format($salesTotal, 2) . ")\n"
            . "• *Today's Collections:* INR " . number_format($collectionsTotal, 2) . "\n"
            . "• *WhatsApp Alerts Sent:* {$waSent}" . ($waFailed > 0 ? " ({$waFailed} failed)" : "") . "\n\n"
            . "Have a productive business day!\n— Automated by *NixaERP*";

        $dispatched = 0;
        foreach ($numbers as $num) {
            try {
                $this->messageService->sendText($num, $text, [
                    'category'       => 'admin_summary',
                    'idempotency_key'=> 'wuapi-adm-' . md5($num . $today . ($isManual ? time() : '')),
                ]);
                $dispatched++;
            } catch (\Throwable $e) {
                // Log and continue to other numbers
            }
        }

        return [
            'status'     => 'completed',
            'dispatched' => $dispatched,
            'recipients' => count($numbers),
        ];
    }
}
