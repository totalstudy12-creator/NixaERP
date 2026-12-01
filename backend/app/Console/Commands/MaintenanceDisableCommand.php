<?php

namespace App\Console\Commands;

use App\Services\MaintenanceService;
use Illuminate\Console\Command;

class MaintenanceDisableCommand extends Command
{
    protected $signature = 'system:maintenance:disable
        {--force : Disable maintenance without interactive confirmation}
        {--reason=Emergency CLI maintenance recovery : Reason recorded in maintenance audit log}';

    protected $description = 'Emergency recovery command to disable NixaERP maintenance mode and restore normal access';

    public function handle(MaintenanceService $maintenance): int
    {
        if (!$this->option('force') && !$this->confirm('Are you sure you want to disable NixaERP maintenance mode and restore normal access?')) {
            $this->warn('Aborted. Pass --force to execute non-interactively.');
            return self::FAILURE;
        }

        try {
            $reason = (string) ($this->option('reason') ?: 'Emergency CLI maintenance recovery');
            $result = $maintenance->disable($reason, null, null, null, true);

            if (!empty($result['cache_warning'])) {
                $this->warn($result['cache_warning']);
            }

            $this->info('NixaERP maintenance mode has been disabled. Normal operation restored.');
            return self::SUCCESS;
        } catch (\Throwable $e) {
            $this->error('Failed to disable maintenance mode: ' . $e->getMessage());
            return self::FAILURE;
        }
    }
}
