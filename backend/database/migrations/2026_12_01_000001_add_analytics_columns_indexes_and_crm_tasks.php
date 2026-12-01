<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Additive, idempotent schema enhancements for Customer & Invoice Analytics.
     */
    public function up(): void
    {
        // 1. Customers: optional assigned salesperson
        if (Schema::hasTable('customers')) {
            Schema::table('customers', function (Blueprint $table) {
                if (!Schema::hasColumn('customers', 'salesperson_id')) {
                    $table->foreignId('salesperson_id')
                        ->nullable()
                        ->after('branch_id')
                        ->constrained('users')
                        ->nullOnDelete();
                }
            });
        }

        // 2. Invoices: creator/salesperson attribution + composite analytics indexes
        if (Schema::hasTable('invoices')) {
            Schema::table('invoices', function (Blueprint $table) {
                if (!Schema::hasColumn('invoices', 'created_by')) {
                    $table->foreignId('created_by')
                        ->nullable()
                        ->after('quotation_id')
                        ->constrained('users')
                        ->nullOnDelete();
                }
                if (!Schema::hasColumn('invoices', 'salesperson_id')) {
                    $table->foreignId('salesperson_id')
                        ->nullable()
                        ->after('created_by')
                        ->constrained('users')
                        ->nullOnDelete();
                }
                if (!Schema::hasIndex('invoices', 'idx_inv_analytics_scope_date')) {
                    $table->index(['company_id', 'branch_id', 'status', 'invoice_date'], 'idx_inv_analytics_scope_date');
                }
                if (!Schema::hasIndex('invoices', 'idx_inv_analytics_cust_date')) {
                    $table->index(['customer_id', 'invoice_date', 'status'], 'idx_inv_analytics_cust_date');
                }
            });
        }

        // 3. Products: category attribute for product/category analytics
        if (Schema::hasTable('products')) {
            Schema::table('products', function (Blueprint $table) {
                if (!Schema::hasColumn('products', 'category')) {
                    $table->string('category', 120)->nullable()->after('brand')->index();
                }
            });
        }

        // 4. Sales returns: align optional columns referenced by SalesReturn model/controller
        if (Schema::hasTable('sales_returns')) {
            Schema::table('sales_returns', function (Blueprint $table) {
                if (!Schema::hasColumn('sales_returns', 'company_id')) {
                    $table->foreignId('company_id')->nullable()->after('return_number')->constrained('companies')->nullOnDelete();
                }
                if (!Schema::hasColumn('sales_returns', 'branch_id')) {
                    $table->foreignId('branch_id')->nullable()->after('company_id')->constrained('branches')->nullOnDelete();
                }
                if (!Schema::hasColumn('sales_returns', 'original_sale_id')) {
                    $table->foreignId('original_sale_id')->nullable()->after('customer_id')->constrained('invoices')->nullOnDelete();
                }
                if (!Schema::hasColumn('sales_returns', 'original_invoice_no')) {
                    $table->string('original_invoice_no', 100)->nullable()->after('original_sale_id');
                }
                if (!Schema::hasColumn('sales_returns', 'subtotal')) {
                    $table->decimal('subtotal', 15, 2)->default(0)->after('status');
                }
                if (!Schema::hasColumn('sales_returns', 'discount_amount')) {
                    $table->decimal('discount_amount', 15, 2)->default(0)->after('subtotal');
                }
                if (!Schema::hasColumn('sales_returns', 'taxable_amount')) {
                    $table->decimal('taxable_amount', 15, 2)->default(0)->after('discount_amount');
                }
                if (!Schema::hasColumn('sales_returns', 'cgst_amount')) {
                    $table->decimal('cgst_amount', 15, 2)->default(0)->after('taxable_amount');
                }
                if (!Schema::hasColumn('sales_returns', 'sgst_amount')) {
                    $table->decimal('sgst_amount', 15, 2)->default(0)->after('cgst_amount');
                }
                if (!Schema::hasColumn('sales_returns', 'igst_amount')) {
                    $table->decimal('igst_amount', 15, 2)->default(0)->after('sgst_amount');
                }
                if (!Schema::hasColumn('sales_returns', 'total_tax')) {
                    $table->decimal('total_tax', 15, 2)->default(0)->after('igst_amount');
                }
                if (!Schema::hasColumn('sales_returns', 'grand_total')) {
                    $table->decimal('grand_total', 15, 2)->default(0)->after('total_tax');
                }
                if (!Schema::hasColumn('sales_returns', 'refund_amount')) {
                    $table->decimal('refund_amount', 15, 2)->default(0)->after('grand_total');
                }
                if (!Schema::hasColumn('sales_returns', 'credit_amount')) {
                    $table->decimal('credit_amount', 15, 2)->default(0)->after('refund_amount');
                }
                if (!Schema::hasColumn('sales_returns', 'refund_status')) {
                    $table->string('refund_status', 30)->nullable()->after('credit_amount');
                }
                if (!Schema::hasColumn('sales_returns', 'remark')) {
                    $table->text('remark')->nullable()->after('reason');
                }
                if (!Schema::hasIndex('sales_returns', 'idx_sr_analytics_scope_date')) {
                    $table->index(['company_id', 'branch_id', 'status', 'return_date'], 'idx_sr_analytics_scope_date');
                }
            });
        }

        // 5. CRM Follow-up Tasks created from Customer Retention Opportunity List
        if (!Schema::hasTable('crm_follow_up_tasks')) {
            Schema::create('crm_follow_up_tasks', function (Blueprint $table) {
                $table->id();
                $table->foreignId('company_id')->nullable()->constrained('companies')->cascadeOnDelete();
                $table->foreignId('branch_id')->nullable()->constrained('branches')->nullOnDelete();
                $table->foreignId('customer_id')->constrained('customers')->cascadeOnDelete();
                $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
                $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
                $table->string('title', 200);
                $table->string('task_type', 40)->default('retention_follow_up')->index();
                $table->string('priority', 20)->default('medium')->index();
                $table->string('status', 20)->default('open')->index();
                $table->string('source_segment', 50)->nullable();
                $table->date('due_date')->nullable()->index();
                $table->text('notes')->nullable();
                $table->timestamp('completed_at')->nullable();
                $table->timestamps();
                $table->softDeletes();

                $table->index(['company_id', 'branch_id', 'status', 'due_date'], 'idx_crm_tasks_scope');
            });
        }

        // 6. User-isolated Analytics Filter Presets
        if (!Schema::hasTable('analytics_filter_presets')) {
            Schema::create('analytics_filter_presets', function (Blueprint $table) {
                $table->id();
                $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
                $table->foreignId('company_id')->nullable()->constrained('companies')->cascadeOnDelete();
                $table->string('scope', 50)->default('customer_analytics')->index();
                $table->string('name', 120);
                $table->json('filters');
                $table->boolean('is_default')->default(false);
                $table->timestamps();

                $table->index(['user_id', 'scope'], 'idx_afp_user_scope');
            });
        }
    }

    /**
     * Reverse the migrations (non-destructive for core ERP columns).
     */
    public function down(): void
    {
        Schema::dropIfExists('analytics_filter_presets');
        Schema::dropIfExists('crm_follow_up_tasks');
    }
};
