<?php

namespace App\Services;

use Illuminate\Support\Facades\Log;

class EnvironmentSecurityValidator
{
    /**
     * Validate required environment variables for a given integration without logging or exposing secret values.
     *
     * @param array<int, string> $requiredKeys
     * @return array{valid: bool, missing: array<int, string>, message: string|null}
     */
    public static function validate(array $requiredKeys, string $integrationName = 'Integration'): array
    {
        $missing = [];
        foreach ($requiredKeys as $key) {
            $val = env($key);
            if ($val === null || trim((string) $val) === '' || self::looksLikePlaceholder((string) $val)) {
                $missing[] = $key;
            }
        }

        if (!empty($missing)) {
            $msg = "{$integrationName} is not configured. Missing or placeholder environment variable(s): " . implode(', ', $missing) . '.';
            Log::warning('Environment configuration validation failed', [
                'integration'  => $integrationName,
                'missing_keys' => $missing,
            ]);
            return [
                'valid'   => false,
                'missing' => $missing,
                'message' => $msg,
            ];
        }

        return [
            'valid'   => true,
            'missing' => [],
            'message' => null,
        ];
    }

    private static function looksLikePlaceholder(string $value): bool
    {
        $lower = strtolower(trim($value));
        return str_contains($lower, 'your-client-id')
            || str_contains($lower, 'your-client-secret')
            || str_contains($lower, 'changeme')
            || str_contains($lower, 'replace-with');
    }
}
