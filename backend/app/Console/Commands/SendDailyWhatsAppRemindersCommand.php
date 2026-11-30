<?php

namespace App\Console\Commands;

use App\Services\Wuapi\WuapiDueReminderService;
use Illuminate\Console\Command;

class SendDailyWhatsAppRemindersCommand extends Command
{
    protected $signature = 'whatsapp:send-reminders {--company= : Company ID} {--branch= : Branch ID}';
    protected $description = 'Dispatch daily outstanding payment reminders to eligible customers via WhatsApp';

    public function handle(WuapiDueReminderService $reminderService): int
    {
        $this->info("Initiating daily WhatsApp payment reminders dispatch...");
        $companyId = $this->option('company') ? (int) $this->option('company') : null;
        $branchId = $this->option('branch') ? (int) $this->option('branch') : null;

        $result = $reminderService->dispatchBatchReminders($companyId, $branchId);

        $this->info("Reminders process finished: Dispatched {$result['dispatched']} | Skipped {$result['skipped']}");
        return Command::SUCCESS;
    }
}
