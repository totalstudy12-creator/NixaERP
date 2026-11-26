<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     * High-performance composite indexes for slowest API endpoints:
     * payments, products, customers, invoices, notifications, branches.
     */
    public function up(): void
    {
        // 1. Payments performance indexes
        if (Schema::hasTable('payments')) {
            Schema::table('payments', function (Blueprint $table) {
                if (!Schema::hasIndex('payments', 'payments_inv_dir_del_amt_idx')) {
                    $table->index(['invoice_id', 'payment_direction', 'deleted_at', 'amount'], 'payments_inv_dir_del_amt_idx');
                }
                if (!Schema::hasIndex('payments', 'payments_cust_del_idx')) {
                    $table->index(['customer_id', 'deleted_at'], 'payments_cust_del_idx');
                }
                if (!Schema::hasIndex('payments', 'payments_created_id_idx')) {
                    $table->index(['created_at', 'id'], 'payments_created_id_idx');
                }
                if (!Schema::hasIndex('payments', 'payments_tx_date_id_idx')) {
                    $table->index(['transaction_date', 'id'], 'payments_tx_date_id_idx');
                }
                if (!Schema::hasIndex('payments', 'payments_co_br_del_idx')) {
                    $table->index(['company_id', 'branch_id', 'deleted_at'], 'payments_co_br_del_idx');
                }
            });
        }

        // 2. Invoices performance indexes
        if (Schema::hasTable('invoices')) {
            Schema::table('invoices', function (Blueprint $table) {
                if (!Schema::hasIndex('invoices', 'invoices_created_id_idx')) {
                    $table->index(['created_at', 'id'], 'invoices_created_id_idx');
                }
                if (!Schema::hasIndex('invoices', 'invoices_date_id_idx')) {
                    $table->index(['invoice_date', 'id'], 'invoices_date_id_idx');
                }
                if (!Schema::hasIndex('invoices', 'invoices_cust_status_del_idx')) {
                    $table->index(['customer_id', 'status', 'deleted_at'], 'invoices_cust_status_del_idx');
                }
            });
        }

        // 3. Products performance indexes
        if (Schema::hasTable('products')) {
            Schema::table('products', function (Blueprint $table) {
                if (!Schema::hasIndex('products', 'products_co_name_idx')) {
                    $table->index(['company_id', 'name'], 'products_co_name_idx');
                }
                if (!Schema::hasIndex('products', 'products_co_br_name_idx')) {
                    $table->index(['company_id', 'branch_id', 'name'], 'products_co_br_name_idx');
                }
            });
        }

        // 4. Notifications performance indexes
        if (Schema::hasTable('notifications')) {
            Schema::table('notifications', function (Blueprint $table) {
                if (!Schema::hasIndex('notifications', 'notifications_user_unread_idx')) {
                    $table->index(['notifiable_type', 'notifiable_id', 'read_at', 'archived_at'], 'notifications_user_unread_idx');
                }
            });
        }

        // 5. Companies & Branches performance indexes
        if (Schema::hasTable('companies')) {
            Schema::table('companies', function (Blueprint $table) {
                if (!Schema::hasIndex('companies', 'companies_name_idx')) {
                    $table->index(['name'], 'companies_name_idx');
                }
            });
        }

        if (Schema::hasTable('branches')) {
            Schema::table('branches', function (Blueprint $table) {
                if (!Schema::hasIndex('branches', 'branches_co_name_idx')) {
                    $table->index(['company_id', 'name'], 'branches_co_name_idx');
                }
            });
        }

        // 6. Biometric scans ultra-fast query index
        if (Schema::hasTable('biometric_scans')) {
            Schema::table('biometric_scans', function (Blueprint $table) {
                if (!Schema::hasIndex('biometric_scans', 'idx_bio_scans_dev_emp_time')) {
                    $table->index(['biometric_device_id', 'employee_id', 'scan_time'], 'idx_bio_scans_dev_emp_time');
                }
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('branches')) {
            Schema::table('branches', function (Blueprint $table) {
                if (Schema::hasIndex('branches', 'branches_co_name_idx')) {
                    $table->dropIndex('branches_co_name_idx');
                }
            });
        }

        if (Schema::hasTable('companies')) {
            Schema::table('companies', function (Blueprint $table) {
                if (Schema::hasIndex('companies', 'companies_name_idx')) {
                    $table->dropIndex('companies_name_idx');
                }
            });
        }

        if (Schema::hasTable('notifications')) {
            Schema::table('notifications', function (Blueprint $table) {
                if (Schema::hasIndex('notifications', 'notifications_user_unread_idx')) {
                    $table->dropIndex('notifications_user_unread_idx');
                }
            });
        }

        if (Schema::hasTable('products')) {
            Schema::table('products', function (Blueprint $table) {
                if (Schema::hasIndex('products', 'products_co_br_name_idx')) {
                    $table->dropIndex('products_co_br_name_idx');
                }
                if (Schema::hasIndex('products', 'products_co_name_idx')) {
                    $table->dropIndex('products_co_name_idx');
                }
            });
        }

        if (Schema::hasTable('invoices')) {
            Schema::table('invoices', function (Blueprint $table) {
                if (Schema::hasIndex('invoices', 'invoices_cust_status_del_idx')) {
                    $table->dropIndex('invoices_cust_status_del_idx');
                }
                if (Schema::hasIndex('invoices', 'invoices_date_id_idx')) {
                    $table->dropIndex('invoices_date_id_idx');
                }
                if (Schema::hasIndex('invoices', 'invoices_created_id_idx')) {
                    $table->dropIndex('invoices_created_id_idx');
                }
            });
        }

        if (Schema::hasTable('payments')) {
            Schema::table('payments', function (Blueprint $table) {
                if (Schema::hasIndex('payments', 'payments_co_br_del_idx')) {
                    $table->dropIndex('payments_co_br_del_idx');
                }
                if (Schema::hasIndex('payments', 'payments_tx_date_id_idx')) {
                    $table->dropIndex('payments_tx_date_id_idx');
                }
                if (Schema::hasIndex('payments', 'payments_created_id_idx')) {
                    $table->dropIndex('payments_created_id_idx');
                }
                if (Schema::hasIndex('payments', 'payments_cust_del_idx')) {
                    $table->dropIndex('payments_cust_del_idx');
                }
                if (Schema::hasIndex('payments', 'payments_inv_dir_del_amt_idx')) {
                    $table->dropIndex('payments_inv_dir_del_amt_idx');
                }
            });
        }
    }
};
