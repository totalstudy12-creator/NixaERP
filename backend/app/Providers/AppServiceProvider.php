<?php

namespace App\Providers;

use App\Models\Customer;
use App\Models\FinancialEntry;
use App\Models\GoodsReceipt;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Product;
use App\Models\PurchaseInvoice;
use App\Models\Quotation;
use App\Models\Role;
use App\Models\Supplier;
use App\Models\User;
use App\Observers\AuditModelObserver;
use App\Services\AuditLogger;
use Illuminate\Auth\Events\Failed as AuthFailed;
use Illuminate\Auth\Events\Lockout as AuthLockout;
use Illuminate\Auth\Events\Login as AuthLogin;
use Illuminate\Auth\Events\Logout as AuthLogout;
use Illuminate\Auth\Events\PasswordReset as AuthPasswordReset;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Queue\Events\JobFailed;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->registerRateLimiters();
        $this->registerSchedules();
        $this->registerNotificationEvents();
        $this->registerAuditObservers();
        $this->registerAuthAuditListeners();
        $this->registerSchedulerTracking();
        $this->registerDiagnosticsListeners();
    }

    private function registerDiagnosticsListeners(): void
    {
        DB::listen(function ($query) {
            if ($query->time >= 300) {
                try {
                    app(\App\Services\DiagnosticsService::class)->recordSlowQuery($query->sql, $query->time);
                } catch (\Throwable) {
                    // Non-fatal
                }
            }
        });

        Queue::failing(function (JobFailed $event) {
            try {
                app(\App\Services\DiagnosticsService::class)->recordEvent([
                    'category'        => 'queue_failure',
                    'severity'        => 'error',
                    'exception_class' => get_class($event->exception),
                    'message'         => 'Queue job failed (' . $event->job->resolveName() . '): ' . $event->exception->getMessage(),
                    'module'          => 'Queue',
                ]);
            } catch (\Throwable) {
                // Non-fatal
            }
        });
    }

    /**
     * Rate limiters used by routes/api.php.
     */
    private function registerRateLimiters(): void
    {
        RateLimiter::for('login', function (Request $request) {
            $email = Str::lower((string) $request->input('email'));

            return [
                Limit::perMinute(5)->by($email.'|'.$request->ip()),
                Limit::perMinute(20)->by($request->ip()),
            ];
        });

        RateLimiter::for('2fa-verify', function (Request $request) {
            return [
                Limit::perMinute(10)->by($request->ip()),
                Limit::perMinute(5)->by((string) $request->input('challenge_token')),
            ];
        });

        RateLimiter::for('2fa-sensitive', function (Request $request) {
            $key = $request->user()?->getAuthIdentifier() ?? $request->ip();

            return Limit::perMinute(6)->by((string) $key);
        });
    }

    /**
     * Scheduled console commands.
     */
    private function registerSchedules(): void
    {
        $schedule = $this->app->make(Schedule::class);

        $schedule
            ->command('attendance:mark-absent')
            ->dailyAt('00:30')
            ->name('mark-absent-attendance')
            ->withoutOverlapping();

        $schedule
            ->command('devices:mark-offline')
            ->everyFifteenMinutes()
            ->name('mark-offline-devices')
            ->withoutOverlapping();

        $schedule
            ->call(fn () => app(\App\Services\NotificationScheduleService::class)->runDueSchedules())
            ->everyMinute()
            ->name('process-notification-schedules')
            ->withoutOverlapping();

        $schedule
            ->call(fn () => app(\App\Services\DailySummaryService::class)->dispatchDueSummary())
            ->everyMinute()
            ->name('dispatch-daily-admin-summary')
            ->withoutOverlapping();

        $schedule
            ->call(fn () => app(\App\Services\NotificationAutomationService::class)->dispatchOverdueInvoices())
            ->dailyAt('09:00')
            ->name('notify-overdue-invoices')
            ->withoutOverlapping();

        // Record scheduler heartbeat for system monitoring health checks
        $schedule
            ->call(fn () => app(\App\Services\ScheduledJobService::class)->recordHeartbeat('scheduler'))
            ->everyMinute()
            ->name('record-scheduler-heartbeat')
            ->withoutOverlapping();
    }

    private function registerSchedulerTracking(): void
    {
        Event::listen(\Illuminate\Console\Events\ScheduledTaskStarting::class, function ($event) {
            app(\App\Services\ScheduledJobService::class)->handleTaskStarting($event);
        });

        Event::listen(\Illuminate\Console\Events\ScheduledTaskFinished::class, function ($event) {
            app(\App\Services\ScheduledJobService::class)->handleTaskFinished($event);
        });

        Event::listen(\Illuminate\Console\Events\ScheduledTaskFailed::class, function ($event) {
            app(\App\Services\ScheduledJobService::class)->handleTaskFailed($event);
        });
    }

    private function registerNotificationEvents(): void
    {
        Invoice::created(function (Invoice $invoice) {
            $automation = app(\App\Services\NotificationAutomationService::class);
            $automation->queueModelEvent('invoice.created', $invoice);
            if (in_array(strtolower((string) $invoice->status), ['paid', 'completed'], true)) $automation->queueModelEvent('invoice.paid', $invoice);
        });
        Invoice::updated(function (Invoice $invoice) {
            if ($invoice->wasChanged('status') && in_array(strtolower((string) $invoice->status), ['paid', 'completed'], true)) {
                app(\App\Services\NotificationAutomationService::class)->queueModelEvent('invoice.paid', $invoice);
            }
        });
        Payment::created(function (Payment $payment) {
            if (in_array(strtolower((string) $payment->status), ['paid', 'completed', 'success'], true)) {
                app(\App\Services\NotificationAutomationService::class)->queueModelEvent('payment.received', $payment);
            }
        });
        Customer::created(fn (Customer $customer) => app(\App\Services\NotificationAutomationService::class)->queueModelEvent('customer.created', $customer));
        PurchaseInvoice::created(fn (PurchaseInvoice $purchase) => app(\App\Services\NotificationAutomationService::class)->queueModelEvent('purchase.created', $purchase));
        FinancialEntry::created(function (FinancialEntry $entry) {
            if ($entry->direction === 'expense') app(\App\Services\NotificationAutomationService::class)->queueModelEvent('expense.created', $entry);
        });
        FinancialEntry::updated(function (FinancialEntry $entry) {
            if (! $entry->wasChanged('status') || $entry->direction !== 'expense') return;
            $event = match (strtolower((string) $entry->status)) {
                'approved' => 'expense.approved',
                'rejected' => 'expense.rejected',
                default => null,
            };
            if ($event) app(\App\Services\NotificationAutomationService::class)->queueModelEvent($event, $entry);
        });
    }

    /**
     * Register audit logging observer on core ERP domain models.
     */
    private function registerAuditObservers(): void
    {
        Invoice::observe(AuditModelObserver::class);
        PurchaseInvoice::observe(AuditModelObserver::class);
        GoodsReceipt::observe(AuditModelObserver::class);
        Product::observe(AuditModelObserver::class);
        Customer::observe(AuditModelObserver::class);
        Supplier::observe(AuditModelObserver::class);
        Payment::observe(AuditModelObserver::class);
        Quotation::observe(AuditModelObserver::class);

        // Invalidate isolated analytics cache epoch on financial/customer mutations
        $bumpAnalytics = fn () => \App\Services\Analytics\AnalyticsCacheService::bumpVersion();
        foreach ([Invoice::class, Payment::class, \App\Models\SalesReturn::class, Customer::class, Product::class] as $modelClass) {
            $modelClass::saved($bumpAnalytics);
            $modelClass::deleted($bumpAnalytics);
        }
    }

    /**
     * Register authentication event listeners for security audit tracking.
     */
    private function registerAuthAuditListeners(): void
    {
        Event::listen(AuthLogin::class, function (AuthLogin $event) {
            AuditLogger::log(
                module: 'security',
                action: 'auth.login_success',
                status: 'success',
                message: "User {$event->user->email} logged in successfully",
                resourceType: 'User',
                resourceId: $event->user->id,
                actor: $event->user
            );
        });

        Event::listen(AuthFailed::class, function (AuthFailed $event) {
            $email = $event->credentials['email'] ?? 'unknown';
            AuditLogger::log(
                module: 'security',
                action: 'auth.login_failed',
                status: 'failed',
                message: "Failed login attempt for account: {$email}",
                resourceType: 'User',
                resourceId: $event->user?->id,
                actor: $event->user
            );
        });

        Event::listen(AuthLogout::class, function (AuthLogout $event) {
            if ($event->user) {
                AuditLogger::log(
                    module: 'security',
                    action: 'auth.logout',
                    status: 'success',
                    message: "User {$event->user->email} logged out",
                    resourceType: 'User',
                    resourceId: $event->user->id,
                    actor: $event->user
                );
            }
        });

        Event::listen(AuthPasswordReset::class, function (AuthPasswordReset $event) {
            AuditLogger::log(
                module: 'security',
                action: 'auth.password_reset',
                status: 'success',
                message: "Password reset completed for account {$event->user->email}",
                resourceType: 'User',
                resourceId: $event->user->id,
                actor: $event->user
            );
        });

        Event::listen(AuthLockout::class, function (AuthLockout $event) {
            AuditLogger::log(
                module: 'security',
                action: 'auth.account_lockout',
                status: 'warning',
                message: 'Account lockout triggered due to excessive failed attempts',
                resourceType: 'User'
            );
        });
    }
}
