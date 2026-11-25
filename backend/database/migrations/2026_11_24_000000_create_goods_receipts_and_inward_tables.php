<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Add received_quantity to purchase_invoice_items if not present
        if (Schema::hasTable('purchase_invoice_items')) {
            Schema::table('purchase_invoice_items', function (Blueprint $table) {
                if (!Schema::hasColumn('purchase_invoice_items', 'received_quantity')) {
                    $table->decimal('received_quantity', 15, 3)->default(0)->after('free_quantity');
                }
            });
        }

        // 2. Add receipt_status and received_at to purchase_invoices if not present
        if (Schema::hasTable('purchase_invoices')) {
            Schema::table('purchase_invoices', function (Blueprint $table) {
                if (!Schema::hasColumn('purchase_invoices', 'receipt_status')) {
                    $table->string('receipt_status', 50)->default('pending')->after('status');
                }
                if (!Schema::hasColumn('purchase_invoices', 'received_at')) {
                    $table->timestamp('received_at')->nullable()->after('receipt_status');
                }
            });
        }

        // 3. Create goods_receipts table
        if (!Schema::hasTable('goods_receipts')) {
            Schema::create('goods_receipts', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('purchase_invoice_id');
                $table->string('receipt_number', 100)->unique();
                $table->unsignedBigInteger('warehouse_id');
                $table->unsignedBigInteger('company_id')->nullable();
                $table->unsignedBigInteger('branch_id')->nullable();
                $table->date('receipt_date');
                $table->string('challan_number', 150)->nullable();
                $table->string('status', 50)->default('completed'); // pending, completed, cancelled
                $table->text('notes')->nullable();
                $table->unsignedBigInteger('created_by')->nullable();
                $table->timestamps();

                $table->foreign('purchase_invoice_id')->references('id')->on('purchase_invoices')->cascadeOnDelete();
                $table->foreign('warehouse_id')->references('id')->on('warehouses')->cascadeOnDelete();
                $table->foreign('company_id')->references('id')->on('companies')->nullOnDelete();
                $table->foreign('branch_id')->references('id')->on('branches')->nullOnDelete();
                $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();

                $table->index(['purchase_invoice_id', 'status']);
                $table->index('receipt_date');
            });
        }

        // 4. Create goods_receipt_items table
        if (!Schema::hasTable('goods_receipt_items')) {
            Schema::create('goods_receipt_items', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('goods_receipt_id');
                $table->unsignedBigInteger('purchase_invoice_item_id');
                $table->unsignedBigInteger('product_id')->nullable();
                $table->decimal('ordered_quantity', 15, 3)->default(0);
                $table->decimal('received_quantity', 15, 3)->default(0);
                $table->decimal('unit_price', 15, 2)->default(0);
                $table->string('remarks')->nullable();
                $table->timestamps();

                $table->foreign('goods_receipt_id')->references('id')->on('goods_receipts')->cascadeOnDelete();
                $table->foreign('purchase_invoice_item_id')->references('id')->on('purchase_invoice_items')->cascadeOnDelete();
                $table->foreign('product_id')->references('id')->on('products')->nullOnDelete();

                $table->index(['goods_receipt_id', 'product_id']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('goods_receipt_items');
        Schema::dropIfExists('goods_receipts');

        if (Schema::hasTable('purchase_invoices')) {
            Schema::table('purchase_invoices', function (Blueprint $table) {
                if (Schema::hasColumn('purchase_invoices', 'receipt_status')) {
                    $table->dropColumn('receipt_status');
                }
                if (Schema::hasColumn('purchase_invoices', 'received_at')) {
                    $table->dropColumn('received_at');
                }
            });
        }

        if (Schema::hasTable('purchase_invoice_items')) {
            Schema::table('purchase_invoice_items', function (Blueprint $table) {
                if (Schema::hasColumn('purchase_invoice_items', 'received_quantity')) {
                    $table->dropColumn('received_quantity');
                }
            });
        }
    }
};
