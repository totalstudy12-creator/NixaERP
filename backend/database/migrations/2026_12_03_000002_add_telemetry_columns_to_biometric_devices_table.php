<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Backfill telemetry columns on legacy biometric_devices tables
     * created before those columns were added to the initial table migration.
     */
    public function up(): void
    {
        if (! Schema::hasTable('biometric_devices')) {
            return;
        }

        Schema::table('biometric_devices', function (Blueprint $table) {
            if (! Schema::hasColumn('biometric_devices', 'cpu')) {
                $table->integer('cpu')->default(0);
            }
            if (! Schema::hasColumn('biometric_devices', 'memory')) {
                $table->integer('memory')->default(0);
            }
            if (! Schema::hasColumn('biometric_devices', 'flash')) {
                $table->integer('flash')->default(0);
            }
            if (! Schema::hasColumn('biometric_devices', 'temperature')) {
                $table->decimal('temperature', 5, 1)->default(0);
            }
            if (! Schema::hasColumn('biometric_devices', 'uptime')) {
                $table->string('uptime')->nullable();
            }
            if (! Schema::hasColumn('biometric_devices', 'signal')) {
                $table->integer('signal')->default(0);
            }
            if (! Schema::hasColumn('biometric_devices', 'power')) {
                $table->string('power')->default('External');
            }
            if (! Schema::hasColumn('biometric_devices', 'wifi')) {
                $table->string('wifi')->default('Disconnected');
            }
        });
    }

    /**
     * Columns belong to the baseline biometric_devices schema; keep down() safe.
     */
    public function down(): void
    {
        // Intentionally left empty so rolling back this repair migration
        // does not drop baseline columns on freshly migrated databases.
    }
};
