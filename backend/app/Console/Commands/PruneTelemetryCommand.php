<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class PruneTelemetryCommand extends Command
{
    protected $signature = 'telemetry:prune {--days=30 : Number of days of telemetry to retain}';
    protected $description = 'Prune API request telemetry and expired monitoring logs older than specified days';

    public function handle(): int
    {
        $days = (int) $this->option('days');
        if ($days <= 0) {
            $days = 30;
        }

        $cutoff = now()->subDays($days);
        $totalPruned = 0;

        if (Schema::hasTable('api_requests')) {
            $deleted = DB::table('api_requests')
                ->where('created_at', '<', $cutoff)
                ->delete();
            $totalPruned += $deleted;
            $this->info("Pruned {$deleted} records from api_requests table older than {$days} days.");
        }

        if (Schema::hasTable('scheduled_job_executions')) {
            $deleted = DB::table('scheduled_job_executions')
                ->where('created_at', '<', now()->subDays(60))
                ->delete();
            $this->info("Pruned {$deleted} records from scheduled_job_executions older than 60 days.");
        }

        $this->info("Telemetry pruning completed. Total records removed: {$totalPruned}");
        return Command::SUCCESS;
    }
}
