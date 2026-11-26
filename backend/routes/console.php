<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::call(function () {
    \App\Models\TwoFactorChallenge::query()
        ->where('expires_at', '<', now()->subDay())
        ->delete();
})->daily()
    ->name('cleanup-expired-2fa-challenges')
    ->withoutOverlapping(30);

// NixaERP Automated Backup & Disaster Recovery Schedule
Schedule::command('backup:run --type=daily')
    ->dailyAt('02:00')
    ->timezone('Asia/Kolkata')
    ->name('automated-daily-backup')
    ->withoutOverlapping(60)
    ->onOneServer();

Schedule::command('backup:verify')
    ->weeklyOn(0, '03:00')
    ->timezone('Asia/Kolkata')
    ->name('automated-weekly-backup-verify')
    ->withoutOverlapping(30);

Schedule::command('backup:prune')
    ->dailyAt('04:00')
    ->timezone('Asia/Kolkata')
    ->name('automated-daily-backup-prune')
    ->withoutOverlapping(30);

// NixaERP Telemetry & Execution Log Retention Maintenance
Schedule::command('telemetry:prune --days=30')
    ->dailyAt('03:30')
    ->timezone('Asia/Kolkata')
    ->name('prune-expired-telemetry')
    ->withoutOverlapping(30);
