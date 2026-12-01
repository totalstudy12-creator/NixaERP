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
     *
     * @param string|array<int, string>|null $overrideNumbers
     * @return array<string, mixed>
     */
    public function sendDailySummary(bool $isManual = false, string|array|null $overrideNumbers = null): array
    {
        if (!$isManual) {
            $enabled = (bool) Setting::where('key', 'whatsapp_auto_admin_summary')->value('value');
            if (!$enabled) {
                return [
                    'status'     => 'skipped',
                    'reason'     => 'Auto admin summary toggle disabled',
                    'dispatched' => 0,
                    'failed'     => 0,
                    'recipients' => 0,
                    'results'    => [],
                ];
            }
        }

        $numbersSource = $overrideNumbers ?? Setting::where('key', 'whatsapp_admin_numbers')->value('value');
        $numbers = $this->messageService->parseAndNormalizeNumbers($numbersSource);

        if (empty($numbers)) {
            if ($isManual) {
                throw new Exception("No valid admin WhatsApp numbers configured. Please add at least one phone number in Settings.");
            }
            return [
                'status'     => 'skipped',
                'reason'     => 'No valid admin phone numbers configured',
                'dispatched' => 0,
                'failed'     => 0,
                'recipients' => 0,
                'results'    => [],
            ];
        }

        $companyName = Setting::where('key', 'company_name')->value('value') ?? 'NixaERP Enterprise';
        $istNow = now('Asia/Kolkata');
        $today = $istNow->format('Y-m-d');

        // Today's Sales
        $todayInvoices = Invoice::whereDate('invoice_date', $today)
            ->whereNotIn('status', ['draft', 'cancelled'])
            ->get();
        $salesCount = $todayInvoices->count();
        $salesTotal = (float) $todayInvoices->sum('total_amount');

        // Today's Collections (real DB column in payments table is transaction_date)
        $collectionsTotal = (float) Payment::where('payment_direction', 'inward')
            ->whereNotIn('status', ['cancelled', 'failed'])
            ->where(function ($q) use ($today) {
                $q->whereDate('transaction_date', $today)
                    ->orWhere(function ($q2) use ($today) {
                        $q2->whereNull('transaction_date')
                            ->whereDate('created_at', $today);
                    });
            })
            ->sum('amount');

        // WhatsApp stats today
        $waSent = WhatsAppMessage::whereDate('created_at', $today)->whereIn('status', ['sent', 'delivered', 'read'])->count();
        $waFailed = WhatsAppMessage::whereDate('created_at', $today)->where('status', 'failed')->count();

        $text = "*{$companyName} — Daily Business Briefing*\n"
            . "Date: *" . $istNow->format('d M Y, h:i A') . " IST*\n\n"
            . "• *Today's Invoices:* {$salesCount} bills (INR " . number_format($salesTotal, 2) . ")\n"
            . "• *Today's Collections:* INR " . number_format($collectionsTotal, 2) . "\n"
            . "• *WhatsApp Alerts Sent:* {$waSent}" . ($waFailed > 0 ? " ({$waFailed} failed)" : "") . "\n\n"
            . "Have a productive business day!\n— Automated by *NixaERP*";

        $bulk = $this->messageService->sendBulkText(
            $numbers,
            $text,
            ['category' => 'admin_summary'],
            fn (string $num) => 'wuapi-adm-' . md5($num . $today . ($isManual ? microtime(true) . random_int(1000, 9999) : ''))
        );

        return [
            'status'     => $bulk['dispatched'] > 0 ? 'completed' : 'failed',
            'dispatched' => $bulk['dispatched'],
            'failed'     => $bulk['failed'],
            'recipients' => $bulk['recipients'],
            'results'    => array_map(fn (array $r) => [
                'phone'      => $r['phone'],
                'status'     => $r['status'],
                'message_id' => $r['message_id'] ?? null,
                'error'      => $r['error'] ?? null,
            ], $bulk['results']),
        ];
    }
}
