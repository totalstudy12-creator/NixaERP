<?php

namespace App\Services;

use App\Models\User;
use App\Services\Wuapi\WuapiMessageService;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;

class MaintenanceNotificationService
{
    /**
     * Notify authorized staff about planned or active maintenance across configured channels.
     * Failures in any notification channel are logged and never block maintenance activation.
     *
     * @param array<string, mixed> $payload
     * @param array<int, string>   $channels
     */
    public function notifyMaintenanceEvent(array $payload, array $channels = ['in_app'], ?int $companyId = null): array
    {
        $results = [
            'in_app'   => 0,
            'email'    => 0,
            'whatsapp' => 0,
            'errors'   => [],
        ];

        $title = (string) ($payload['title'] ?? 'Scheduled System Maintenance');
        $modeLabel = ($payload['mode'] ?? 'full') === 'read_only' ? 'Read-Only Maintenance' : 'Full Maintenance';
        $timezone = (string) ($payload['timezone'] ?? 'Asia/Kolkata');
        $startFormatted = !empty($payload['start_at'])
            ? Carbon::parse($payload['start_at'])->setTimezone($timezone)->format('d M Y, h:i A T')
            : 'Immediate';
        $endFormatted = !empty($payload['end_at'])
            ? Carbon::parse($payload['end_at'])->setTimezone($timezone)->format('d M Y, h:i A T')
            : 'Until further notice';
        $description = trim((string) ($payload['message'] ?? ''));

        $bodyText = "{$title} ({$modeLabel})\n"
            . "Scheduled Start: {$startFormatted}\n"
            . "Expected Completion: {$endFormatted}\n"
            . ($description !== '' ? "Details: {$description}" : '');

        $users = User::query()
            ->where('status', 'active')
            ->when($companyId !== null, fn ($q) => $q->where(function ($w) use ($companyId) {
                $w->where('company_id', $companyId)->orWhereNull('company_id');
            }))
            ->get();

        if ($users->isEmpty()) {
            return $results;
        }

        // 1. In-App Notifications
        if (in_array('in_app', $channels, true) && Schema::hasTable('notifications')) {
            try {
                $now = now();
                $rows = [];
                foreach ($users as $user) {
                    $rows[] = [
                        'type'            => 'App\\Notifications\\SystemMaintenanceNotification',
                        'notifiable_type' => User::class,
                        'notifiable_id'   => $user->id,
                        'data'            => json_encode([
                            'title'      => $title,
                            'message'    => $bodyText,
                            'mode'       => $payload['mode'] ?? 'full',
                            'start_at'   => $payload['start_at'] ?? null,
                            'end_at'     => $payload['end_at'] ?? null,
                            'timezone'   => $timezone,
                            'event_type' => $payload['event_type'] ?? 'maintenance_notice',
                        ]),
                        'read_at'         => null,
                        'created_at'      => $now,
                        'updated_at'      => $now,
                    ];
                }
                foreach (array_chunk($rows, 200) as $chunk) {
                    DB::table('notifications')->insert($chunk);
                }
                $results['in_app'] = count($rows);
            } catch (\Throwable $e) {
                $results['errors'][] = 'in_app: ' . $e->getMessage();
                Log::warning('Maintenance in-app notification failed', ['error' => $e->getMessage()]);
            }
        }

        // 2. Email Notifications (only if SMTP/mail is genuinely configured)
        if (in_array('email', $channels, true) && $this->isEmailConfigured()) {
            foreach ($users as $user) {
                if (empty($user->email)) {
                    continue;
                }
                try {
                    Mail::raw($bodyText, function ($mail) use ($user, $title) {
                        $mail->to($user->email, $user->name)->subject("[NixaERP Notice] {$title}");
                    });
                    $results['email']++;
                } catch (\Throwable $e) {
                    $results['errors'][] = "email({$user->email}): " . $e->getMessage();
                    Log::warning('Maintenance email notification failed', ['user_id' => $user->id, 'error' => $e->getMessage()]);
                }
            }
        }

        // 3. WhatsApp Notifications via existing Wuapi integration (only if enabled & configured)
        if (in_array('whatsapp', $channels, true) && $this->isWuapiConfigured()) {
            try {
                /** @var WuapiMessageService $wuapi */
                $wuapi = app(WuapiMessageService::class);
                foreach ($users as $user) {
                    if (empty($user->phone) || !$user->hasAnyPermission(['system.maintenance.view', 'system.maintenance.bypass'])) {
                        continue;
                    }
                    try {
                        $wuapi->sendTextMessage((string) $user->phone, $bodyText, [
                            'company_id' => $companyId ?? $user->company_id,
                            'event_type' => 'system_maintenance_notice',
                        ]);
                        $results['whatsapp']++;
                    } catch (\Throwable $e) {
                        $results['errors'][] = "whatsapp({$user->id}): " . $e->getMessage();
                    }
                }
            } catch (\Throwable $e) {
                $results['errors'][] = 'whatsapp: ' . $e->getMessage();
                Log::warning('Maintenance WhatsApp notification failed', ['error' => $e->getMessage()]);
            }
        }

        return $results;
    }

    public function isEmailConfigured(): bool
    {
        $mailer = (string) config('mail.default');
        $from = (string) config('mail.from.address');

        return !in_array($mailer, ['log', 'array', ''], true)
            && filled($from)
            && !str_ends_with($from, '@example.com');
    }

    public function isWuapiConfigured(): bool
    {
        if (!Schema::hasTable('wuapi_settings')) {
            return false;
        }

        try {
            return DB::table('wuapi_settings')
                ->where('is_enabled', true)
                ->whereNotNull('api_key')
                ->exists();
        } catch (\Throwable) {
            return false;
        }
    }
}
