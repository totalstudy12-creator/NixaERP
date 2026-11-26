<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Models\UserSession;
use App\Models\UserBanHistory;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;

class UserAccessController extends Controller
{
    private const SYSTEM_ADMIN_ROLES = ['Admin', 'Super Admin'];

    /* ============================ ROLES ============================ */

    public function roles(): JsonResponse
    {
        $roles = Role::with('permissions')->orderBy('name')->get();

        return response()->json([
            'success' => true,
            'data'    => $roles->map(fn (Role $role) => $this->serializeRole($role)),
        ]);
    }

    public function showRole(int $roleId): JsonResponse
    {
        $role = Role::with('permissions')->findOrFail($roleId);

        return response()->json([
            'success' => true,
            'data'    => $this->serializeRole($role),
        ]);
    }

    public function storeRole(Request $request): JsonResponse
    {
        $isSystemAdminRole = $this->isSystemAdminRoleName((string) $request->input('name'));
        if ($isSystemAdminRole && ! $this->isSystemAdministrator($request->user())) {
            return $this->forbiddenSystemRoleChange();
        }
        if ($isSystemAdminRole && ! $request->boolean('active', true)) {
            return $this->systemRoleConflict('System administrator roles must remain active.');
        }

        $validator = Validator::make($request->all(), [
            'name'             => 'required|string|max:255|unique:roles,name',
            'group'            => 'nullable|string|max:255',
            'description'      => 'nullable|string|max:1000',
            'active'           => 'nullable|boolean',
            'permission_ids'   => 'nullable|array',
            'permission_ids.*' => 'integer|exists:permissions,id',
        ]);

        if ($validator->fails()) {
            return $this->validationError($validator->errors());
        }

        $role = DB::transaction(function () use ($request) {
            $role = Role::create([
                'name'        => $request->input('name'),
                'group'       => $request->input('group'),
                'description' => $request->input('description'),
                'active'      => $request->boolean('active', true),
            ]);

            $role->permissions()->sync($request->input('permission_ids', []));
            return $role;
        });

        return response()->json([
            'success' => true,
            'message' => 'Role created successfully',
            'data'    => $this->serializeRole($role->load('permissions')),
        ], 201);
    }

    public function updateRole(Request $request, int $roleId): JsonResponse
    {
        $role = Role::findOrFail($roleId);
        $isProtectedRole = $this->isSystemAdminRoleName($role->name);
        $becomesProtectedRole = $this->isSystemAdminRoleName((string) $request->input('name'));

        if (($isProtectedRole || $becomesProtectedRole)
            && ! $this->isSystemAdministrator($request->user())) {
            return $this->forbiddenSystemRoleChange();
        }
        if ($isProtectedRole && (string) $request->input('name') !== $role->name) {
            return $this->systemRoleConflict('System administrator role names cannot be changed.');
        }
        if (($isProtectedRole || $becomesProtectedRole)
            && $request->has('active') && ! $request->boolean('active')) {
            return $this->systemRoleConflict('System administrator roles must remain active.');
        }

        $validator = Validator::make($request->all(), [
            'name'             => 'required|string|max:255|unique:roles,name,' . $role->id,
            'group'            => 'nullable|string|max:255',
            'description'      => 'nullable|string|max:1000',
            'active'           => 'nullable|boolean',
            'permission_ids'   => 'nullable|array',
            'permission_ids.*' => 'integer|exists:permissions,id',
        ]);

        if ($validator->fails()) {
            return $this->validationError($validator->errors());
        }

        DB::transaction(function () use ($request, $role) {
            $role->fill([
                'name'        => $request->input('name'),
                'group'       => $request->input('group'),
                'description' => $request->input('description'),
                'active'      => $request->boolean('active', $role->active),
            ])->save();

            if ($request->has('permission_ids')) {
                $role->permissions()->sync($request->input('permission_ids', []));
            }
        });

        return response()->json([
            'success' => true,
            'message' => 'Role updated successfully',
            'data'    => $this->serializeRole($role->fresh()->load('permissions')),
        ]);
    }

    public function destroyRole(Request $request, int $roleId): JsonResponse
    {
        $role = Role::findOrFail($roleId);
        if ($this->isSystemAdminRoleName($role->name)) {
            if (! $this->isSystemAdministrator($request->user())) {
                return $this->forbiddenSystemRoleChange();
            }
            return $this->systemRoleConflict('System administrator roles cannot be deleted.');
        }

        DB::transaction(function () use ($role) {
            $role->permissions()->detach();
            $role->users()->detach();
            $role->delete();
        });

        return response()->json([
            'success' => true,
            'message' => 'Role deleted successfully',
        ]);
    }

    /* ========================== PERMISSIONS ========================= */

    public function permissions(): JsonResponse
    {
        $permissions = Permission::orderBy('group')->orderBy('name')->get();

        return response()->json([
            'success' => true,
            'data'    => $permissions->map(fn (Permission $p) => $this->serializePermission($p)),
        ]);
    }

    public function storePermission(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'name'        => 'required|string|max:255|unique:permissions,name',
            'group'       => 'nullable|string|max:255',
            'description' => 'nullable|string|max:1000',
            'active'      => 'nullable|boolean',
        ]);

        if ($validator->fails()) {
            return $this->validationError($validator->errors());
        }

        $perm = Permission::create([
            'name'        => $request->input('name'),
            'group'       => $request->input('group'),
            'description' => $request->input('description'),
            'active'      => $request->boolean('active', true),
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Permission created successfully',
            'data'    => $this->serializePermission($perm),
        ], 201);
    }

    public function updatePermission(Request $request, int $permissionId): JsonResponse
    {
        $perm = Permission::findOrFail($permissionId);

        $validator = Validator::make($request->all(), [
            'name'        => 'required|string|max:255|unique:permissions,name,' . $perm->id,
            'group'       => 'nullable|string|max:255',
            'description' => 'nullable|string|max:1000',
            'active'      => 'nullable|boolean',
        ]);

        if ($validator->fails()) {
            return $this->validationError($validator->errors());
        }

        $perm->fill([
            'name'        => $request->input('name'),
            'group'       => $request->input('group'),
            'description' => $request->input('description'),
            'active'      => $request->boolean('active', $perm->active),
        ])->save();

        return response()->json([
            'success' => true,
            'message' => 'Permission updated successfully',
            'data'    => $this->serializePermission($perm),
        ]);
    }

    public function destroyPermission(int $permissionId): JsonResponse
    {
        $perm = Permission::findOrFail($permissionId);
        $perm->roles()->detach();
        $perm->delete();

        return response()->json([
            'success' => true,
            'message' => 'Permission deleted successfully',
        ]);
    }

    /* ============================= USERS =========================== */

    /**
     * IMPORTANT: no `roles.permissions` nested eager load here.
     * Permissions are resolved per-user via User::resolvePermissions()
     * inside serializeUser(). This avoids the `addEagerConstraints`
     * clash with the User model's Collection-returning resolver.
     */
    public function bannedUsers(Request $request): JsonResponse
    {
        $users = User::with(['roles', 'banHistories.performer:id,name'])
            ->whereIn('status', ['banned', 'suspended', 'inactive'])
            ->orWhereNotNull('banned_at')
            ->orderByDesc('banned_at')
            ->get();

        return response()->json([
            'success' => true,
            'data'    => $users->map(function (User $u) {
                $serialized = $this->serializeUser($u);
                $serialized['ban_history'] = $u->banHistories;
                return $serialized;
            }),
        ]);
    }

    public function users(Request $request): JsonResponse
    {
        $caller = $request->user();
        $query = User::with(['roles', 'company', 'branch'])->orderBy('name');

        // Non-global-admin callers are strictly confined to their company
        if ($caller && !\App\Services\TenantContext::canSwitchCompany($caller) && $caller->company_id) {
            $query->where('company_id', $caller->company_id);
        }

        $users = $query->get();

        return response()->json([
            'success' => true,
            'data'    => $users->map(fn (User $u) => $this->serializeUser($u)),
        ]);
    }

    public function showUser(int $userId): JsonResponse
    {
        $user = User::with(['roles', 'company', 'branch'])->findOrFail($userId);
        $caller = request()->user();

        // Enforce company isolation
        if ($caller && !\App\Services\TenantContext::canSwitchCompany($caller) && $caller->company_id) {
            if ($user->company_id && (int) $user->company_id !== (int) $caller->company_id) {
                abort(403, 'Unauthorized company access.');
            }
        }

        return response()->json([
            'success' => true,
            'data'    => $this->serializeUser($user),
        ]);
    }

    public function storeUser(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'name'             => 'required|string|max:255',
            'email'            => 'required|email|unique:users,email',
            'password'         => 'required|string|min:6',
            'phone'            => 'nullable|string|max:50',
            'company_id'       => 'nullable|integer|exists:companies,id',
            'branch_id'        => 'nullable|integer|exists:branches,id',
            'role_ids'         => 'nullable|array',
            'role_ids.*'       => 'integer|exists:roles,id',
            'permission_ids'   => 'nullable|array',
            'permission_ids.*' => 'integer|exists:permissions,id',
        ]);

        if ($validator->fails()) {
            return $this->validationError($validator->errors());
        }

        if ($this->systemRoleAssignmentDenied($request, $request->input('role_ids', []))) {
            return $this->forbiddenSystemRoleChange();
        }

        $tenantError = $this->validateTenantAssignment($request);
        if ($tenantError) {
            return $tenantError;
        }

        $user = DB::transaction(function () use ($request) {
            $user = User::create([
                'name'     => $request->input('name'),
                'email'    => $request->input('email'),
                'password' => Hash::make($request->input('password')),
                'phone'    => $request->input('phone'),
                'company_id' => $request->input('company_id'),
                'branch_id' => $request->input('branch_id'),
            ]);

            if ($request->has('role_ids')) {
                $user->roles()->sync($request->input('role_ids', []));
            }

            AuditLogger::log(
                'User Management',
                'User Created',
                'info',
                "User {$user->email} created with Co: " . ($user->company_id ?: 'NULL') . ", Br: " . ($user->branch_id ?: 'NULL'),
                'User',
                $user->id,
                $user->company_id,
                $user->branch_id,
                null,
                $request->user(),
                $request
            );

            return $user;
        });

        return response()->json([
            'success' => true,
            'message' => 'User created successfully',
            'data'    => $this->serializeUser($user->load(['roles', 'company', 'branch'])),
        ], 201);
    }

    public function updateUser(Request $request, int $userId): JsonResponse
    {
        $user = User::findOrFail($userId);
        if ($this->hasSystemAdminRole($user) && ! $this->isSystemAdministrator($request->user())) {
            return $this->forbiddenSystemRoleChange();
        }

        $validator = Validator::make($request->all(), [
            'name'       => 'sometimes|string|max:255',
            'email'      => 'sometimes|email|unique:users,email,' . $user->id,
            'password'   => 'sometimes|nullable|string|min:6',
            'phone'      => 'sometimes|nullable|string|max:50',
            'company_id' => 'sometimes|nullable|integer|exists:companies,id',
            'branch_id'  => 'sometimes|nullable|integer|exists:branches,id',
            'role_ids'   => 'nullable|array',
            'role_ids.*' => 'integer|exists:roles,id',
        ]);

        if ($validator->fails()) {
            return $this->validationError($validator->errors());
        }

        if ($request->has('role_ids')) {
            $roleIds = (array) $request->input('role_ids', []);
            if ($this->systemRoleAssignmentDenied($request, $roleIds)) {
                return $this->forbiddenSystemRoleChange();
            }
            if ($this->removesLastSystemAdministrator($user, $roleIds)) {
                return $this->lastAdministratorConflict();
            }
        }

        $tenantError = $this->validateTenantAssignment($request, $user);
        if ($tenantError) {
            return $tenantError;
        }

        $oldCo = $user->company_id;
        $oldBr = $user->branch_id;

        DB::transaction(function () use ($request, $user, $oldCo, $oldBr) {
            $data = $request->only(['name', 'email', 'phone', 'company_id', 'branch_id']);

            if ($request->filled('password')) {
                $data['password'] = Hash::make($request->input('password'));
            }

            $user->fill($data)->save();

            if ($request->has('role_ids')) {
                $user->roles()->sync($request->input('role_ids', []));
            }

            $user->flushPermissionCache();

            // Detect company or branch assignment change
            $assignmentChanged = (array_key_exists('company_id', $data) && (int) $data['company_id'] !== (int) $oldCo)
                || (array_key_exists('branch_id', $data) && (int) $data['branch_id'] !== (int) $oldBr);

            if ($assignmentChanged) {
                AuditLogger::log(
                    'User Management',
                    'User Tenant Assignment Changed',
                    'warning',
                    "User {$user->email} assignment changed from Co: " . ($oldCo ?: 'NULL') . ", Br: " . ($oldBr ?: 'NULL') . " to Co: " . ($user->company_id ?: 'NULL') . ", Br: " . ($user->branch_id ?: 'NULL'),
                    'User',
                    $user->id,
                    ['company_id' => $oldCo, 'branch_id' => $oldBr],
                    ['company_id' => $user->company_id, 'branch_id' => $user->branch_id],
                    'Administrator updated facility assignment',
                    $request->user(),
                    $request
                );

                // Invalidate all active sessions for this user so old tenant context cannot continue
                $user->sessions()->where('is_active', true)->update([
                    'is_active'         => false,
                    'revoked_at'        => now(),
                    'revocation_reason' => 'Tenant assignment updated by administrator',
                ]);
                $user->tokens()->delete();
            }
        });

        return response()->json([
            'success' => true,
            'message' => 'User updated successfully',
            'data'    => $this->serializeUser($user->fresh()->load(['roles', 'company', 'branch'])),
        ]);
    }

    public function destroyUser(Request $request, int $userId): JsonResponse
    {
        $user = User::findOrFail($userId);

        if ($this->hasSystemAdminRole($user) && ! $this->isSystemAdministrator($request->user())) {
            return $this->forbiddenSystemRoleChange();
        }
        if ($this->removesLastSystemAdministrator($user, [])) {
            return $this->lastAdministratorConflict();
        }

        if ($request->user()->id === $user->id) {
            return response()->json([
                'success' => false,
                'message' => 'You cannot delete your own account.',
            ], 422);
        }

        DB::transaction(function () use ($user) {
            $user->roles()->detach();
            $user->tokens()->delete();
            $user->delete();
        });

        return response()->json([
            'success' => true,
            'message' => 'User deleted successfully',
        ]);
    }

    public function assignRolesToUser(Request $request, int $userId): JsonResponse
    {
        $user = User::findOrFail($userId);
        if ($this->hasSystemAdminRole($user) && ! $this->isSystemAdministrator($request->user())) {
            return $this->forbiddenSystemRoleChange();
        }

        $validator = Validator::make($request->all(), [
            'role_ids'   => 'required|array',
            'role_ids.*' => 'integer|exists:roles,id',
        ]);

        if ($validator->fails()) {
            return $this->validationError($validator->errors());
        }

        $roleIds = (array) $request->input('role_ids', []);
        if ($this->systemRoleAssignmentDenied($request, $roleIds)) {
            return $this->forbiddenSystemRoleChange();
        }
        if ($this->removesLastSystemAdministrator($user, $roleIds)) {
            return $this->lastAdministratorConflict();
        }

        $user->roles()->sync($roleIds);
        $user->flushPermissionCache();

        return response()->json([
            'success' => true,
            'message' => 'Roles assigned successfully',
            'data'    => $this->serializeUser($user->fresh()->load('roles')),
        ]);
    }

    /* ==================== DEBUG / SELF INSPECTION ================== */

    public function myPermissions(Request $request): JsonResponse
    {
        $user = $request->user()->load('roles');
        $permissions = $user->resolvePermissions();

        return response()->json([
            'success' => true,
            'data' => [
                'roles'            => $user->roles->pluck('name')->values(),
                'permissions'      => $permissions->map(fn ($p) => [
                    'id' => $p->id, 'name' => $p->name, 'group' => $p->group,
                ])->values(),
                'permission_names' => $permissions->pluck('name')->values(),
                'permission_ids'   => $permissions->pluck('id')->values(),
            ],
        ]);
    }

    /* =================== USER BAN, UNBAN & SESSIONS ================== */

    public function banUser(Request $request, int $userId): JsonResponse
    {
        $user = User::findOrFail($userId);
        $admin = $request->user();

        // Prevent self-ban
        if ($admin->id === $user->id) {
            return response()->json([
                'success' => false,
                'message' => 'You cannot ban or suspend your own account.',
            ], 422);
        }

        // Emergency protection: cannot ban the last active system administrator
        if ($this->hasSystemAdminRole($user)) {
            $otherActiveAdmins = User::query()
                ->whereKeyNot($user->id)
                ->where('status', 'active')
                ->whereHas('roles', fn ($q) => $q->whereIn('roles.name', self::SYSTEM_ADMIN_ROLES))
                ->exists();

            if (! $otherActiveAdmins) {
                return response()->json([
                    'success' => false,
                    'message' => 'Emergency Protection: You cannot ban the last active system administrator.',
                ], 409);
            }
        }

        $validator = Validator::make($request->all(), [
            'reason'        => 'required|string|max:1000',
            'action'        => 'required|in:ban,suspend,deactivate',
            'duration_days' => 'nullable|integer|min:1|max:3650',
        ]);

        if ($validator->fails()) {
            return $this->validationError($validator->errors());
        }

        $action = $request->input('action');
        $reason = $request->input('reason');
        $durationDays = $request->input('duration_days');
        $bannedUntil = $durationDays ? now()->addDays($durationDays) : null;

        DB::transaction(function () use ($user, $admin, $action, $reason, $durationDays, $bannedUntil) {
            // Update user status
            $status = $action === 'suspend' ? 'suspended' : ($action === 'deactivate' ? 'inactive' : 'banned');
            $user->update([
                'status'            => $status,
                'banned_at'         => now(),
                'banned_until'      => $bannedUntil,
                'banned_reason'     => $reason,
                'banned_by_user_id' => $admin->id,
            ]);

            // Invalidate all active Sanctum tokens immediately
            $user->tokens()->delete();

            // Revoke all active sessions
            UserSession::where('user_id', $user->id)
                ->where('is_active', true)
                ->update([
                    'is_active'         => false,
                    'revoked_at'        => now(),
                    'revocation_reason' => "Account {$status} by administrator {$admin->name}: {$reason}",
                ]);

            // Record ban history
            UserBanHistory::create([
                'user_id'       => $user->id,
                'action'        => $action,
                'reason'        => $reason,
                'duration_days' => $durationDays,
                'expires_at'    => $bannedUntil,
                'performed_by'  => $admin->id,
            ]);
        });

        AuditLogger::log(
            'User Management',
            "User {$action}",
            'warning',
            "Administrator {$admin->name} applied {$action} to user {$user->email}. Reason: {$reason}",
            'User',
            $user->id,
            null,
            ['status' => $user->status, 'banned_until' => $bannedUntil],
            $reason,
            $admin,
            $request
        );

        return response()->json([
            'success' => true,
            'message' => "User account has been {$user->status} successfully.",
            'data'    => $this->serializeUser($user->fresh()->load('roles')),
        ]);
    }

    public function unbanUser(Request $request, int $userId): JsonResponse
    {
        $user = User::findOrFail($userId);
        $admin = $request->user();

        $reason = $request->input('reason', 'Administrative reactivation');

        DB::transaction(function () use ($user, $admin, $reason) {
            $user->update([
                'status'             => 'active',
                'banned_at'          => null,
                'banned_until'       => null,
                'banned_reason'      => null,
                'banned_by_user_id'  => null,
                'failed_login_count' => 0,
                'lockout_until'      => null,
            ]);

            UserBanHistory::create([
                'user_id'      => $user->id,
                'action'       => 'unban',
                'reason'       => $reason,
                'performed_by' => $admin->id,
            ]);
        });

        AuditLogger::log(
            'User Management',
            'User Unban',
            'success',
            "Administrator {$admin->name} unbanned user {$user->email}",
            'User',
            $user->id,
            null,
            ['status' => 'active'],
            $reason,
            $admin,
            $request
        );

        return response()->json([
            'success' => true,
            'message' => 'User account has been unbanned and restored to active status.',
            'data'    => $this->serializeUser($user->fresh()->load('roles')),
        ]);
    }

    public function resetLockout(Request $request, int $userId): JsonResponse
    {
        $user = User::findOrFail($userId);
        $admin = $request->user();

        $user->update([
            'failed_login_count' => 0,
            'lockout_until'      => null,
        ]);

        AuditLogger::log(
            'User Management',
            'Reset Lockout',
            'info',
            "Failed login lockout reset for user {$user->email} by admin {$admin->name}",
            'User',
            $user->id,
            null,
            null,
            'Reset lockout restrictions',
            $admin,
            $request
        );

        return response()->json([
            'success' => true,
            'message' => 'User lockout and failed attempt counters have been reset.',
            'data'    => $this->serializeUser($user->fresh()->load('roles')),
        ]);
    }

    public function forceLogoutUser(Request $request, int $userId): JsonResponse
    {
        $user = User::findOrFail($userId);
        $admin = $request->user();

        $user->tokens()->delete();
        $count = UserSession::where('user_id', $user->id)
            ->where('is_active', true)
            ->update([
                'is_active'         => false,
                'revoked_at'        => now(),
                'revocation_reason' => "Force logout by admin {$admin->name}",
            ]);

        AuditLogger::log(
            'User Management',
            'Force Logout',
            'warning',
            "Administrator {$admin->name} forced logout on all devices for user {$user->email}",
            'User',
            $user->id,
            null,
            null,
            'Force logout from all devices',
            $admin,
            $request
        );

        return response()->json([
            'success' => true,
            'message' => "User has been logged out from all devices ({$count} sessions revoked).",
        ]);
    }

    public function userSecurityOverview(int $userId): JsonResponse
    {
        $user = User::with(['roles', 'banHistories.performer:id,name'])->findOrFail($userId);

        $activeSessions = UserSession::where('user_id', $user->id)
            ->where('is_active', true)
            ->orderByDesc('last_activity_at')
            ->get();

        $recentLogins = \App\Models\LoginAttempt::where('user_id', $user->id)
            ->orderByDesc('created_at')
            ->limit(15)
            ->get();

        return response()->json([
            'success' => true,
            'data'    => [
                'user'            => $this->serializeUser($user),
                'active_sessions' => $activeSessions,
                'ban_history'     => $user->banHistories,
                'recent_logins'   => $recentLogins,
            ],
        ]);
    }

    /* ============================ HELPERS ========================== */

    private function serializeRole(Role $role): array
    {
        return [
            'id'               => $role->id,
            'name'             => $role->name,
            'group'            => $role->group,
            'description'      => $role->description,
            'active'           => $role->active,
            'permissions'      => $role->permissions->pluck('id')->values(),
            'permission_names' => $role->permissions->pluck('name')->values(),
            'users_count'      => $role->users()->count(),
            'created_at'       => $role->created_at,
            'updated_at'       => $role->updated_at,
        ];
    }

    private function serializePermission(Permission $p): array
    {
        return [
            'id'          => $p->id,
            'name'        => $p->name,
            'group'       => $p->group,
            'description' => $p->description,
            'active'      => $p->active,
            'created_at'  => $p->created_at,
            'updated_at'  => $p->updated_at,
        ];
    }

    /**
     * Validate company and branch assignment consistency for store and update.
     */
    private function validateTenantAssignment(Request $request, ?User $existingUser = null): ?JsonResponse
    {
        $hasCompany = $request->filled('company_id');
        $hasBranch = $request->filled('branch_id');

        $companyId = $hasCompany ? (int) $request->input('company_id') : $existingUser?->company_id;
        $branchId = $hasBranch ? (int) $request->input('branch_id') : ($request->has('branch_id') ? null : $existingUser?->branch_id);

        if ($branchId) {
            $branch = \App\Models\Branch::find($branchId);
            if (!$branch || !$branch->active) {
                return response()->json([
                    'message' => 'The selected branch is invalid or inactive.',
                    'errors'  => ['branch_id' => ['The selected branch is invalid or inactive.']],
                ], 422);
            }

            if ($companyId && (int) $branch->company_id !== (int) $companyId) {
                return response()->json([
                    'message' => 'The selected branch does not belong to the selected company.',
                    'errors'  => ['branch_id' => ['The selected branch does not belong to the selected company.']],
                ], 422);
            }
        }

        if ($companyId) {
            $company = \App\Models\Company::find($companyId);
            if (!$company || !$company->active) {
                return response()->json([
                    'message' => 'The selected company is invalid or inactive.',
                    'errors'  => ['company_id' => ['The selected company is invalid or inactive.']],
                ], 422);
            }
        }

        return null;
    }

    private function serializeUser(User $user): array
    {
        $user->loadMissing(['company', 'branch']);
        // Renamed resolver — no clash with eager-loading.
        $permissions = $user->resolvePermissions();

        return [
            'id'                    => $user->id,
            'name'                  => $user->name,
            'email'                 => $user->email,
            'phone'                 => $user->phone,
            'status'                => $user->status ?? 'active',
            'banned_at'             => $user->banned_at?->toISOString(),
            'banned_until'          => $user->banned_until?->toISOString(),
            'banned_reason'         => $user->banned_reason,
            'failed_login_count'    => (int) ($user->failed_login_count ?? 0),
            'lockout_until'         => $user->lockout_until?->toISOString(),
            'last_login_at'         => $user->last_login_at?->toISOString(),
            'last_login_ip'         => $user->last_login_ip,
            'active_sessions_count' => $user->activeSessions()->count(),
            'company_id'            => $user->company_id,
            'branch_id'             => $user->branch_id,
            'company_name'          => $user->company?->name,
            'company_code'          => $user->company?->code,
            'branch_name'           => $user->branch?->name,
            'branch_code'           => $user->branch?->code,
            'tenant_scope'          => \App\Services\TenantContext::getScopeType($user),
            'can_switch_context'    => \App\Services\TenantContext::canSwitchContext($user),
            'two_factor_enabled'    => $user->hasTwoFactorEnabled(),
            'email_verified_at'     => $user->email_verified_at,
            'roles' => $user->roles->map(fn ($r) => [
                'id'    => $r->id,
                'name'  => $r->name,
                'group' => $r->group,
            ])->values(),
            'role_names'            => $user->roles->pluck('name')->values(),
            'permission_names'      => $permissions->pluck('name')->values(),
            'permission_ids'        => $permissions->pluck('id')->values(),
            'created_at'            => $user->created_at,
            'updated_at'            => $user->updated_at,
        ];
    }

    private function validationError($errors): JsonResponse
    {
        return response()->json([
            'success' => false,
            'message' => 'Validation failed',
            'errors'  => $errors,
        ], 422);
    }

    private function isSystemAdminRoleName(string $name): bool
    {
        return in_array($name, self::SYSTEM_ADMIN_ROLES, true);
    }

    private function isSystemAdministrator(?User $user): bool
    {
        return $user !== null && $user->roles()
            ->whereIn('name', self::SYSTEM_ADMIN_ROLES)
            ->exists();
    }

    private function hasSystemAdminRole(User $user): bool
    {
        return $user->roles()->whereIn('name', self::SYSTEM_ADMIN_ROLES)->exists();
    }

    private function systemRoleAssignmentDenied(Request $request, array $roleIds): bool
    {
        if ($this->isSystemAdministrator($request->user()) || empty($roleIds)) {
            return false;
        }

        return Role::query()
            ->whereIn('id', $roleIds)
            ->whereIn('name', self::SYSTEM_ADMIN_ROLES)
            ->exists();
    }

    private function removesLastSystemAdministrator(User $user, array $roleIds): bool
    {
        if (! $this->hasSystemAdminRole($user)) {
            return false;
        }

        $willRemainAdministrator = Role::query()
            ->whereIn('id', $roleIds)
            ->whereIn('name', self::SYSTEM_ADMIN_ROLES)
            ->exists();

        if ($willRemainAdministrator) {
            return false;
        }

        return ! User::query()
            ->whereKeyNot($user->id)
            ->whereHas('roles', fn ($query) => $query->whereIn('roles.name', self::SYSTEM_ADMIN_ROLES))
            ->exists();
    }

    private function forbiddenSystemRoleChange(): JsonResponse
    {
        return response()->json([
            'success' => false,
            'message' => 'You do not have permission to modify system administrator access.',
        ], 403);
    }

    private function lastAdministratorConflict(): JsonResponse
    {
        return response()->json([
            'success' => false,
            'message' => 'At least one system administrator must retain access.',
        ], 409);
    }

    private function systemRoleConflict(string $message): JsonResponse
    {
        return response()->json([
            'success' => false,
            'message' => $message,
        ], 409);
    }
}