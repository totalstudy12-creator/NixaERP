<?php

namespace App\Console\Commands;

use App\Services\DemandIntelligence\CustomerPurchasePredictionService;
use App\Services\DemandIntelligence\DemandForecastService;
use App\Services\DemandIntelligence\ForecastAccuracyService;
use App\Services\DemandIntelligence\InventoryReorderService;
use Illuminate\Console\Command;

class GenerateDemandIntelligenceCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'demand-intelligence:generate
                            {--company= : Specific company ID}
                            {--branch= : Specific branch ID}
                            {--horizon=30d : Horizon period (7d, 15d, 30d, 60d, 90d)}
                            {--backtest : Also run historical backtesting evaluation}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Generate statistical product demand forecasts, customer buying windows, and replenishment recommendations.';

    /**
     * Execute the console command.
     */
    public function handle(
        DemandForecastService $forecastService,
        CustomerPurchasePredictionService $customerService,
        InventoryReorderService $reorderService,
        ForecastAccuracyService $accuracyService
    ): int {
        $this->info('Starting AI Demand Intelligence calculation engine...');

        $companyId = $this->option('company') ? (int) $this->option('company') : null;
        $branchId = $this->option('branch') ? (int) $this->option('branch') : null;
        $horizon = (string) $this->option('horizon') ?: '30d';

        $params = [
            'company_id' => $companyId,
            'branch_id'  => $branchId,
            'horizon'    => $horizon,
        ];

        // 1. Product Demand Forecasts
        $this->line('1/3 Generating statistical product demand forecasts...');
        $forecasts = $forecastService->generateForecasts($params);
        $this->info("✓ Generated {$forecasts->count()} product demand forecast projections ({$horizon}).");

        // 2. Customer Purchase Predictions
        $this->line('2/3 Calculating customer purchase windows and repeat likelihoods...');
        $customers = $customerService->generatePredictions($params);
        $this->info("✓ Analyzed and projected buying cadences for {$customers->count()} customers.");

        // 3. Smart Inventory Reorder Recommendations
        $this->line('3/3 Computing replenishment points, stockout dates, and reorder quantities...');
        $reorders = $reorderService->generateRecommendations($params);
        $this->info("✓ Computed replenishment recommendations for {$reorders->count()} inventory items.");

        // Optional backtesting
        if ($this->option('backtest')) {
            $this->line('Running time-split historical backtesting...');
            $accuracy = $accuracyService->runBacktesting($companyId, $branchId);
            $metrics = $accuracy['metrics'] ?? [];
            $this->info("✓ Backtesting complete: WAPE = {$metrics['wape']}%, MAE = {$metrics['mae']} units, Accuracy = {$metrics['accuracy_percentage']}%.");
        }

        $this->info('All Demand Intelligence calculations completed successfully.');
        return Command::SUCCESS;
    }
}
