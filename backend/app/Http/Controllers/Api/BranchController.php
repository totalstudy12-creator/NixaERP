<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Services\TenantContext;
use Illuminate\Http\Request;

class BranchController extends Controller
{
    public function index(Request $request)
    {
        $request->validate([
            'company_id' => 'nullable|integer|exists:companies,id',
        ]);

        [$scopedCompanyId] = TenantContext::resolveScope(
            $request->filled('company_id') ? (int) $request->input('company_id') : null
        );

        $query = Branch::with('company');

        if ($scopedCompanyId !== null) {
            $query->where('company_id', $scopedCompanyId);
        }

        return $query->orderBy('name')
            ->paginate(15)
            ->withQueryString();
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'company_id' => 'required|exists:companies,id',
            'name'       => 'required|string|max:255',
            'code'       => 'nullable|string|max:100',
            'address'    => 'nullable|string',
            'phone'      => 'nullable|string|max:50',
            'email'      => 'nullable|email|max:255',
            'active'     => 'boolean',
        ]);

        [$scopedCompanyId] = TenantContext::resolveScope((int) $data['company_id']);
        if ($scopedCompanyId !== null) {
            $data['company_id'] = $scopedCompanyId;
        }

        $branch = Branch::create($data);
        return $branch->load('company');
    }

    public function show(Branch $branch)
    {
        TenantContext::authorize($branch);
        return $branch->load('company');
    }

    public function update(Request $request, Branch $branch)
    {
        TenantContext::authorize($branch);

        $data = $request->validate([
            'company_id' => 'required|exists:companies,id',
            'name'       => 'required|string|max:255',
            'code'       => 'nullable|string|max:100',
            'address'    => 'nullable|string',
            'phone'      => 'nullable|string|max:50',
            'email'      => 'nullable|email|max:255',
            'active'     => 'boolean',
        ]);

        [$scopedCompanyId] = TenantContext::resolveScope((int) $data['company_id']);
        if ($scopedCompanyId !== null) {
            $data['company_id'] = $scopedCompanyId;
        }

        $branch->update($data);
        return $branch->load('company');
    }

    public function destroy(Branch $branch)
    {
        TenantContext::authorize($branch);
        $branch->delete();

        return response()->noContent();
    }
}
