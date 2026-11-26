<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('biometric_scans')) {
            Schema::table('biometric_scans', function (Blueprint $table) {
                if (!Schema::hasIndex('biometric_scans', 'idx_bio_scans_dev_emp_time')) {
                    $table->index(['biometric_device_id', 'employee_id', 'scan_time'], 'idx_bio_scans_dev_emp_time');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('biometric_scans')) {
            Schema::table('biometric_scans', function (Blueprint $table) {
                if (Schema::hasIndex('biometric_scans', 'idx_bio_scans_dev_emp_time')) {
                    $table->dropIndex('idx_bio_scans_dev_emp_time');
                }
            });
        }
    }
};
