<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AnalyticsFilterPreset;
use App\Models\CrmFollowUpTask;
use App\Services\Analytics\AnalyticsBaseService;
use App\Services\Analytics\AnalyticsExportService;
use App\Services\Analytics\CustomerRetentionService;
use App\Services\Analytics\CustomerSegmentationService;
use App\Services\Analytics\InvoiceAnalyticsService;
use App\Services\Analytics\RepeatPurchaseAnalyticsService;
use App\Services\Analytics\ReturningCustomerAnalyticsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AnalyticsController extends Controller
{
    public function __construct(
        protected AnalyticsBaseService $baseService,
        protected ReturningCustomerAnalyticsService $returningService,
        protected CustomerRetentionService $retentionService,
        protected CustomerSegmentationService $segmentationService,
        protected InvoiceAnalyticsService $invoiceService,
        protected RepeatPurchaseAnalyticsService $repeatPurchaseService,
        protected AnalyticsExportService $exportService
    ) {
    }

    /**
     * Validate common analytics filter parameters.
     *
     * @return array<string, mixed>
     */
    protected function validatedFilters(Request $request): array
    {
        return $request->validate([
            'from'                    => 'nullable|date',
            'to'                      => 'nullable|date',
            'date_from'               => 'nullable|date',
            'date_to'                 => 'nullable|date',
            'period'                  => 'nullable|string|max:30',
            'compare_mode'            => 'nullable|string|in:previous_period,previous_month,previous_quarter,previous_year',
            'group_by'                => 'nullable|string|in:daily,weekly,monthly,quarterly,yearly',
            'company_id'              => 'nullable|integer|min:1',
            'branch_id'               => 'nullable|string|max:20',
            'customer_id'             => 'nullable|integer|min:1',
            'customer_type'           => 'nullable|string|max:50',
            'customer_classification' => 'nullable|string|max:50',
            'segment'                 => 'nullable|string|max:50',
            'salesperson_id'          => 'nullable|string|max:20',
            'product_id'              => 'nullable|string|max:20',
            'category'                => 'nullable|string|max:120',
            'brand'                   => 'nullable|string|max:120',
            'invoice_status'          => 'nullable|string|max:40',
            'payment_status'          => 'nullable|string|in:all,paid,partial,unpaid,overdue',
            'customer_cohort_type'    => 'nullable|string|in:all,new,returning,active_in_period',
            'inactivity_days'         => 'nullable|integer|min:7|max:730',
            'lost_days'               => 'nullable|integer|min:14|max:1095',
            'cohort_months'           => 'nullable|integer|min:3|max:24',
            'search'                  => 'nullable|string|max:120',
            'sort_by'                 => 'nullable|string|max:50',
            'sort_dir'                => 'nullable|string|in:asc,desc',
            'page'                    => 'nullable|integer|min:1',
            'per_page'                => 'nullable|integer|min:1|max:200',
        ]);
    }

    public function customerOverview(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $data = $this->returningService->getOverview($filters, $request->user());
        return response()->json(['success' => true, 'data' => $data]);
    }

    public function returningCustomers(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $data = $this->returningService->getReturningAnalytics($filters, $request->user());
        return response()->json(['success' => true, 'data' => $data]);
    }

    public function retention(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $data = $this->retentionService->getRetention($filters, $request->user());
        return response()->json(['success' => true, 'data' => $data]);
    }

    public function cohorts(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $data = $this->retentionService->getCohorts($filters, $request->user());
        return response()->json(['success' => true, 'data' => $data]);
    }

    public function segments(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $data = $this->segmentationService->getSegments($filters, $request->user());
        return response()->json(['success' => true, 'data' => $data]);
    }

    public function getSegmentRules(Request $request): JsonResponse
    {
        [$companyId] = $this->baseService->resolveTenantScope($request->all(), $request->user());
        return response()->json([
            'success' => true,
            'data'    => $this->segmentationService->getRules($companyId),
        ]);
    }

    public function saveSegmentRules(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'inactivity_days'            => 'nullable|integer|min:7|max:730',
            'lost_days'                  => 'nullable|integer|min:14|max:1095',
            'at_risk_multiplier'         => 'nullable|numeric|min:1.1|max:5',
            'new_customer_days'          => 'nullable|integer|min:1|max:180',
            'regular_min_invoices'       => 'nullable|integer|min:2|max:50',
            'frequent_min_invoices'      => 'nullable|integer|min:2|max:100',
            'high_value_min_revenue'     => 'nullable|numeric|min:0',
            'rfm_recency_thresholds'     => 'nullable|array|size:4',
            'rfm_recency_thresholds.*'   => 'integer|min:1',
            'rfm_frequency_thresholds'   => 'nullable|array|size:4',
            'rfm_frequency_thresholds.*' => 'integer|min:1',
            'rfm_monetary_thresholds'    => 'nullable|array|size:4',
            'rfm_monetary_thresholds.*'  => 'numeric|min:0',
        ]);

        [$companyId] = $this->baseService->resolveTenantScope($request->all(), $request->user());
        $rules = $this->segmentationService->saveRules($validated, $companyId, $request->user()?->id);

        return response()->json([
            'success' => true,
            'message' => 'Customer segmentation thresholds updated.',
            'data'    => $rules,
        ]);
    }

    public function purchaseHistoryList(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $data = $this->returningService->getCustomerPurchaseHistoryList($filters, $request->user());
        return response()->json(['success' => true, 'data' => $data]);
    }

    public function customerPurchaseHistory(Request $request, int $customerId): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $data = $this->returningService->getCustomerPurchaseIntelligence($customerId, $filters, $request->user());
        return response()->json(['success' => true, 'data' => $data]);
    }

    public function customerPurchaseIntelligence(Request $request, int $customerId): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $data = $this->returningService->getCustomerPurchaseIntelligence($customerId, $filters, $request->user());
        return response()->json(['success' => true, 'data' => $data]);
    }

    public function followUpOpportunities(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $data = $this->returningService->getFollowUpOpportunities($filters, $request->user());
        return response()->json(['success' => true, 'data' => $data]);
    }

    public function listFollowUpTasks(Request $request): JsonResponse
    {
        [$companyId, $branchId] = $this->baseService->resolveTenantScope($request->all(), $request->user());

        $tasks = CrmFollowUpTask::query()
            ->with(['customer:id,name,phone', 'assignee:id,name', 'creator:id,name'])
            ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId))
            ->when($branchId !== null, fn ($q) => $q->where('branch_id', $branchId))
            ->when($request->filled('customer_id'), fn ($q) => $q->where('customer_id', (int) $request->input('customer_id')))
            ->when($request->filled('status') && $request->input('status') !== 'all', fn ($q) => $q->where('status', $request->input('status')))
            ->orderByDesc('created_at')
            ->paginate(min(100, max(1, (int) $request->input('per_page', 25))));

        return response()->json(['success' => true, 'data' => $tasks]);
    }

    public function createFollowUpTask(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'customer_id'    => 'required|integer|exists:customers,id',
            'assigned_to'    => 'nullable|integer|exists:users,id',
            'title'          => 'required|string|max:200',
            'task_type'      => 'nullable|string|in:retention_follow_up,due_payment,win_back,onboarding,general',
            'priority'       => 'nullable|string|in:low,medium,high,urgent',
            'source_segment' => 'nullable|string|max:50',
            'due_date'       => 'nullable|date',
            'notes'          => 'nullable|string|max:2000',
        ]);

        $task = $this->returningService->createFollowUpTask($validated, $request->user());

        return response()->json([
            'success' => true,
            'message' => 'CRM follow-up task created successfully.',
            'data'    => $task,
        ], 201);
    }

    public function updateFollowUpTask(Request $request, int $taskId): JsonResponse
    {
        $validated = $request->validate([
            'status'   => 'nullable|string|in:open,in_progress,completed,cancelled',
            'priority' => 'nullable|string|in:low,medium,high,urgent',
            'due_date' => 'nullable|date',
            'notes'    => 'nullable|string|max:2000',
        ]);

        [$companyId] = $this->baseService->resolveTenantScope($request->all(), $request->user());
        $task = CrmFollowUpTask::query()
            ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId))
            ->findOrFail($taskId);

        if (($validated['status'] ?? null) === 'completed' && !$task->completed_at) {
            $validated['completed_at'] = now();
        }
        $task->update($validated);

        return response()->json([
            'success' => true,
            'message' => 'Follow-up task updated.',
            'data'    => $task->fresh(['customer:id,name,phone', 'assignee:id,name']),
        ]);
    }

    public function invoiceOverview(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $data = $this->invoiceService->getOverview($filters, $request->user());
        return response()->json(['success' => true, 'data' => $data]);
    }

    public function invoiceTrends(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $data = $this->invoiceService->getTrends($filters, $request->user());
        return response()->json(['success' => true, 'data' => $data]);
    }

    public function invoicePaymentAnalysis(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $data = $this->invoiceService->getPaymentAnalysis($filters, $request->user());
        return response()->json(['success' => true, 'data' => $data]);
    }

    public function productRepeatPurchase(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $data = $this->repeatPurchaseService->getRepeatPurchaseAnalytics($filters, $request->user());
        return response()->json(['success' => true, 'data' => $data]);
    }

    public function filterOptions(Request $request): JsonResponse
    {
        [$companyId, $branchId] = $this->baseService->resolveTenantScope($request->all(), $request->user());
        $access = $this->baseService->resolveAccessFlags($request->user());

        $companies = $companyId === null
            ? DB::table('companies')->whereNull('deleted_at')->select('id', 'name')->orderBy('name')->get()
            : DB::table('companies')->where('id', $companyId)->select('id', 'name')->get();

        $branches = DB::table('branches')
            ->whereNull('deleted_at')
            ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId))
            ->when($branchId !== null, fn ($q) => $q->where('id', $branchId))
            ->select('id', 'company_id', 'name')
            ->orderBy('name')
            ->get();

        $salespersons = $access['can_view_salesperson']
            ? DB::table('users')
                ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId))
                ->select('id', 'name')
                ->orderBy('name')
                ->limit(200)
                ->get()
            : collect();

        $products = DB::table('products')
            ->whereNull('deleted_at')
            ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId))
            ->select('id', 'name', 'sku', 'brand')
            ->orderBy('name')
            ->limit(300)
            ->get();

        $brands = DB::table('products')
            ->whereNull('deleted_at')
            ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId))
            ->whereNotNull('brand')
            ->where('brand', '!=', '')
            ->distinct()
            ->orderBy('brand')
            ->pluck('brand');

        $categories = Schema::hasColumn('products', 'category')
            ? DB::table('products')
                ->whereNull('deleted_at')
                ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId))
                ->whereNotNull('category')
                ->where('category', '!=', '')
                ->distinct()
                ->orderBy('category')
                ->pluck('category')
            : collect();

        $customerTypes = DB::table('customers')
            ->whereNull('deleted_at')
            ->when($companyId !== null, fn ($q) => $q->where('company_id', $companyId))
            ->whereNotNull('type')
            ->where('type', '!=', '')
            ->distinct()
            ->orderBy('type')
            ->pluck('type');

        return response()->json([
            'success' => true,
            'data'    => [
                'companies'      => $companies,
                'branches'       => $branches,
                'salespersons'   => $salespersons,
                'products'       => $products,
                'brands'         => $brands,
                'categories'     => $categories,
                'customer_types' => $customerTypes,
                'access'         => $access,
            ],
        ]);
    }

    public function listPresets(Request $request): JsonResponse
    {
        $scope = (string) $request->input('scope', 'customer_analytics');
        $presets = AnalyticsFilterPreset::query()
            ->where('user_id', $request->user()->id)
            ->where('scope', $scope)
            ->orderByDesc('is_default')
            ->orderBy('name')
            ->get();

        return response()->json(['success' => true, 'data' => $presets]);
    }

    public function savePreset(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'scope'      => 'required|string|in:customer_analytics,invoice_analytics',
            'name'       => 'required|string|max:120',
            'filters'    => 'required|array',
            'is_default' => 'nullable|boolean',
        ]);

        [$companyId] = $this->baseService->resolveTenantScope($request->all(), $request->user());

        if (!empty($validated['is_default'])) {
            AnalyticsFilterPreset::where('user_id', $request->user()->id)
                ->where('scope', $validated['scope'])
                ->update(['is_default' => false]);
        }

        $preset = AnalyticsFilterPreset::create([
            'user_id'    => $request->user()->id,
            'company_id' => $companyId,
            'scope'      => $validated['scope'],
            'name'       => trim($validated['name']),
            'filters'    => $validated['filters'],
            'is_default' => (bool) ($validated['is_default'] ?? false),
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Filter preset saved.',
            'data'    => $preset,
        ], 201);
    }

    public function deletePreset(Request $request, int $presetId): JsonResponse
    {
        $preset = AnalyticsFilterPreset::where('user_id', $request->user()->id)->findOrFail($presetId);
        $preset->delete();

        return response()->json(['success' => true, 'message' => 'Filter preset deleted.']);
    }

    public function export(Request $request): StreamedResponse
    {
        $validated = $request->validate([
            'report_type' => 'required|string|in:' . implode(',', AnalyticsExportService::SUPPORTED_REPORTS),
            'format'      => 'nullable|string|in:csv,excel',
        ]);

        $filters = $this->validatedFilters($request);

        return $this->exportService->streamExport(
            $validated['report_type'],
            $validated['format'] ?? 'csv',
            $filters,
            $request->user()
        );
    }
}
