<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('diagnostics_settings')) {
            Schema::create('diagnostics_settings', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('company_id')->nullable()->unique();
                $table->boolean('is_enabled')->default(false)->index();
                $table->timestamp('activated_at')->nullable();
                $table->timestamp('expires_at')->nullable()->index();
                $table->unsignedBigInteger('last_enabled_by')->nullable();
                $table->unsignedBigInteger('last_disabled_by')->nullable();
                $table->timestamp('last_changed_at')->nullable();
                $table->string('last_reason', 500)->nullable();
                $table->unsignedInteger('slow_request_threshold_ms')->default(1000);
                $table->unsignedInteger('slow_query_threshold_ms')->default(300);
                $table->boolean('capture_slow_queries')->default(true);
                $table->boolean('capture_frontend_errors')->default(true);
                $table->boolean('capture_validation_failures')->default(false);
                $table->unsignedInteger('log_retention_days')->default(30);
                $table->unsignedBigInteger('updated_by')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('diagnostics_sessions')) {
            Schema::create('diagnostics_sessions', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->unsignedBigInteger('enabled_by')->nullable()->index();
                $table->unsignedBigInteger('disabled_by')->nullable();
                $table->unsignedInteger('duration_minutes')->nullable();
                $table->timestamp('started_at')->useCurrent();
                $table->timestamp('expires_at')->nullable()->index();
                $table->timestamp('ended_at')->nullable();
                $table->string('end_reason', 50)->nullable(); // manual, expired, emergency
                $table->string('reason', 500)->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('diagnostics_events')) {
            Schema::create('diagnostics_events', function (Blueprint $table) {
                $table->id();
                $table->string('incident_id', 64)->unique();
                $table->string('category', 40)->index();
                $table->string('severity', 20)->default('error')->index();
                $table->string('exception_class', 255)->nullable();
                $table->text('message');
                $table->longText('sanitized_trace')->nullable();
                $table->string('module', 80)->default('System')->index();
                $table->string('http_method', 10)->nullable();
                $table->string('endpoint', 255)->nullable()->index();
                $table->unsignedSmallInteger('http_status')->nullable()->index();
                $table->float('duration_ms', 10, 2)->nullable();
                $table->float('memory_mb', 8, 2)->nullable();
                $table->string('request_id', 64)->nullable()->index();
                $table->unsignedBigInteger('user_id')->nullable()->index();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->unsignedBigInteger('branch_id')->nullable();
                $table->string('environment', 32)->default('production');
                $table->string('status', 24)->default('open')->index(); // open, reviewed, resolved
                $table->text('resolution_notes')->nullable();
                $table->unsignedBigInteger('resolved_by')->nullable();
                $table->timestamp('resolved_at')->nullable();
                $table->json('context')->nullable();
                $table->timestamp('created_at')->useCurrent()->index();

                $table->index(['category', 'created_at'], 'diag_events_cat_created_idx');
                $table->index(['severity', 'status', 'created_at'], 'diag_events_sev_stat_idx');
                $table->index(['company_id', 'created_at'], 'diag_events_comp_created_idx');
            });
        }

        if (!Schema::hasTable('diagnostics_audit_logs')) {
            Schema::create('diagnostics_audit_logs', function (Blueprint $table) {
                $table->id();
                $table->string('action', 64)->index();
                $table->unsignedBigInteger('actor_id')->nullable()->index();
                $table->string('actor_name', 150)->nullable();
                $table->string('actor_email', 150)->nullable();
                $table->unsignedInteger('duration_minutes')->nullable();
                $table->timestamp('expires_at')->nullable();
                $table->string('reason', 500)->nullable();
                $table->string('ip_address', 45)->nullable();
                $table->string('request_id', 64)->nullable();
                $table->timestamp('created_at')->useCurrent()->index();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('diagnostics_audit_logs');
        Schema::dropIfExists('diagnostics_events');
        Schema::dropIfExists('diagnostics_sessions');
        Schema::dropIfExists('diagnostics_settings');
    }
};
