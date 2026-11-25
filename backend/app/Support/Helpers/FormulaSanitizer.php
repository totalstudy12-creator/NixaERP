<?php

namespace App\Support\Helpers;

class FormulaSanitizer
{
    /**
     * Defend CSV exports against spreadsheet formula injection (CSV injection).
     * Prepends a single quote to any cell starting with '=', '+', '-', or '@'.
     */
    public static function sanitize(mixed $value): mixed
    {
        if (!is_string($value)) {
            return $value;
        }

        $trimmed = ltrim($value);
        if ($trimmed !== '' && in_array($trimmed[0], ['=', '+', '-', '@'], true)) {
            return "'" . $value;
        }

        return $value;
    }

    /**
     * Sanitize an entire associative or numeric array of CSV cells.
     */
    public static function sanitizeRow(array $row): array
    {
        return array_map([self::class, 'sanitize'], $row);
    }
}
