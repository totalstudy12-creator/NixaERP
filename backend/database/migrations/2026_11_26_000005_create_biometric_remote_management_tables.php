<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        // 1. Extend biometric_devices with hardware specs & telemetry columns
        if (Schema::hasTable('biometric_devices')) {
            Schema::table('biometric_devices', function (Blueprint $table) {
                if (!Schema::hasColumn('biometric_devices', 'model')) {
                    $table->string('model', 50)->default('ESP32-S3')->after('name');
                }
                if (!Schema::hasColumn('biometric_devices', 'sensor_model')) {
                    $table->string('sensor_model', 100)->default('R307 Optical UART')->after('model');
                }
                if (!Schema::hasColumn('biometric_devices', 'sensor_capacity')) {
                    $table->unsignedInteger('sensor_capacity')->default(1000)->after('sensor_model');
                }
                if (!Schema::hasColumn('biometric_devices', 'enrolled_count')) {
                    $table->unsignedInteger('enrolled_count')->default(0)->after('sensor_capacity');
                }
                if (!Schema::hasColumn('biometric_devices', 'free_heap')) {
                    $table->unsignedInteger('free_heap')->default(0)->after('memory');
                }
            });
        }

        // 2. Remote Command Queue & Execution Ledger
        if (!Schema::hasTable('biometric_commands')) {
            Schema::create('biometric_commands', function (Blueprint $table) {
                $table->id();
                $table->uuid('uuid')->unique();
                $table->foreignId('biometric_device_id')->constrained('biometric_devices')->cascadeOnDelete();
                $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('command_type', 50); // restart, configure_wifi, enroll_fingerprint, delete_fingerprint, ota_update, clear_sensor
                $table->json('payload')->nullable();
                $table->string('status', 30)->default('pending'); // pending, delivered, accepted, running, completed, failed, expired, cancelled
                $table->timestamp('device_ack_at')->nullable();
                $table->json('execution_result')->nullable();
                $table->text('error_details')->nullable();
                $table->timestamp('expires_at')->nullable();
                $table->timestamp('completed_at')->nullable();
                $table->timestamps();

                $table->index(['biometric_device_id', 'status']);
                $table->index(['status', 'expires_at']);
            });
        }

        // 3. Firmware Release Repository for Remote OTA Updates
        if (!Schema::hasTable('biometric_firmwares')) {
            Schema::create('biometric_firmwares', function (Blueprint $table) {
                $table->id();
                $table->foreignId('company_id')->nullable()->constrained('companies')->nullOnDelete();
                $table->string('version', 50);
                $table->string('model', 50)->default('ESP32-S3');
                $table->string('chip_family', 50)->default('ESP32-S3');
                $table->string('file_path', 255);
                $table->unsignedBigInteger('file_size');
                $table->char('sha256_hash', 64);
                $table->text('signature')->nullable();
                $table->text('release_notes')->nullable();
                $table->boolean('is_active')->default(true);
                $table->foreignId('uploaded_by_user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamps();

                $table->index(['model', 'is_active']);
            });
        }

        // 4. Employee Biometric Enrollment Metadata (Strict Privacy: NO raw templates stored!)
        if (!Schema::hasTable('employee_biometric_enrollments')) {
            Schema::create('employee_biometric_enrollments', function (Blueprint $table) {
                $table->id();
                $table->foreignId('company_id')->constrained('companies')->cascadeOnDelete();
                $table->foreignId('branch_id')->nullable()->constrained('branches')->nullOnDelete();
                $table->foreignId('biometric_device_id')->constrained('biometric_devices')->cascadeOnDelete();
                $table->foreignId('employee_id')->constrained('employees')->cascadeOnDelete();
                $table->unsignedSmallInteger('finger_slot_id'); // 1..1000 in sensor memory
                $table->string('finger_label', 50)->default('Right Thumb'); // Right Thumb, Right Index, etc.
                $table->string('status', 30)->default('enrolled'); // enrolled, pending, revoked, failed
                $table->timestamp('enrolled_at')->nullable();
                $table->timestamp('last_verified_at')->nullable();
                $table->timestamps();

                $table->unique(['biometric_device_id', 'finger_slot_id'], 'uq_device_slot');
                $table->index(['employee_id', 'biometric_device_id'], 'idx_emp_bio_device');
                $table->index(['company_id', 'branch_id'], 'idx_emp_bio_tenant');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('employee_biometric_enrollments');
        Schema::dropIfExists('biometric_firmwares');
        Schema::dropIfExists('biometric_commands');

        if (Schema::hasTable('biometric_devices')) {
            Schema::table('biometric_devices', function (Blueprint $table) {
                $columns = ['model', 'sensor_model', 'sensor_capacity', 'enrolled_count', 'free_heap'];
                foreach ($columns as $column) {
                    if (Schema::hasColumn('biometric_devices', $column)) {
                        $table->dropColumn($column);
                    }
                }
            });
        }
    }
};
