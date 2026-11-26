<?php

namespace App\Services;

use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;

class SystemHealthService
{
    /**
     * Perform a live diagnostic check of all core system components.
     */
    public static function checkHealth(bool $forceFresh = false): array
    {
        if (!$forceFresh && Cache::has('system_health_snapshot')) {
            return Cache::get('system_health_snapshot');
        }

        $dbHealth = self::checkDatabase();
        $cacheHealth = self::checkCache();
        $queueHealth = self::checkQueue();
        $schedulerHealth = self::checkScheduler();
        $storageHealth = self::checkStorage();
        $runtimeHealth = self::getRuntimeInfo();

        // Calculate aggregate system status
        $statuses = [
            $dbHealth['status'],
            $cacheHealth['status'],
            $queueHealth['status'],
            $storageHealth['status'],
        ];

        $overallStatus = 'healthy';
        if (in_array('critical', $statuses, true)) {
            $overallStatus = 'critical';
        } elseif (in_array('warning', $statuses, true)) {
            $overallStatus = 'warning';
        }

        $result = [
            'status'         => $overallStatus,
            'timestamp'      => now()->toIso8601String(),
            'app_version'    => config('app.version', '1.2.3'),
            'laravel_version'=> app()->version(),
            'environment'    => app()->environment(),
            'database'       => $dbHealth,
            'cache'          => $cacheHealth,
            'queue'          => $queueHealth,
            'scheduler'      => $schedulerHealth,
            'storage'        => $storageHealth,
            'runtime'        => $runtimeHealth,
        ];

        Cache::put('system_health_snapshot', $result, 5);

        return $result;
    }

    private static function checkDatabase(): array
    {
        $start = microtime(true);
        try {
            DB::connection()->getPdo();
            $pdoLatency = round((microtime(true) - $start) * 1000, 2);

            $version = 'Unknown';
            try {
                $versionRes = DB::select('SELECT VERSION() as v');
                $version = $versionRes[0]->v ?? 'Unknown';
            } catch (\Throwable) {}

            $dbName = DB::connection()->getDatabaseName();
            $tableCount = 0;
            $dbSizeMb = 0.0;

            try {
                $dbStats = Cache::remember("sys_health_db_stats_{$dbName}", 60, function () use ($dbName) {
                    $tablesRes = DB::select("
                        SELECT count(*) as total_tables,
                               round(sum(data_length + index_length) / 1024 / 1024, 2) as size_mb
                        FROM information_schema.TABLES
                        WHERE table_schema = ?
                    ", [$dbName]);

                    return [
                        'total_tables' => (int) ($tablesRes[0]->total_tables ?? 0),
                        'size_mb'      => (float) ($tablesRes[0]->size_mb ?? 0.0),
                    ];
                });

                $tableCount = $dbStats['total_tables'] ?? 0;
                $dbSizeMb = $dbStats['size_mb'] ?? 0.0;
            } catch (\Throwable) {}

            return [
                'status'         => $pdoLatency > 200 ? 'warning' : 'healthy',
                'connected'      => true,
                'latency_ms'     => $pdoLatency,
                'database_name'  => $dbName,
                'version'        => $version,
                'total_tables'   => $tableCount,
                'size_mb'        => $dbSizeMb,
                'driver'         => DB::connection()->getDriverName(),
            ];
        } catch (\Throwable $e) {
            return [
                'status'     => 'critical',
                'connected'  => false,
                'error'      => 'Database unreachable: ' . $e->getMessage(),
                'latency_ms' => null,
            ];
        }
    }

    private static function checkCache(): array
    {
        $start = microtime(true);
        $testKey = 'health_ping_' . Str::random(8);
        try {
            Cache::put($testKey, 'ok', 10);
            $val = Cache::get($testKey);
            Cache::forget($testKey);
            $latency = round((microtime(true) - $start) * 1000, 2);

            return [
                'status'     => $val === 'ok' ? 'healthy' : 'warning',
                'driver'     => config('cache.default', 'file'),
                'latency_ms' => $latency,
                'writable'   => $val === 'ok',
            ];
        } catch (\Throwable $e) {
            return [
                'status'   => 'critical',
                'driver'   => config('cache.default', 'file'),
                'error'    => $e->getMessage(),
                'writable' => false,
            ];
        }
    }

    private static function checkQueue(): array
    {
        $driver = config('queue.default', 'sync');
        $pendingJobs = 0;
        $failedJobs = 0;

        try {
            if (DB::getSchemaBuilder()->hasTable('jobs')) {
                $pendingJobs = DB::table('jobs')->count();
            }
            if (DB::getSchemaBuilder()->hasTable('failed_jobs')) {
                $failedJobs = DB::table('failed_jobs')->count();
            }

            return [
                'status'       => $failedJobs > 20 ? 'warning' : 'healthy',
                'driver'       => $driver,
                'pending_jobs' => $pendingJobs,
                'failed_jobs'  => $failedJobs,
                'active'       => true,
            ];
        } catch (\Throwable $e) {
            return [
                'status' => 'unknown',
                'driver' => $driver,
                'error'  => $e->getMessage(),
            ];
        }
    }

    private static function checkScheduler(): array
    {
        $schedule = app(Schedule::class);
        $events = $schedule->events();
        $totalTasks = count($events);

        $lastHeartbeat = Cache::get('scheduler_last_heartbeat');

        return [
            'status'         => $totalTasks > 0 ? 'healthy' : 'unknown',
            'tasks_count'    => $totalTasks,
            'last_heartbeat' => $lastHeartbeat,
            'configured'     => $totalTasks > 0,
        ];
    }

    private static function checkStorage(): array
    {
        $path = storage_path('app');
        $testFile = $path . '/.health_test_' . Str::random(6);
        $writable = false;

        try {
            File::ensureDirectoryExists($path);
            File::put($testFile, 'health-check');
            $writable = File::exists($testFile);
            File::delete($testFile);
        } catch (\Throwable) {}

        $freeBytes = null;
        $totalBytes = null;
        if (function_exists('disk_free_space') && @disk_free_space($path) !== false) {
            $freeBytes = @disk_free_space($path);
            $totalBytes = @disk_total_space($path);
        }

        $freeMb = $freeBytes !== null ? round($freeBytes / 1024 / 1024, 2) : null;
        $totalMb = $totalBytes !== null ? round($totalBytes / 1024 / 1024, 2) : null;

        return [
            'status'        => $writable ? 'healthy' : 'critical',
            'writable'      => $writable,
            'path'          => 'storage/app',
            'free_mb'       => $freeMb,
            'total_mb'      => $totalMb,
            'unsupported'   => $freeBytes === null ? 'Disk metrics restricted in shared environment' : null,
        ];
    }

    private static function getRuntimeInfo(): array
    {
        $memUsage = round(memory_get_usage(true) / 1024 / 1024, 2);
        $memPeak = round(memory_get_peak_usage(true) / 1024 / 1024, 2);
        $memLimit = ini_get('memory_limit');

        $opcacheEnabled = false;
        if (function_exists('opcache_get_status')) {
            $opcache = @opcache_get_status(false);
            $opcacheEnabled = is_array($opcache) && !empty($opcache['opcache_enabled']);
        }

        return [
            'php_version'       => PHP_VERSION,
            'memory_usage_mb'   => $memUsage,
            'memory_peak_mb'    => $memPeak,
            'memory_limit'      => $memLimit,
            'max_execution_time'=> ini_get('max_execution_time') . 's',
            'opcache_enabled'   => $opcacheEnabled,
            'os'                => PHP_OS_FAMILY,
            'timezone'          => config('app.timezone', 'UTC'),
            'server_time'       => now()->toDateTimeString(),
        ];
    }
}
