<?php

namespace App\Services;

use Carbon\Carbon;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Database\Eloquent\Builder as EloquentBuilder;

class FinancialYearService
{
    /**
     * Compute Indian Financial Year range (April 1 to March 31).
     *
     * @param string|null $fy Example: "FY 2026-27", "2026-27", "2026-2027", "all", null
     * @param Carbon|null $referenceDate Optional fallback date (defaults to now)
     * @return array{
     *   label: string,
     *   short_label: string,
     *   start_date: string,
     *   end_date: string,
     *   start_year: int,
     *   end_year: int,
     *   is_all: bool,
     *   is_current: bool
     * }
     */
    public static function getFinancialYearRange(?string $fy = null, ?Carbon $referenceDate = null): array
    {
        $cleanFy = trim((string) $fy);

        if (strtolower($cleanFy) === 'all') {
            $cur = self::getFinancialYearRange(null, $referenceDate);
            return [
                'label'       => 'All Time',
                'short_label' => 'All',
                'start_date'  => '2000-01-01',
                'end_date'    => '2099-12-31',
                'start_year'  => 2000,
                'end_year'    => 2099,
                'is_all'      => true,
                'is_current'  => false,
            ];
        }

        if ($cleanFy && preg_match('/^(?:FY\s*)?(\d{4})[-–](\d{2,4})$/i', $cleanFy, $m)) {
            $startYear = (int) $m[1];
            $endPart = (int) $m[2];
            $endYear = strlen($m[2]) === 2 ? ((int) substr((string) $startYear, 0, 2) * 100 + $endPart) : $endPart;
        } elseif ($cleanFy && preg_match('/^(?:FY\s*)?(\d{4})$/i', $cleanFy, $m)) {
            $startYear = (int) $m[1];
            $endYear = $startYear + 1;
        } else {
            $ref = $referenceDate ?: now();
            $year = (int) $ref->year;
            if ((int) $ref->month >= 4) {
                $startYear = $year;
                $endYear = $year + 1;
            } else {
                $startYear = $year - 1;
                $endYear = $year;
            }
        }

        $shortEnd = substr((string) $endYear, -2);
        $currentStart = (int) now()->month >= 4 ? (int) now()->year : (int) now()->year - 1;
        $isCurrent = ($startYear === $currentStart);

        return [
            'label'       => "FY {$startYear}-{$shortEnd}",
            'short_label' => "FY " . substr((string) $startYear, -2) . "-{$shortEnd}",
            'start_date'  => "{$startYear}-04-01",
            'end_date'    => "{$endYear}-03-31",
            'start_year'  => $startYear,
            'end_year'    => $endYear,
            'is_all'      => false,
            'is_current'  => $isCurrent,
        ];
    }

    /**
     * Get list of recent available Indian Financial Years.
     *
     * @param int $pastYears Number of past years to include (default: 5)
     * @param int $futureYears Number of upcoming years to include (default: 1)
     * @return array<int, array{label: string, start_date: string, end_date: string, is_current: bool}>
     */
    public static function getAvailableFinancialYears(int $pastYears = 5, int $futureYears = 1): array
    {
        $curStart = (int) now()->month >= 4 ? (int) now()->year : (int) now()->year - 1;
        $list = [];

        for ($i = $futureYears; $i >= -$pastYears; $i--) {
            $y = $curStart + $i;
            $short = substr((string) ($y + 1), -2);
            $list[] = [
                'label'       => "FY {$y}-{$short}",
                'start_date'  => "{$y}-04-01",
                'end_date'    => ($y + 1) . "-03-31",
                'is_current'  => ($i === 0),
            ];
        }

        return $list;
    }

    /**
     * Returns current canonical Indian Financial Year label (e.g. "FY 2026-27").
     */
    public static function getCurrentFinancialYear(): string
    {
        return self::getFinancialYearRange()['label'];
    }

    /**
     * Apply date range filtering for an FY parameter to any query or builder.
     *
     * @param QueryBuilder|EloquentBuilder $query
     * @param string $dateColumn
     * @param string|null $fy
     * @return QueryBuilder|EloquentBuilder
     */
    public static function applyQueryFilter($query, string $dateColumn, ?string $fy = null)
    {
        if (empty($fy) || strtolower(trim($fy)) === 'all') {
            return $query;
        }

        $range = self::getFinancialYearRange($fy);
        return $query->whereBetween($dateColumn, [$range['start_date'], $range['end_date']]);
    }
}
