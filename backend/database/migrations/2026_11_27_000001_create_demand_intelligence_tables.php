<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // 1. Demand Forecasts table
        if (!Schema::hasTable('demand_forecasts')) {
            Schema::create('demand_forecasts', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->unsignedBigInteger('branch_id')->nullable()->index();
                $table->unsignedBigInteger('warehouse_id')->nullable()->index();
                $table->unsignedBigInteger('product_id')->index();
                $table->string('forecast_period', 10)->default('30d')->index(); // 7d, 15d, 30d, 60d, 90d
                $table->decimal('forecast_quantity', 12, 3)->default(0);
                $table->decimal('daily_avg_demand', 12, 3)->default(0);
                $table->string('demand_trend', 30)->default('stable')->index(); // increasing, declining, stable, volatile, seasonal
                $table->decimal('confidence_score', 5, 2)->nullable(); // 0 - 100.00
                $table->decimal('confidence_lower', 12, 3)->nullable();
                $table->decimal('confidence_upper', 12, 3)->nullable();
                $table->string('forecast_method', 50)->default('moving_average'); // moving_average, weighted_ma, exponential_smoothing, croston, seasonal_decomposition, insufficient_data
                $table->decimal('historical_sales_qty', 12, 3)->default(0);
                $table->integer('historical_days_evaluated')->default(0);
                $table->integer('stockout_days_count')->default(0);
                $table->string('data_quality_status', 30)->default('sufficient')->index(); // sufficient, moderate, insufficient_data
                $table->date('forecast_date')->index();
                $table->timestamp('generated_at')->nullable();
                $table->timestamps();

                $table->index(['company_id', 'branch_id', 'product_id', 'forecast_period'], 'idx_df_scope_prod_period');
            });
        }

        // 2. Customer Purchase Predictions table
        if (!Schema::hasTable('customer_purchase_predictions')) {
            Schema::create('customer_purchase_predictions', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->unsignedBigInteger('branch_id')->nullable()->index();
                $table->unsignedBigInteger('customer_id')->index();
                $table->date('last_purchase_date')->nullable()->index();
                $table->integer('days_since_last_purchase')->default(0);
                $table->decimal('avg_purchase_interval_days', 8, 1)->default(0);
                $table->date('predicted_next_purchase_date')->nullable()->index();
                $table->decimal('repeat_probability', 5, 2)->default(0); // 0 - 100.00 %
                $table->decimal('predicted_order_value', 14, 2)->default(0);
                $table->decimal('avg_order_value', 14, 2)->default(0);
                $table->integer('total_orders_count')->default(0);
                $table->string('engagement_trend', 40)->default('active_repeat')->index(); // active_repeat, reorder_window_open, declining_frequency, at_risk_churn, churned, new_customer
                $table->json('likely_products')->nullable(); // Array of [{product_id, name, score, avg_qty, unit_price}]
                $table->string('recommended_action', 150)->nullable();
                $table->string('data_quality_status', 30)->default('sufficient')->index();
                $table->timestamp('calculated_at')->nullable();
                $table->timestamps();

                $table->index(['company_id', 'branch_id', 'customer_id'], 'idx_cpp_scope_cust');
            });
        }

        // 3. Inventory Reorder Recommendations table
        if (!Schema::hasTable('inventory_reorder_recommendations')) {
            Schema::create('inventory_reorder_recommendations', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->unsignedBigInteger('branch_id')->nullable()->index();
                $table->unsignedBigInteger('warehouse_id')->nullable()->index();
                $table->unsignedBigInteger('product_id')->index();
                $table->unsignedBigInteger('supplier_id')->nullable()->index();
                $table->decimal('current_stock', 12, 3)->default(0);
                $table->decimal('reserved_stock', 12, 3)->default(0);
                $table->decimal('available_stock', 12, 3)->default(0);
                $table->decimal('pending_po_qty', 12, 3)->default(0);
                $table->decimal('avg_daily_demand', 12, 3)->default(0);
                $table->integer('lead_time_days')->default(7);
                $table->decimal('safety_stock', 12, 3)->default(0);
                $table->decimal('reorder_point', 12, 3)->default(0);
                $table->decimal('suggested_reorder_qty', 12, 3)->default(0);
                $table->decimal('estimated_cost', 14, 2)->default(0);
                $table->date('expected_stockout_date')->nullable()->index();
                $table->date('suggested_reorder_date')->nullable()->index();
                $table->string('urgency_status', 40)->default('sufficient_inventory')->index(); // critical_stockout, reorder_now, reorder_soon, sufficient_inventory, overstock_risk, insufficient_data
                $table->string('approval_status', 30)->default('pending_review')->index(); // pending_review, approved, dismissed, converted_to_po
                $table->unsignedBigInteger('approved_by')->nullable()->index();
                $table->timestamp('approved_at')->nullable();
                $table->unsignedBigInteger('purchase_invoice_id')->nullable()->index();
                $table->text('admin_notes')->nullable();
                $table->timestamps();

                $table->index(['company_id', 'branch_id', 'product_id', 'urgency_status'], 'idx_irr_scope_urgency');
            });
        }

        // 4. Festival and Seasonal Demand Events calendar
        if (!Schema::hasTable('festival_seasonal_events')) {
            Schema::create('festival_seasonal_events', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->string('name', 100);
                $table->string('season_type', 30)->default('festival')->index(); // festival, season, cultural, custom
                $table->date('start_date')->index();
                $table->date('end_date')->index();
                $table->integer('lead_up_days')->default(15);
                $table->text('description')->nullable();
                $table->boolean('is_active')->default(true)->index();
                $table->timestamps();
            });
        }

        // 5. Forecast Accuracy Snapshots & Backtesting
        if (!Schema::hasTable('forecast_accuracy_snapshots')) {
            Schema::create('forecast_accuracy_snapshots', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->unsignedBigInteger('branch_id')->nullable()->index();
                $table->unsignedBigInteger('product_id')->index();
                $table->string('forecast_period', 10)->default('30d');
                $table->string('forecast_method', 50)->default('moving_average');
                $table->date('evaluation_date')->index();
                $table->decimal('predicted_quantity', 12, 3)->default(0);
                $table->decimal('actual_quantity', 12, 3)->default(0);
                $table->decimal('absolute_error', 12, 3)->default(0); // |actual - predicted|
                $table->decimal('percentage_error', 6, 2)->nullable();
                $table->decimal('bias', 12, 3)->default(0); // predicted - actual
                $table->timestamps();

                $table->index(['company_id', 'product_id', 'evaluation_date'], 'idx_fas_scope_date');
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('forecast_accuracy_snapshots');
        Schema::dropIfExists('festival_seasonal_events');
        Schema::dropIfExists('inventory_reorder_recommendations');
        Schema::dropIfExists('customer_purchase_predictions');
        Schema::dropIfExists('demand_forecasts');
    }
};
