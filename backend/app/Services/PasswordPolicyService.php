<?php

namespace App\Services;

use App\Models\PasswordHistory;
use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class PasswordPolicyService
{
    public const MIN_LENGTH = 12;
    public const MAX_LENGTH = 128;
    public const HISTORY_LIMIT = 4;

    /**
     * Common compromised / easily guessed passwords to block.
     * Stored in lowercase for case-insensitive comparison.
     */
    private const COMPROMISED_PASSWORDS = [
        'password',
        'password123',
        'password1234',
        'password12345',
        'password@123',
        'password#123',
        'admin123456',
        'admin@123456',
        'administrator',
        'welcome12345',
        'welcome@123',
        'welcome@1234',
        'qwerty123456',
        'qwertyuiop',
        '123456789012',
        '111111111111',
        'letmein12345',
        'changeme1234',
        'raptorerp123',
        'raptorerp@123',
        'nixaerp@1234',
        'nixaerp12345',
        'company12345',
        'iloveyou1234',
        'summer2024!@',
        'winter2024!@',
        'summer2025!@',
        'winter2025!@',
        'spring2025!@',
        'autumn2025!@',
    ];

    /**
     * Validate a new password according to enterprise security policy.
     * Returns an array of error messages; empty array indicates valid.
     *
     * @return string[]
     */
    public function validate(string $password, ?User $user = null): array
    {
        $errors = [];
        $length = mb_strlen($password);

        // 1. Length requirements
        if ($length < self::MIN_LENGTH) {
            $errors[] = 'Password must be at least ' . self::MIN_LENGTH . ' characters in length.';
        }
        if ($length > self::MAX_LENGTH) {
            $errors[] = 'Password cannot exceed ' . self::MAX_LENGTH . ' characters.';
        }

        // 2. Character diversity
        if (!preg_match('/[A-Z]/', $password)) {
            $errors[] = 'Password must contain at least one uppercase letter (A-Z).';
        }
        if (!preg_match('/[a-z]/', $password)) {
            $errors[] = 'Password must contain at least one lowercase letter (a-z).';
        }
        if (!preg_match('/[0-9]/', $password)) {
            $errors[] = 'Password must contain at least one digit (0-9).';
        }
        if (!preg_match('/[!@#$%^&*()_+\-=\[\]{};\':"\\\\|,.<>\/?~`]/', $password)) {
            $errors[] = 'Password must contain at least one special character (!@#$%^&* etc.).';
        }

        // 3. Reject commonly compromised passwords
        $normalized = mb_strtolower(trim($password));
        foreach (self::COMPROMISED_PASSWORDS as $blocked) {
            if ($normalized === $blocked || str_starts_with($normalized, $blocked) && mb_strlen($normalized) <= mb_strlen($blocked) + 2) {
                $errors[] = 'Password is too common or easily guessable. Please choose a more complex passphrase.';
                break;
            }
        }

        // 4. Personal and account-specific information rejection
        if ($user) {
            // Check name parts
            if (!empty($user->name)) {
                $nameParts = preg_split('/[\s._-]+/', mb_strtolower($user->name));
                foreach ($nameParts as $part) {
                    $part = trim($part);
                    if (mb_strlen($part) >= 3 && str_contains($normalized, $part)) {
                        $errors[] = 'Password cannot contain parts of your name.';
                        break;
                    }
                }
            }

            // Check email local part (before @)
            if (!empty($user->email)) {
                $emailLocal = mb_strtolower(explode('@', $user->email)[0] ?? '');
                if (mb_strlen($emailLocal) >= 3 && str_contains($normalized, $emailLocal)) {
                    $errors[] = 'Password cannot contain your email username.';
                }
            }

            // Check phone digits (last 5+ digits)
            if (!empty($user->phone)) {
                $phoneDigits = preg_replace('/\D/', '', $user->phone);
                if (strlen($phoneDigits) >= 5 && str_contains($password, substr($phoneDigits, -5))) {
                    $errors[] = 'Password cannot contain sequences from your phone number.';
                }
            }
        }

        return $errors;
    }

    /**
     * Check if the new password has been recently used by the user.
     */
    public function isReused(User $user, string $plainPassword): bool
    {
        // 1. Check current password
        if (!empty($user->password) && Hash::check($plainPassword, $user->password)) {
            return true;
        }

        // 2. Check password history (last N records)
        $histories = PasswordHistory::where('user_id', $user->id)
            ->orderByDesc('created_at')
            ->limit(self::HISTORY_LIMIT)
            ->get();

        foreach ($histories as $history) {
            if (Hash::check($plainPassword, $history->password_hash)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Record a password hash in the user's history and prune older records.
     */
    public function recordHistory(User $user, string $passwordHash): void
    {
        PasswordHistory::create([
            'user_id'       => $user->id,
            'password_hash' => $passwordHash,
            'created_at'    => now(),
        ]);

        // Keep only the most recent N history records
        $idsToKeep = PasswordHistory::where('user_id', $user->id)
            ->orderByDesc('created_at')
            ->limit(self::HISTORY_LIMIT)
            ->pluck('id');

        if ($idsToKeep->isNotEmpty()) {
            PasswordHistory::where('user_id', $user->id)
                ->whereNotIn('id', $idsToKeep)
                ->delete();
        }
    }

    /**
     * Evaluate the strength of a password for API / feedback.
     */
    public function evaluateStrength(string $password, ?User $user = null): array
    {
        $errors = $this->validate($password, $user);

        $rules = [
            'minLength'      => mb_strlen($password) >= self::MIN_LENGTH,
            'hasUpper'       => (bool) preg_match('/[A-Z]/', $password),
            'hasLower'       => (bool) preg_match('/[a-z]/', $password),
            'hasNumber'      => (bool) preg_match('/[0-9]/', $password),
            'hasSpecial'     => (bool) preg_match('/[!@#$%^&*()_+\-=\[\]{};\':"\\\\|,.<>\/?~`]/', $password),
            'notCommon'      => true,
            'notPersonalInfo'=> true,
        ];

        $normalized = mb_strtolower(trim($password));
        foreach (self::COMPROMISED_PASSWORDS as $blocked) {
            if ($normalized === $blocked) {
                $rules['notCommon'] = false;
                break;
            }
        }

        // Calculate score from 0 to 4
        $passedCount = 0;
        if ($rules['minLength']) $passedCount++;
        if ($rules['hasUpper'] && $rules['hasLower']) $passedCount++;
        if ($rules['hasNumber']) $passedCount++;
        if ($rules['hasSpecial']) $passedCount++;

        $score = empty($errors) ? min(4, $passedCount) : min(2, $passedCount);

        $labels = [
            0 => 'Very Weak',
            1 => 'Weak',
            2 => 'Fair',
            3 => 'Good',
            4 => 'Strong',
        ];

        return [
            'score'   => $score,
            'label'   => $labels[$score] ?? 'Weak',
            'isValid' => empty($errors),
            'rules'   => $rules,
            'errors'  => $errors,
        ];
    }
}
