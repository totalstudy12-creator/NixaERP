<?php

namespace App\Services;

use App\Models\Branch;
use App\Models\Company;
use App\Models\User;
use App\Models\UserSession;
use App\Models\Warehouse;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class TenantContext
{
    /**
     * Resolves and validates company and branch for the current request.
     * Enforces deny-by-default multi-tenant isolation.
     *
     * @param int|null $requestedCompanyId
     * @param int|null $requestedBranchId
     * @param User|null $user
     * @return array{0: int|null, 1: int|null} [companyId, branchId]
     */
    public static function resolveScope(?int $requestedCompanyId = null, ?int $requestedBranchId = null, ?User $user = null): array
    {
        $user = $user ?? Auth::user();
        if (!$user) {
            if (app()->runningUnitTests() || app()->runningInConsole()) {
                return [$requestedCompanyId, $requestedBranchId];
            }
            abort(401, 'Unauthenticated.');
        }

        $scopeType = self::getScopeType($user);

        // 1. GLOBAL SCOPE (Super Admin / Global Multi-Tenant Access)
        if ($scopeType === 'global') {
            $companyId = $requestedCompanyId;
            $branchId = $requestedBranchId;

            // If not provided in request parameters, check session context or request headers
            if ($companyId === null) {
                $session = self::getActiveSession($user);
                $headerCo = request()->header('X-Company-Id');
                $companyId = $headerCo ? (int) $headerCo : ($session?->active_company_id ?: $user->company_id);
            }

            if ($branchId === null) {
                $session = self::getActiveSession($user);
                $headerBr = request()->header('X-Branch-Id');
                $branchId = $headerBr ? (int) $headerBr : ($session?->active_branch_id ?: $user->branch_id);
            }

            // Validate branch belongs to company if both are resolved
            if ($companyId && $branchId) {
                $branch = Branch::find($branchId);
                if ($branch && (int) $branch->company_id !== (int) $companyId) {
                    abort(422, 'Selected branch does not belong to the selected company.');
                }
            }

            return [$companyId ? (int) $companyId : null, $branchId ? (int) $branchId : null];
        }

        // 2. COMPANY SCOPE (Company Admin / Multi-Branch Company Access)
        if ($scopeType === 'company') {
            if (!$user->company_id) {
                abort(403, 'User account is missing an assigned company.');
            }

            $assignedCompanyId = (int) $user->company_id;

            // Reject any attempt to spoof or query another company
            if ($requestedCompanyId !== null && (int) $requestedCompanyId !== $assignedCompanyId) {
                abort(403, 'Unauthorized company access. You can only access your assigned company.');
            }

            $companyId = $assignedCompanyId;

            // Check if user has permission to switch branches within company
            $canSwitchBranch = self::canSwitchBranch($user);
            if ($canSwitchBranch) {
                $session = self::getActiveSession($user);
                $headerBr = request()->header('X-Branch-Id');
                $branchId = $requestedBranchId ?? ($headerBr ? (int) $headerBr : ($session?->active_branch_id ?: $user->branch_id));

                if ($branchId !== null) {
                    $branch = Branch::find($branchId);
                    if (!$branch || (int) $branch->company_id !== $assignedCompanyId) {
                        abort(403, 'Unauthorized branch access. Branch does not belong to your company.');
                    }
                }
            } else {
                $branchId = $user->branch_id ? (int) $user->branch_id : null;
                if ($requestedBranchId !== null && $branchId !== null && (int) $requestedBranchId !== $branchId) {
                    abort(403, 'Unauthorized branch access.');
                }
            }

            return [$companyId, $branchId ? (int) $branchId : null];
        }

        // 3. BRANCH / COMPANY-ASSIGNED SCOPE (Standard Employee / Staff / Branch Manager)
        // Strictly locked to assigned company and branch (if branch is assigned)
        $assignedCompanyId = (int) ($user->company_id ?: 0);
        $assignedBranchId = $user->branch_id ? (int) $user->branch_id : null;

        if (!$assignedCompanyId) {
            abort(403, 'Your account does not have an assigned company. Please contact your administrator.');
        }

        // Reject client-supplied values that do not match the assigned context
        if ($requestedCompanyId !== null && (int) $requestedCompanyId !== $assignedCompanyId) {
            abort(403, 'Unauthorized company access. You are locked to your assigned company.');
        }

        if ($assignedBranchId !== null && $requestedBranchId !== null && (int) $requestedBranchId !== $assignedBranchId) {
            abort(403, 'Unauthorized branch access. You are locked to your assigned branch.');
        }

        return [$assignedCompanyId, $assignedBranchId ?: ($requestedBranchId ? (int) $requestedBranchId : null)];
    }

    /**
     * Determine the user's tenant scope type: 'global', 'company', or 'branch'.
     */
    public static function getScopeType(?User $user = null): string
    {
        $user = $user ?? Auth::user();
        if (!$user) {
            return (app()->runningUnitTests() || app()->runningInConsole()) ? 'global' : 'branch';
        }

        // Super Admin / Admin roles or explicit global permission
        if ($user->hasRole('Super Admin') || $user->hasRole('Admin') || $user->hasPermission('tenant.context.global')) {
            return 'global';
        }

        // Company Admin or explicit company scope permission
        if ($user->hasRole('Company Admin') || $user->hasPermission('tenant.context.company')) {
            return 'company';
        }

        // Unassigned system user (has neither company nor branch)
        if (!$user->company_id && !$user->branch_id) {
            return 'global';
        }

        return 'branch';
    }

    /**
     * Check if user is authorized to switch tenant context (company or branch).
     */
    public static function canSwitchContext(?User $user = null): bool
    {
        $user = $user ?? Auth::user();
        if (!$user) return false;

        return self::canSwitchCompany($user) || self::canSwitchBranch($user);
    }

    /**
     * Check if user can switch companies.
     */
    public static function canSwitchCompany(?User $user = null): bool
    {
        $user = $user ?? Auth::user();
        if (!$user) return false;

        return $user->hasRole('Super Admin')
            || $user->hasRole('Admin')
            || $user->hasPermission('tenant.context.global');
    }

    /**
     * Check if user can switch branches within their authorized company.
     */
    public static function canSwitchBranch(?User $user = null): bool
    {
        $user = $user ?? Auth::user();
        if (!$user) return false;

        if (self::canSwitchCompany($user)) {
            return true;
        }

        return $user->hasRole('Company Admin')
            || $user->hasPermission('tenant.context.switch')
            || $user->hasPermission('tenant.branch.view')
            || $user->hasPermission('tenant.context.company');
    }

    /**
     * Validate that a user has a safe and consistent company/branch assignment.
     * Denies access if assignments are missing, inactive, or mismatched.
     *
     * @param User $user
     * @return array{valid: bool, message: string|null, code: string|null}
     */
    public static function validateUserAssignment(User $user): array
    {
        // Global administrators can operate without fixed assignments
        if ($user->hasRole('Super Admin') || $user->hasRole('Admin') || $user->hasPermission('tenant.context.global')) {
            return ['valid' => true, 'message' => null, 'code' => null];
        }

        // Non-admin regular users MUST have an assigned company
        if (!$user->company_id) {
            return [
                'valid'   => false,
                'message' => 'Your account does not have an assigned company. Please contact your administrator.',
                'code'    => 'MISSING_COMPANY',
            ];
        }

        $company = Company::find($user->company_id);
        if (!$company || !$company->active) {
            return [
                'valid'   => false,
                'message' => 'Your assigned company is currently inactive or not found. Please contact your administrator.',
                'code'    => 'INACTIVE_COMPANY',
            ];
        }

        // Company Admin users are allowed to operate across all branches of their company
        if ($user->hasRole('Company Admin') || $user->hasPermission('tenant.context.company')) {
            return ['valid' => true, 'message' => null, 'code' => null];
        }

        // Regular employees must have an assigned branch
        if (!$user->branch_id) {
            return [
                'valid'   => false,
                'message' => 'Your account does not have an assigned branch. Please contact your administrator.',
                'code'    => 'MISSING_BRANCH',
            ];
        }

        $branch = Branch::find($user->branch_id);
        if (!$branch || !$branch->active) {
            return [
                'valid'   => false,
                'message' => 'Your assigned branch is currently inactive or not found. Please contact your administrator.',
                'code'    => 'INACTIVE_BRANCH',
            ];
        }

        if ((int) $branch->company_id !== (int) $user->company_id) {
            return [
                'valid'   => false,
                'message' => 'Your assigned branch does not belong to your assigned company. Please contact your administrator.',
                'code'    => 'BRANCH_COMPANY_MISMATCH',
            ];
        }

        return ['valid' => true, 'message' => null, 'code' => null];
    }

    /**
     * Switch the active tenant context for the current session.
     */
    public static function switchContext(?int $companyId, ?int $branchId, ?User $user = null, ?Request $request = null): array
    {
        $user = $user ?? Auth::user();
        if (!$user) {
            abort(401, 'Unauthenticated.');
        }

        $request = $request ?? request();
        $scopeType = self::getScopeType($user);

        if (!self::canSwitchContext($user)) {
            AuditLogger::log(
                'Tenant Security',
                'Unauthorized Context Switch Attempt',
                'warning',
                "User {$user->email} attempted to switch tenant context without authorization.",
                'User',
                $user->id,
                null,
                null,
                'Missing switch permission',
                $user,
                $request
            );
            abort(403, 'You do not have permission to switch company or branch context.');
        }

        // Validate Company Switch
        if ($companyId !== null) {
            if (!self::canSwitchCompany($user) && (int) $companyId !== (int) $user->company_id) {
                AuditLogger::log(
                    'Tenant Security',
                    'Cross-Company Switch Blocked',
                    'warning',
                    "User {$user->email} attempted cross-company switch to Company #{$companyId}.",
                    'User',
                    $user->id,
                    null,
                    null,
                    'Company boundary enforcement',
                    $user,
                    $request
                );
                abort(403, 'You are not authorized to switch to another company.');
            }

            $company = Company::find($companyId);
            if (!$company || !$company->active) {
                abort(422, 'Selected company is inactive or does not exist.');
            }
        } else {
            $companyId = $user->company_id;
        }

        // Validate Branch Switch
        if ($branchId !== null) {
            if (!self::canSwitchBranch($user)) {
                abort(403, 'You are not authorized to switch branches.');
            }

            $branch = Branch::find($branchId);
            if (!$branch || !$branch->active) {
                abort(422, 'Selected branch is inactive or does not exist.');
            }

            if ($companyId && (int) $branch->company_id !== (int) $companyId) {
                abort(422, 'Selected branch does not belong to the active company.');
            }
        }

        // Persist to session bound to the active Sanctum token
        $session = self::getActiveSession($user);
        if ($session) {
            $session->update([
                'active_company_id' => $companyId,
                'active_branch_id'  => $branchId,
            ]);
        }

        AuditLogger::log(
            'Tenant Security',
            'Tenant Context Switched',
            'info',
            "User {$user->email} switched context to Co #{$companyId}, Br #" . ($branchId ?: 'ALL'),
            'UserSession',
            $session?->id,
            null,
            null,
            null,
            $user,
            $request
        );

        $activeCompany = $companyId ? Company::find($companyId) : null;
        $activeBranch = $branchId ? Branch::find($branchId) : null;

        return [
            'company_id'   => $companyId,
            'company_name' => $activeCompany?->name,
            'branch_id'    => $branchId,
            'branch_name'  => $activeBranch?->name,
            'tenant_scope' => $scopeType,
        ];
    }

    /**
     * Authorize that an Eloquent model belongs to the authenticated user's tenant scope.
     * Throws HTTP 403 on tenant violation.
     */
    public static function authorize(Model $model, ?User $user = null): void
    {
        $user = $user ?? Auth::user();
        if (!$user) {
            if (app()->runningUnitTests() || app()->runningInConsole()) {
                return;
            }
            abort(401, 'Unauthenticated.');
        }

        if ($user->hasRole('Admin') || $user->hasRole('Super Admin') || $user->hasPermission('tenant.context.global')) {
            return;
        }

        // Validate company isolation
        if ($user->company_id && isset($model->company_id) && $model->company_id !== null) {
            if ((int) $model->company_id !== (int) $user->company_id) {
                abort(403, 'Unauthorized company access.');
            }
        }

        // Validate branch isolation if user is restricted to a branch
        if ($user->branch_id && isset($model->branch_id) && $model->branch_id !== null) {
            if ((int) $model->branch_id !== (int) $user->branch_id) {
                abort(403, 'Unauthorized branch access.');
            }
        }
    }

    /**
     * Check if user can access a warehouse.
     */
    public static function canAccessWarehouse(?int $warehouseId, ?User $user = null): bool
    {
        if ($warehouseId === null) {
            return true;
        }

        $user = $user ?? Auth::user();
        if (!$user) {
            return false;
        }

        if ($user->hasRole('Admin') || $user->hasRole('Super Admin') || $user->hasPermission('tenant.context.global')) {
            return true;
        }

        $warehouse = Warehouse::find($warehouseId);
        if (!$warehouse) {
            return false;
        }

        if ($user->company_id && (int) $warehouse->company_id !== (int) $user->company_id) {
            return false;
        }

        if ($user->branch_id && $warehouse->branch_id && (int) $warehouse->branch_id !== (int) $user->branch_id) {
            return false;
        }

        return true;
    }

    /**
     * Fetch the active UserSession record for the current request's Sanctum token.
     */
    private static function getActiveSession(User $user): ?UserSession
    {
        $token = $user->currentAccessToken();
        $tokenId = ($token instanceof \Laravel\Sanctum\PersonalAccessToken) ? $token->id : null;
        if ($tokenId) {
            $session = UserSession::where('user_id', $user->id)
                ->where('sanctum_token_id', $tokenId)
                ->where('is_active', true)
                ->first();
            if ($session) {
                return $session;
            }
        }

        return UserSession::where('user_id', $user->id)
            ->where('is_active', true)
            ->latest('id')
            ->first();
    }
}
