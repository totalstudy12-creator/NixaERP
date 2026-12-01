<?php

namespace App\Console\Commands;

use App\Services\MaintenanceService;
use Illuminate\Console\Command;

class MaintenanceSyncCommand extends Command
{
    protected $signature = 'system:maintenance:sync';

    protected $description = 'Synchronize scheduled maintenance transitions and send planned maintenance advance notifications';

    public function handle(MaintenanceService $maintenance): int
    {
        $stats = $maintenance->syncScheduledTransitions();
        $this->info(sprintf(
            'Maintenance sync complete: activated=%d, restored=%d, advance_notified=%d',
            $stats['activated'],
            $stats['restored'],
            $stats['advance_notified']
        ));
        return self::SUCCESS;
    }
}
