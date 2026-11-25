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
        // 1. Idempotency Keys table for duplicate request prevention
        if (!Schema::hasTable('idempotency_keys')) {
            Schema::create('idempotency_keys', function (Blueprint $table) {
                $table->id();
                $table->string('key', 191);
                $table->unsignedBigInteger('user_id')->nullable();
                $table->string('route', 191);
                $table->string('status', 30)->default('processing'); // processing, completed, failed
                $table->integer('response_code')->nullable();
                $table->longText('response_body')->nullable();
                $table->timestamp('expires_at')->nullable();
                $table->timestamps();

                $table->unique(['key', 'user_id', 'route'], 'idemp_key_user_route_unique');
                $table->index('expires_at');
            });
        }

        // 2. High-performance composite indexes for multi-tenant ERP operations
        if (Schema::hasTable('invoices')) {
            Schema::table('invoices', function (Blueprint $table) {
                if (!Schema::hasIndex('invoices', 'invoices_company_status_date_idx')) {
                    $table->index(['company_id', 'status', 'invoice_date'], 'invoices_company_status_date_idx');
                }
                if (!Schema::hasIndex('invoices', 'invoices_company_customer_idx')) {
                    $table->index(['company_id', 'customer_id'], 'invoices_company_customer_idx');
                }
                if (!Schema::hasIndex('invoices', 'invoices_company_branch_idx')) {
                    $table->index(['company_id', 'branch_id'], 'invoices_company_branch_idx');
                }
            });
        }

        if (Schema::hasTable('payments')) {
            Schema::table('payments', function (Blueprint $table) {
                if (!Schema::hasIndex('payments', 'payments_company_dir_date_idx')) {
                    $table->index(['company_id', 'payment_direction', 'transaction_date'], 'payments_company_dir_date_idx');
                }
                if (!Schema::hasIndex('payments', 'payments_company_account_idx')) {
                    $table->index(['company_id', 'bank_account_id'], 'payments_company_account_idx');
                }
            });
        }

        if (Schema::hasTable('purchase_invoices')) {
            Schema::table('purchase_invoices', function (Blueprint $table) {
                if (!Schema::hasIndex('purchase_invoices', 'purchases_company_status_date_idx')) {
                    $table->index(['company_id', 'status', 'purchase_date'], 'purchases_company_status_date_idx');
                }
                if (!Schema::hasIndex('purchase_invoices', 'purchases_company_supplier_idx')) {
                    $table->index(['company_id', 'supplier_id'], 'purchases_company_supplier_idx');
                }
            });
        }

        if (Schema::hasTable('customers')) {
            Schema::table('customers', function (Blueprint $table) {
                if (!Schema::hasIndex('customers', 'customers_company_active_name_idx')) {
                    $table->index(['company_id', 'is_active', 'name'], 'customers_company_active_name_idx');
                }
                if (!Schema::hasIndex('customers', 'customers_company_phone_idx')) {
                    $table->index(['company_id', 'phone'], 'customers_company_phone_idx');
                }
            });
        }

        if (Schema::hasTable('stock_movements')) {
            Schema::table('stock_movements', function (Blueprint $table) {
                if (!Schema::hasIndex('stock_movements', 'sm_company_product_wh_idx')) {
                    $table->index(['company_id', 'product_id', 'warehouse_id'], 'sm_company_product_wh_idx');
                }
                if (!Schema::hasIndex('stock_movements', 'sm_ref_type_id_idx')) {
                    $table->index(['reference_type', 'reference_id'], 'sm_ref_type_id_idx');
                }
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('stock_movements')) {
            Schema::table('stock_movements', function (Blueprint $table) {
                if (Schema::hasIndex('stock_movements', 'sm_ref_type_id_idx')) {
                    $table->dropIndex('sm_ref_type_id_idx');
                }
                if (Schema::hasIndex('stock_movements', 'sm_company_product_wh_idx')) {
                    $table->dropIndex('sm_company_product_wh_idx');
                }
            });
        }

        if (Schema::hasTable('customers')) {
            Schema::table('customers', function (Blueprint $table) {
                if (Schema::hasIndex('customers', 'customers_company_phone_idx')) {
                    $table->dropIndex('customers_company_phone_idx');
                }
                if (Schema::hasIndex('customers', 'customers_company_active_name_idx')) {
                    $table->dropIndex('customers_company_active_name_idx');
                }
            });
        }

        if (Schema::hasTable('purchase_invoices')) {
            Schema::table('purchase_invoices', function (Blueprint $table) {
                if (Schema::hasIndex('purchase_invoices', 'purchases_company_supplier_idx')) {
                    $table->dropIndex('purchases_company_supplier_idx');
                }
                if (Schema::hasIndex('purchase_invoices', 'purchases_company_status_date_idx')) {
                    $table->dropIndex('purchases_company_status_date_idx');
                }
            });
        }

        if (Schema::hasTable('payments')) {
            Schema::table('payments', function (Blueprint $table) {
                if (Schema::hasIndex('payments', 'payments_company_account_idx')) {
                    $table->dropIndex('payments_company_account_idx');
                }
                if (Schema::hasIndex('payments', 'payments_company_dir_date_idx')) {
                    $table->dropIndex('payments_company_dir_date_idx');
                }
            });
        }

        if (Schema::hasTable('invoices')) {
            Schema::table('invoices', function (Blueprint $table) {
                if (Schema::hasIndex('invoices', 'invoices_company_branch_idx')) {
                    $table->dropIndex('invoices_company_branch_idx');
                }
                if (Schema::hasIndex('invoices', 'invoices_company_customer_idx')) {
                    $table->dropIndex('invoices_company_customer_idx');
                }
                if (Schema::hasIndex('invoices', 'invoices_company_status_date_idx')) {
                    $table->dropIndex('invoices_company_status_date_idx');
                }
            });
        }

        Schema::dropIfExists('idempotency_keys');
    }
};
