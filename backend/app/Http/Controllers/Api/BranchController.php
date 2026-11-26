<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Services\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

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

        if ($request->boolean('all')) {
            $query = Branch::with('company:id,name');
            if ($scopedCompanyId !== null) {
                $query->where('company_id', $scopedCompanyId);
            }
            return response()->json([
                'data' => $query->orderBy('name')->get(),
            ]);
        }

        $perPage = min(max((int) $request->input('per_page', 15), 1), 100);
        $page = (int) $request->input('page', 1);
        $cacheKey = "branches_index_co_{$scopedCompanyId}_p{$page}_pp{$perPage}";

        return Cache::remember($cacheKey, 60, function () use ($scopedCompanyId, $perPage) {
            $query = Branch::with('company:id,name');

            if ($scopedCompanyId !== null) {
                $query->where('company_id', $scopedCompanyId);
            }

            return $query->orderBy('name')
                ->paginate($perPage)
                ->withQueryString();
        });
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
