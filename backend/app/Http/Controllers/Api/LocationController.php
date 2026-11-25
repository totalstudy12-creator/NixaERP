<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\IndiaLocationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LocationController extends Controller
{
    /**
     * Return list of all Indian States and Union Territories.
     */
    public function states(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'default' => IndiaLocationService::DEFAULT_STATE,
            'data'    => IndiaLocationService::getStates(),
        ]);
    }

    /**
     * Return districts for a given state (defaults to Bihar -> Nalanda).
     */
    public function districts(Request $request): JsonResponse
    {
        $state = $request->query('state', IndiaLocationService::DEFAULT_STATE);
        $districts = IndiaLocationService::getDistricts($state);

        return response()->json([
            'success'          => true,
            'state'            => $state,
            'default_state'    => IndiaLocationService::DEFAULT_STATE,
            'default_district' => IndiaLocationService::DEFAULT_DISTRICT,
            'count'            => count($districts),
            'data'             => $districts,
        ]);
    }

    /**
     * Return full state-to-districts mapping.
     */
    public function all(): JsonResponse
    {
        return response()->json([
            'success'          => true,
            'default_state'    => IndiaLocationService::DEFAULT_STATE,
            'default_district' => IndiaLocationService::DEFAULT_DISTRICT,
            'data'             => IndiaLocationService::getAll(),
        ]);
    }
}
