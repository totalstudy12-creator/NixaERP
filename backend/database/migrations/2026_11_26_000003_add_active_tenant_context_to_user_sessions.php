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
        if (Schema::hasTable('user_sessions')) {
            Schema::table('user_sessions', function (Blueprint $table) {
                if (!Schema::hasColumn('user_sessions', 'active_company_id')) {
                    $table->unsignedBigInteger('active_company_id')->nullable()->after('session_id')->index();
                }
                if (!Schema::hasColumn('user_sessions', 'active_branch_id')) {
                    $table->unsignedBigInteger('active_branch_id')->nullable()->after('active_company_id')->index();
                }
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('user_sessions')) {
            Schema::table('user_sessions', function (Blueprint $table) {
                if (Schema::hasColumn('user_sessions', 'active_branch_id')) {
                    $table->dropColumn('active_branch_id');
                }
                if (Schema::hasColumn('user_sessions', 'active_company_id')) {
                    $table->dropColumn('active_company_id');
                }
            });
        }
    }
};
