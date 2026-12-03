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
                if (!Schema::hasColumn('biometric_scans', 'client_event_id')) {
                    $table->string('client_event_id', 128)->nullable()->after('raw_data');
                }
                if (!Schema::hasIndex('biometric_scans', 'uq_bio_scans_dev_event')) {
                    $table->unique(['biometric_device_id', 'client_event_id'], 'uq_bio_scans_dev_event');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('biometric_scans')) {
            Schema::table('biometric_scans', function (Blueprint $table) {
                if (Schema::hasIndex('biometric_scans', 'uq_bio_scans_dev_event')) {
                    $table->dropUnique('uq_bio_scans_dev_event');
                }
                if (Schema::hasColumn('biometric_scans', 'client_event_id')) {
                    $table->dropColumn('client_event_id');
                }
            });
        }
    }
};
