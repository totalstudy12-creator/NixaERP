<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Company;
use App\Services\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;

class CompanyController extends Controller
{
    /**
     * Display a listing of companies.
     * Returns paginated result with `data` key, or full list when `all=true`.
     */
    public function index(Request $request)
    {
        $user = Auth::user();
        $isAdmin = $user && ($user->hasRole('Admin') || $user->hasRole('Super Admin') || $user->can('tenant.context.global'));
        
        $query = Company::orderBy('name');
        if (!$isAdmin && $user?->company_id) {
            $query->where('id', (int) $user->company_id);
        }

        if ($request->boolean('all')) {
            return response()->json([
                'data' => $query->get(),
            ]);
        }

        $perPage = min(max((int) $request->input('per_page', 15), 1), 100);
        return $query->paginate($perPage)->withQueryString();
    }

    /**
     * Store a newly created company.
     */
    public function store(Request $request)
    {
        $user = Auth::user();
        if ($user && !$user->hasRole('Admin') && !$user->hasRole('Super Admin')) {
            abort(403, 'Only system administrators can create companies.');
        }

        $data = $request->validate([
            'name'       => 'required|string|max:255',
            'code'       => 'required|string|max:100|unique:companies,code',
            'email'      => 'nullable|email|max:255',
            'gst_number' => 'nullable|string|max:50',
            'pan_number' => 'nullable|string|max:50',
            'type'       => 'nullable|string|max:100',
            'phone'      => 'nullable|string|max:50',
            'address'    => 'nullable|string',
            'website'    => 'nullable|url|max:255',
            'active'     => 'sometimes|boolean',
        ]);

        $company = Company::create($data);
        $this->clearCompanyCache();

        return response()->json($company, Response::HTTP_CREATED);
    }

    /**
     * Display the specified company.
     */
    public function show(Company $company)
    {
        $user = Auth::user();
        if ($user && !$user->canAccessCompany($company->id)) {
            abort(403, 'Unauthorized company access.');
        }

        return $company;
    }

    /**
     * Update the specified company.
     */
    public function update(Request $request, Company $company)
    {
        $user = Auth::user();
        if ($user && !$user->canAccessCompany($company->id)) {
            abort(403, 'Unauthorized company access.');
        }

        $data = $request->validate([
            'name'       => 'required|string|max:255',
            'code'       => 'required|string|max:100|unique:companies,code,' . $company->id,
            'email'      => 'nullable|email|max:255',
            'gst_number' => 'nullable|string|max:50',
            'pan_number' => 'nullable|string|max:50',
            'type'       => 'nullable|string|max:100',
            'phone'      => 'nullable|string|max:50',
            'address'    => 'nullable|string',
            'website'    => 'nullable|url|max:255',
            'active'     => 'sometimes|boolean',
        ]);

        $company->update($data);
        $this->clearCompanyCache();

        return response()->json($company);
    }

    /**
     * Remove the specified company.
     */
    public function destroy(Company $company)
    {
        $user = Auth::user();
        if ($user && !$user->hasRole('Admin') && !$user->hasRole('Super Admin')) {
            abort(403, 'Only system administrators can delete companies.');
        }

        $company->delete();
        $this->clearCompanyCache();

        return response()->noContent();
    }

    private function clearCompanyCache(): void
    {
        Cache::forget('companies_index_admin');
    }
}
