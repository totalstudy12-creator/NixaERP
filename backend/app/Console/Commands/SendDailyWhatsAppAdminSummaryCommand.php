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

        $this->info("Briefing completed: Dispatched {$result['dispatched']} messages.");
        return Command::SUCCESS;
    }
}
