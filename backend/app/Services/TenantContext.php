<?php

namespace App\Services;

use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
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
        $isAdmin = $user && ($user->hasRole('Admin') || $user->hasRole('Super Admin'));

        // If user is not admin and has an assigned company:
        if (!$isAdmin && $user?->company_id) {
            if ($requestedCompanyId !== null && (int) $requestedCompanyId !== (int) $user->company_id) {
                abort(403, 'Unauthorized company access.');
            }
            $companyId = (int) $user->company_id;
        } else {
            $companyId = $requestedCompanyId ?: ($user?->company_id ?: null);
        }

        // If user is not admin and has an assigned branch:
        if (!$isAdmin && $user?->branch_id) {
            if ($requestedBranchId !== null && (int) $requestedBranchId !== (int) $user->branch_id) {
                abort(403, 'Unauthorized branch access.');
            }
            $branchId = (int) $user->branch_id;
        } else {
            $branchId = $requestedBranchId;
        }

        return [$companyId, $branchId];
    }

    /**
     * Authorize that an Eloquent model belongs to the authenticated user's tenant scope.
     * Throws HTTP 403 on tenant violation.
     */
    public static function authorize(Model $model, ?User $user = null): void
    {
        $user = $user ?? Auth::user();
        if (!$user) {
            abort(401, 'Unauthenticated.');
        }

        if ($user->hasRole('Admin') || $user->hasRole('Super Admin')) {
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

        if ($user->hasRole('Admin') || $user->hasRole('Super Admin')) {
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
}
