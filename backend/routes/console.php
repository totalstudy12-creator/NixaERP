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

// NixaERP Daily Statistical Demand Forecasting & Replenishment Intelligence Engine
Schedule::command('demand-intelligence:generate --horizon=30d --backtest')
    ->dailyAt('01:00')
    ->timezone('Asia/Kolkata')
    ->name('daily-demand-intelligence-forecast')
    ->withoutOverlapping(45)
    ->onOneServer();

// NixaERP Wuapi WhatsApp Automation Schedules
Schedule::command('whatsapp:send-reminders')
    ->dailyAt('11:00')
    ->timezone('Asia/Kolkata')
    ->name('daily-whatsapp-reminders')
    ->withoutOverlapping(30)
    ->onOneServer();

Schedule::command('whatsapp:send-admin-summary')
    ->dailyAt('20:30')
    ->timezone('Asia/Kolkata')
    ->name('daily-whatsapp-admin-summary')
    ->withoutOverlapping(15)
    ->onOneServer();

// NixaERP Scheduled Maintenance Mode Transitions & Advance Notifications
Schedule::command('system:maintenance:sync')
    ->everyMinute()
    ->timezone('Asia/Kolkata')
    ->name('system-maintenance-sync')
    ->withoutOverlapping(5)
    ->onOneServer();

// NixaERP Security Firewall Event Log Retention (preserves all active rules)
Schedule::call(function () {
    app(\App\Services\IpSecurityService::class)->pruneOldEvents();
})->dailyAt('04:15')
    ->timezone('Asia/Kolkata')
    ->name('prune-firewall-events')
    ->withoutOverlapping(30);

// NixaERP Production Diagnostics Mode Expiration & Retention
Schedule::call(function () {
    app(\App\Services\DiagnosticsService::class)->expireNow();
})->everyMinute()
    ->timezone('Asia/Kolkata')
    ->name('diagnostics-auto-expire')
    ->withoutOverlapping(5);

Schedule::call(function () {
    app(\App\Services\DiagnosticsService::class)->pruneOldEvents();
})->dailyAt('04:30')
    ->timezone('Asia/Kolkata')
    ->name('prune-diagnostics-events')
    ->withoutOverlapping(30);
