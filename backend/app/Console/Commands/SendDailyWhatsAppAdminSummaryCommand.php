<?php

namespace App\Console\Commands;

use App\Services\Wuapi\WuapiAdminSummaryService;
use Illuminate\Console\Command;

class SendDailyWhatsAppAdminSummaryCommand extends Command
{
    protected $signature = 'whatsapp:send-admin-summary';
    protected $description = 'Dispatch daily business executive summary to configured admin WhatsApp numbers';

    public function handle(WuapiAdminSummaryService $summaryService): int
    {
        $this->info("Sending daily admin WhatsApp business briefing...");
        $result = $summaryService->sendDailySummary(false);

        if (($result['status'] ?? '') === 'skipped') {
            $this->info("Briefing skipped: " . ($result['reason'] ?? 'Not enabled'));
            return Command::SUCCESS;
        }

        $dispatched = (int) ($result['dispatched'] ?? 0);
        $failed = (int) ($result['failed'] ?? 0);
        $this->info("Briefing completed: Dispatched {$dispatched} message(s)" . ($failed > 0 ? " ({$failed} failed)" : "") . ".");
        return Command::SUCCESS;
    }
}
