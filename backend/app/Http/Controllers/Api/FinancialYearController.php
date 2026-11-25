<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\FinancialYearService;
use Illuminate\Http\Request;

class FinancialYearController extends Controller
{
    public function index(Request $request)
    {
        $selectedParam = $request->input('fy') ?: $request->input('financial_year');
        $range = FinancialYearService::getFinancialYearRange($selectedParam);
        $available = FinancialYearService::getAvailableFinancialYears();

        return response()->json([
            'success' => true,
            'data'    => [
                'current_fy'    => FinancialYearService::getCurrentFinancialYear(),
                'selected_fy'   => $range['label'],
                'range'         => $range,
                'available_fys' => $available,
            ],
        ]);
    }
}
