<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Warehouse;
use App\Services\TenantContext;
use Illuminate\Http\Request;

class WarehouseController extends Controller
{
    public function index(Request $request)
    {
        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            $request->filled('company_id') ? (int) $request->input('company_id') : null,
            ($request->filled('branch_id') && $request->input('branch_id') !== 'all') ? (int) $request->input('branch_id') : null
        );

        $query = Warehouse::with(['company', 'branch'])->orderBy('name');

        if ($scopedCompanyId !== null) {
            $query->where('company_id', $scopedCompanyId);
        }
        if ($scopedBranchId !== null) {
            $query->where('branch_id', $scopedBranchId);
        }

        return $query->paginate(15);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'company_id' => 'required|exists:companies,id',
            'branch_id'  => 'required|exists:branches,id',
            'name'       => 'required|string|max:255',
            'code'       => 'nullable|string|max:100',
            'location'   => 'nullable|string',
            'active'     => 'boolean',
        ]);

        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            (int) $data['company_id'],
            (int) $data['branch_id']
        );
        if ($scopedCompanyId !== null) {
            $data['company_id'] = $scopedCompanyId;
        }
        if ($scopedBranchId !== null) {
            $data['branch_id'] = $scopedBranchId;
        }

        return Warehouse::create($data);
    }

    public function show(Warehouse $warehouse)
    {
        TenantContext::authorize($warehouse);
        return $warehouse->load(['company', 'branch']);
    }

    public function update(Request $request, Warehouse $warehouse)
    {
        TenantContext::authorize($warehouse);

        $data = $request->validate([
            'company_id' => 'required|exists:companies,id',
            'branch_id'  => 'required|exists:branches,id',
            'name'       => 'required|string|max:255',
            'code'       => 'nullable|string|max:100',
            'location'   => 'nullable|string',
            'active'     => 'boolean',
        ]);

        [$scopedCompanyId, $scopedBranchId] = TenantContext::resolveScope(
            (int) $data['company_id'],
            (int) $data['branch_id']
        );
        if ($scopedCompanyId !== null) {
            $data['company_id'] = $scopedCompanyId;
        }
        if ($scopedBranchId !== null) {
            $data['branch_id'] = $scopedBranchId;
        }

        $warehouse->update($data);

        return $warehouse;
    }

    public function destroy(Warehouse $warehouse)
    {
        TenantContext::authorize($warehouse);
        $warehouse->delete();

        return response()->noContent();
    }
}
