<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\User;
use App\Models\UserSession;
use App\Services\AuditLogger;
use App\Services\PasswordPolicyService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class PasswordManagementController extends Controller
{
    public function __construct(
        protected PasswordPolicyService $passwordPolicy
    ) {}

    /* --------------------------------------------------------------------------
     * 1. Self-Service Change Password (Authenticated User)
     * -------------------------------------------------------------------------- */

    public function changePassword(Request $request): JsonResponse
    {
        $user = $request->user();

        $validator = Validator::make($request->all(), [
            'current_password'      => ['required', 'string'],
            'password'              => ['required', 'string', 'confirmed'],
            'password_confirmation' => ['required', 'string'],
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed.',
                'errors'  => $validator->errors(),
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // 1. Verify current password
        if (!Hash::check($request->current_password, $user->password)) {
            AuditLogger::log(
                'Authentication',
                'Password Change Failed',
                'failure',
                "Failed password change attempt for user {$user->email}: Incorrect current password",
                'User',
                $user->id,
                null,
                null,
                'Incorrect current password',
                $user,
                $request
            );

            return response()->json([
                'success' => false,
                'message' => 'The provided current password does not match our records.',
                'errors'  => ['current_password' => ['The current password is incorrect.']],
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $newPassword = $request->password;

        // 2. Reject if new password equals current password
        if (Hash::check($newPassword, $user->password)) {
            return response()->json([
                'success' => false,
                'message' => 'New password cannot be the same as your current password.',
                'errors'  => ['password' => ['Your new password cannot be the same as your current password.']],
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // 3. Validate strong password policy
        $policyErrors = $this->passwordPolicy->validate($newPassword, $user);
        if (!empty($policyErrors)) {
            return response()->json([
                'success' => false,
                'message' => $policyErrors[0],
                'errors'  => ['password' => $policyErrors],
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // 4. Verify password history (prevent reuse of last 4 passwords)
        if ($this->passwordPolicy->isReused($user, $newPassword)) {
            return response()->json([
                'success' => false,
                'message' => 'You cannot reuse a password you have used recently. Please choose a different password.',
                'errors'  => ['password' => ['You cannot reuse a password you have used recently.']],
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // 5. Update password and metadata
        $hashed = Hash::make($newPassword);
        $user->password = $hashed;
        $user->password_changed_at = now();
        $user->must_change_password = false;
        $user->save();

        // 6. Record password history
        $this->passwordPolicy->recordHistory($user, $hashed);

        // 7. Secure Token & Session Invalidation
        // Keep current session alive by rotating current token; invalidate all other active sessions and tokens
        $currentToken = $user->currentAccessToken();
        $newToken = null;

        if ($currentToken) {
            // Revoke all OTHER sanctum tokens
            $user->tokens()->where('id', '!=', $currentToken->id)->delete();

            // Revoke all OTHER user sessions in database
            UserSession::where('user_id', $user->id)
                ->where('sanctum_token_id', '!=', $currentToken->id)
                ->where('is_active', true)
                ->update([
                    'is_active'         => false,
                    'revoked_at'        => now(),
                    'revocation_reason' => 'Password changed by user; other sessions invalidated.',
                ]);

            // Rotate current token
            $expiresAt = now()->addDays(7);
            $newTokenObj = $user->createToken('auth-token', ['*'], $expiresAt);
            $newToken = $newTokenObj->plainTextToken;

            // Update current user session to point to the new token ID
            UserSession::where('sanctum_token_id', $currentToken->id)->update([
                'sanctum_token_id' => $newTokenObj->accessToken->id,
                'last_activity_at' => now(),
            ]);

            // Delete old token
            $currentToken->delete();
        }

        // 8. Audit log
        AuditLogger::log(
            'Authentication',
            'Password Change',
            'success',
            "Password changed successfully for user {$user->email}. Other active sessions revoked.",
            'User',
            $user->id,
            null,
            null,
            null,
            $user,
            $request
        );

        return response()->json([
            'success' => true,
            'message' => 'Your password has been changed successfully. All other active sessions have been signed out.',
            'data'    => [
                'token'               => $newToken,
                'token_type'          => 'bearer',
                'password_changed_at' => $user->password_changed_at?->toIso8601String(),
                'must_change_password'=> false,
            ],
        ]);
    }

    /* --------------------------------------------------------------------------
     * 2. Public Forgot Password (Generates Secure Reset Link)
     * -------------------------------------------------------------------------- */

    public function forgotPassword(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'email' => ['required', 'email', 'max:254'],
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed.',
                'errors'  => $validator->errors(),
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $email = mb_strtolower(trim($request->email));
        $user = User::where('email', $email)->first();

        // Prevent email enumeration: Always respond with the same message
        $genericResponse = response()->json([
            'success' => true,
            'message' => 'If an account matches that email address, a password reset link has been dispatched.',
        ]);

        if (!$user || $user->isBanned()) {
            return $genericResponse;
        }

        // Generate cryptographically secure reset token (64 chars)
        $rawToken = Str::random(64);
        $hashedToken = Hash::make($rawToken);

        // Store hashed token in password_reset_tokens
        DB::table('password_reset_tokens')->updateOrInsert(
            ['email' => $user->email],
            [
                'token'      => $hashedToken,
                'created_at' => now(),
            ]
        );

        // Attempt email dispatch
        $resetUrl = url("/reset-password?token={$rawToken}&email=" . urlencode($user->email));
        $mailDispatched = false;

        try {
            if (config('mail.mailers.smtp.host') && config('mail.from.address')) {
                Mail::raw(
                    "Hello {$user->name},\n\nYou recently requested to reset your password for your RaptorERP account.\n\nClick the link below to set a new password:\n{$resetUrl}\n\nThis link will expire in 60 minutes.\nIf you did not make this request, you can safely ignore this email.\n\nBest regards,\nRaptorERP Security Team",
                    function ($message) use ($user) {
                        $message->to($user->email)
                            ->subject('Password Reset Request — RaptorERP');
                    }
                );
                $mailDispatched = true;
            }
        } catch (\Throwable $e) {
            // Log mail transport error without failing the API response
            AuditLogger::log(
                'Authentication',
                'Password Reset Mail Failed',
                'warning',
                "Failed to send reset email to {$user->email}: " . $e->getMessage(),
                'User',
                $user->id
            );
        }

        AuditLogger::log(
            'Authentication',
            'Password Reset Requested',
            'success',
            "Password reset link generated for {$user->email}" . ($mailDispatched ? ' and emailed' : ' (mail delivery unconfigured)'),
            'User',
            $user->id,
            null,
            null,
            null,
            $user,
            $request
        );

        return $genericResponse;
    }

    /* --------------------------------------------------------------------------
     * 3. Public Reset Password (Sets New Password with Token)
     * -------------------------------------------------------------------------- */

    public function resetPassword(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'token'                 => ['required', 'string'],
            'email'                 => ['required', 'email'],
            'password'              => ['required', 'string', 'confirmed'],
            'password_confirmation' => ['required', 'string'],
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed.',
                'errors'  => $validator->errors(),
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $email = mb_strtolower(trim($request->email));
        $record = DB::table('password_reset_tokens')->where('email', $email)->first();

        if (!$record) {
            return response()->json([
                'success' => false,
                'message' => 'This password reset link is invalid or has already been used.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // Check token expiration (60 minutes)
        $createdAt = Carbon::parse($record->created_at);
        if ($createdAt->addMinutes(60)->isPast()) {
            DB::table('password_reset_tokens')->where('email', $email)->delete();
            return response()->json([
                'success' => false,
                'message' => 'This password reset link has expired. Please request a new one.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // Verify token hash
        if (!Hash::check($request->token, $record->token)) {
            return response()->json([
                'success' => false,
                'message' => 'This password reset link is invalid.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user = User::where('email', $email)->first();
        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'User account not found.',
            ], Response::HTTP_NOT_FOUND);
        }

        // Validate strong password policy
        $newPassword = $request->password;
        $policyErrors = $this->passwordPolicy->validate($newPassword, $user);
        if (!empty($policyErrors)) {
            return response()->json([
                'success' => false,
                'message' => $policyErrors[0],
                'errors'  => ['password' => $policyErrors],
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // Prevent password reuse
        if ($this->passwordPolicy->isReused($user, $newPassword)) {
            return response()->json([
                'success' => false,
                'message' => 'You cannot reuse a password you have used recently. Please choose a different password.',
                'errors'  => ['password' => ['You cannot reuse a recently used password.']],
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // Apply new password
        $hashed = Hash::make($newPassword);
        $user->password = $hashed;
        $user->password_changed_at = now();
        $user->must_change_password = false;
        $user->save();

        // Record password history
        $this->passwordPolicy->recordHistory($user, $hashed);

        // Invalidate single-use reset token
        DB::table('password_reset_tokens')->where('email', $email)->delete();

        // Invalidate ALL existing active sessions and tokens
        $user->tokens()->delete();
        UserSession::where('user_id', $user->id)->update([
            'is_active'         => false,
            'revoked_at'        => now(),
            'revocation_reason' => 'Password reset completed; all sessions terminated.',
        ]);

        AuditLogger::log(
            'Authentication',
            'Password Reset Completed',
            'success',
            "Password reset successfully completed for user {$user->email}. All sessions invalidated.",
            'User',
            $user->id,
            null,
            null,
            null,
            $user,
            $request
        );

        return response()->json([
            'success' => true,
            'message' => 'Your password has been successfully reset. Please sign in with your new password.',
        ]);
    }

    /* --------------------------------------------------------------------------
     * 4. Administrative Password Reset / Temporary Password Generation
     * -------------------------------------------------------------------------- */

    public function adminResetPassword(Request $request, int $userId): JsonResponse
    {
        $admin = $request->user();
        $targetUser = User::with('roles')->findOrFail($userId);

        // Security check 1: Target cannot be Super Admin unless acting user is Super Admin
        $targetIsSuperAdmin = $targetUser->roles->contains(fn ($r) => strtolower($r->name) === 'super admin');
        $adminIsSuperAdmin = $admin->roles->contains(fn ($r) => strtolower($r->name) === 'super admin');

        if ($targetIsSuperAdmin && !$adminIsSuperAdmin) {
            AuditLogger::log(
                'Security',
                'Unauthorized SuperAdmin Password Modification',
                'failure',
                "Admin {$admin->email} attempted to reset password for Super Admin {$targetUser->email}",
                'User',
                $targetUser->id,
                null,
                null,
                'Privilege escalation attempt rejected',
                $admin,
                $request
            );

            return response()->json([
                'success' => false,
                'message' => 'Only Super Administrators can modify credentials for another Super Administrator.',
            ], Response::HTTP_FORBIDDEN);
        }

        // Security check 2: Non-admin users cannot manage passwords across different companies
        if (!$adminIsSuperAdmin && $admin->company_id && $targetUser->company_id !== $admin->company_id) {
            return response()->json([
                'success' => false,
                'message' => 'You cannot manage passwords for users in another company.',
            ], Response::HTTP_FORBIDDEN);
        }

        $validator = Validator::make($request->all(), [
            'action'                => ['required', 'string', 'in:generate_temporary,set_password,send_reset_link'],
            'new_password'          => ['required_if:action,set_password', 'nullable', 'string', 'confirmed'],
            'new_password_confirmation' => ['required_if:action,set_password', 'nullable', 'string'],
            'must_change_on_login'  => ['nullable', 'boolean'],
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed.',
                'errors'  => $validator->errors(),
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $action = $request->input('action');
        $mustChange = $request->boolean('must_change_on_login', true);
        $temporaryPassword = null;
        $resetUrl = null;

        if ($action === 'generate_temporary') {
            // Generate a secure 16-character temporary password
            $temporaryPassword = Str::password(16, true, true, true, false);
            $hashed = Hash::make($temporaryPassword);

            $targetUser->password = $hashed;
            $targetUser->password_changed_at = now();
            $targetUser->must_change_password = true; // mandatory for temporary credentials
            $targetUser->save();

            $this->passwordPolicy->recordHistory($targetUser, $hashed);
        } elseif ($action === 'set_password') {
            $newPassword = $request->input('new_password');

            // Strong policy check
            $policyErrors = $this->passwordPolicy->validate($newPassword, $targetUser);
            if (!empty($policyErrors)) {
                return response()->json([
                    'success' => false,
                    'message' => $policyErrors[0],
                    'errors'  => ['new_password' => $policyErrors],
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            if ($this->passwordPolicy->isReused($targetUser, $newPassword)) {
                return response()->json([
                    'success' => false,
                    'message' => 'The user has recently used this password. Please provide a different password.',
                    'errors'  => ['new_password' => ['Cannot reuse recently used passwords.']],
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $hashed = Hash::make($newPassword);
            $targetUser->password = $hashed;
            $targetUser->password_changed_at = now();
            $targetUser->must_change_password = $mustChange;
            $targetUser->save();

            $this->passwordPolicy->recordHistory($targetUser, $hashed);
        } elseif ($action === 'send_reset_link') {
            $rawToken = Str::random(64);
            $hashedToken = Hash::make($rawToken);

            DB::table('password_reset_tokens')->updateOrInsert(
                ['email' => $targetUser->email],
                ['token' => $hashedToken, 'created_at' => now()]
            );

            $resetUrl = url("/reset-password?token={$rawToken}&email=" . urlencode($targetUser->email));

            // Attempt email dispatch
            try {
                if (config('mail.mailers.smtp.host') && config('mail.from.address')) {
                    Mail::raw(
                        "Hello {$targetUser->name},\n\nAn administrator has initiated a password reset for your account.\n\nSet your new password here:\n{$resetUrl}\n\nThis link expires in 60 minutes.",
                        function ($message) use ($targetUser) {
                            $message->to($targetUser->email)
                                ->subject('Administrative Password Reset — RaptorERP');
                        }
                    );
                }
            } catch (\Throwable) {
                // Keep resetUrl available for administrator
            }
        }

        // Invalidate all active sessions & tokens for the target user
        $targetUser->tokens()->delete();
        UserSession::where('user_id', $targetUser->id)->update([
            'is_active'         => false,
            'revoked_at'        => now(),
            'revocation_reason' => "Administrative password reset by {$admin->email}",
        ]);

        AuditLogger::log(
            'User Administration',
            'Admin Password Reset',
            'success',
            "Admin {$admin->email} performed password reset action '{$action}' on user {$targetUser->email}",
            'User',
            $targetUser->id,
            null,
            null,
            "Action: {$action}, Must change on login: " . ($mustChange ? 'Yes' : 'No'),
            $admin,
            $request
        );

        return response()->json([
            'success' => true,
            'message' => "Password management action '{$action}' completed successfully for {$targetUser->name}.",
            'data'    => [
                'user_id'            => $targetUser->id,
                'temporary_password' => $temporaryPassword,
                'reset_url'          => $resetUrl,
                'must_change_password' => $targetUser->must_change_password,
            ],
        ]);
    }

    /* --------------------------------------------------------------------------
     * 5. Force Password Change On Next Login
     * -------------------------------------------------------------------------- */

    public function forcePasswordChange(Request $request, int $userId): JsonResponse
    {
        $admin = $request->user();
        $targetUser = User::with('roles')->findOrFail($userId);

        $targetIsSuperAdmin = $targetUser->roles->contains(fn ($r) => strtolower($r->name) === 'super admin');
        $adminIsSuperAdmin = $admin->roles->contains(fn ($r) => strtolower($r->name) === 'super admin');

        if ($targetIsSuperAdmin && !$adminIsSuperAdmin) {
            return response()->json([
                'success' => false,
                'message' => 'Cannot modify security policy for a Super Administrator.',
            ], Response::HTTP_FORBIDDEN);
        }

        $mustChange = $request->boolean('must_change', true);
        $targetUser->must_change_password = $mustChange;
        $targetUser->save();

        if ($mustChange) {
            // Revoke active sessions to enforce immediate credential renewal
            $targetUser->tokens()->delete();
            UserSession::where('user_id', $targetUser->id)->update([
                'is_active'         => false,
                'revoked_at'        => now(),
                'revocation_reason' => "Force password change on next login set by {$admin->email}",
            ]);
        }

        AuditLogger::log(
            'User Administration',
            'Force Password Change Flag Updated',
            'success',
            "Admin {$admin->email} updated force_password_change flag to " . ($mustChange ? 'true' : 'false') . " for {$targetUser->email}",
            'User',
            $targetUser->id,
            null,
            null,
            null,
            $admin,
            $request
        );

        return response()->json([
            'success' => true,
            'message' => $mustChange
                ? "User {$targetUser->name} will be required to change their password on next sign-in."
                : "Mandatory password change requirement removed for {$targetUser->name}.",
            'data'    => [
                'user_id'              => $targetUser->id,
                'must_change_password' => $targetUser->must_change_password,
            ],
        ]);
    }

    /* --------------------------------------------------------------------------
     * 6. User Password Audit History
     * -------------------------------------------------------------------------- */

    public function passwordAuditHistory(Request $request, int $userId): JsonResponse
    {
        $admin = $request->user();
        $targetUser = User::findOrFail($userId);

        $adminIsSuperAdmin = $admin->roles->contains(fn ($r) => strtolower($r->name) === 'super admin');
        if (!$adminIsSuperAdmin && $admin->company_id && $targetUser->company_id !== $admin->company_id) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthorized access.',
            ], Response::HTTP_FORBIDDEN);
        }

        $logs = AuditLog::where(function ($q) use ($targetUser) {
            $q->where('resource_id', (string) $targetUser->id)
              ->where('resource_type', 'User');
        })
        ->where(function ($q) {
            $q->where('action', 'like', '%Password%')
              ->orWhere('message', 'like', '%password%');
        })
        ->orderByDesc('created_at')
        ->limit(50)
        ->get()
        ->map(fn ($log) => [
            'id'         => $log->id,
            'event_id'   => $log->event_id,
            'action'     => $log->action,
            'status'     => $log->status,
            'message'    => $log->message,
            'actor_name' => $log->user_name,
            'actor_email'=> $log->user_email,
            'ip_address' => $log->ip_address,
            'user_agent' => $log->user_agent,
            'reason'     => $log->reason,
            'created_at' => $log->created_at?->toIso8601String(),
        ]);

        return response()->json([
            'success' => true,
            'data'    => $logs,
        ]);
    }
}
