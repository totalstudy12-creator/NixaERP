<?php

namespace App\Services\Analytics;

use Closure;
use Illuminate\Support\Facades\Cache;

class AnalyticsCacheService
{
    private const VERSION_KEY = 'nixa_analytics:cache_version';
    private const DEFAULT_TTL_SECONDS = 120;

    /**
     * Get the current analytics cache epoch version.
     */
    public static function version(): int
    {
        return (int) Cache::get(self::VERSION_KEY, 1);
    }

    /**
     * Bump the analytics cache version whenever invoices, payments, returns,
     * or credit notes are posted, updated, cancelled, or deleted.
     */
    public static function bumpVersion(): void
    {
        $next = self::version() + 1;
        Cache::put(self::VERSION_KEY, $next, now()->addDays(7));
    }

    /**
     * Cache an analytics payload strictly isolated by company, branch,
     * permission profile, and normalized request filters.
     *
     * @template T
     * @param string $namespace
     * @param array<string, mixed> $scopeContext
     * @param Closure(): T $resolver
     * @return T
     */
    public static function rememberScoped(string $namespace, array $scopeContext, Closure $resolver, int $ttlSeconds = self::DEFAULT_TTL_SECONDS)
    {
        ksort($scopeContext);
        $hash = sha1(json_encode($scopeContext, JSON_THROW_ON_ERROR));
        $key = sprintf('nixa_analytics:v%d:%s:%s', self::version(), $namespace, $hash);

        return Cache::remember($key, $ttlSeconds, $resolver);
    }
}
