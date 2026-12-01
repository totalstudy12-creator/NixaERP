<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('ip_access_rules')) {
            Schema::table('ip_access_rules', function (Blueprint $table) {
                if (!Schema::hasColumn('ip_access_rules', 'company_id')) {
                    $table->unsignedBigInteger('company_id')->nullable()->after('id')->index();
                }
                if (!Schema::hasColumn('ip_access_rules', 'block_scope')) {
                    $table->string('block_scope', 20)->default('manual')->after('type');
                }
                if (!Schema::hasColumn('ip_access_rules', 'is_permanent')) {
                    $table->boolean('is_permanent')->default(false)->after('block_scope');
                }
                if (!Schema::hasColumn('ip_access_rules', 'risk_score')) {
                    $table->unsignedInteger('risk_score')->default(0)->after('is_permanent');
                }
                if (!Schema::hasColumn('ip_access_rules', 'hit_count')) {
                    $table->unsignedBigInteger('hit_count')->default(0)->after('risk_score');
                }
                if (!Schema::hasColumn('ip_access_rules', 'last_hit_at')) {
                    $table->timestamp('last_hit_at')->nullable()->after('hit_count');
                }
                if (!Schema::hasColumn('ip_access_rules', 'updated_by')) {
                    $table->unsignedBigInteger('updated_by')->nullable()->after('created_by');
                }
                if (!Schema::hasColumn('ip_access_rules', 'unblocked_by')) {
                    $table->unsignedBigInteger('unblocked_by')->nullable()->after('updated_by');
                }
                if (!Schema::hasColumn('ip_access_rules', 'unblocked_at')) {
                    $table->timestamp('unblocked_at')->nullable()->after('unblocked_by');
                }
                if (!Schema::hasColumn('ip_access_rules', 'unblock_reason')) {
                    $table->string('unblock_reason', 255)->nullable()->after('unblocked_at');
                }
            });

            // Add composite index safely
            try {
                Schema::table('ip_access_rules', function (Blueprint $table) {
                    $table->index(['type', 'is_active', 'expires_at'], 'ip_rules_type_active_exp_idx');
                });
            } catch (\Throwable) {
                // Index already exists
            }
        }

        if (!Schema::hasTable('firewall_settings')) {
            Schema::create('firewall_settings', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('company_id')->nullable()->unique();
                $table->boolean('firewall_enabled')->default(true);
                $table->boolean('auto_block_enabled')->default(true);
                $table->boolean('rate_limiting_enabled')->default(true);
                $table->unsignedInteger('auto_block_duration_minutes')->default(120);
                $table->unsignedInteger('failed_login_threshold')->default(10);
                $table->unsignedInteger('failed_login_window_minutes')->default(15);
                $table->unsignedInteger('invalid_token_threshold')->default(15);
                $table->unsignedInteger('rate_limit_violation_threshold')->default(10);
                $table->unsignedInteger('suspicious_403_threshold')->default(20);
                $table->unsignedInteger('risk_score_block_threshold')->default(100);
                $table->json('rate_limits')->nullable();
                $table->text('trusted_proxies')->nullable();
                $table->boolean('notify_admins_on_auto_block')->default(true);
                $table->unsignedInteger('log_retention_days')->default(90);
                $table->unsignedBigInteger('updated_by')->nullable()->index();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('security_firewall_events')) {
            Schema::create('security_firewall_events', function (Blueprint $table) {
                $table->id();
                $table->string('ip_address', 45)->index();
                $table->unsignedBigInteger('user_id')->nullable()->index();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->unsignedBigInteger('branch_id')->nullable();
                $table->string('request_method', 10)->nullable();
                $table->string('endpoint', 255)->nullable();
                $table->string('user_agent', 500)->nullable();
                $table->string('event_type', 50)->index();
                $table->string('severity', 20)->default('info')->index();
                $table->integer('risk_delta')->default(0);
                $table->string('reason', 255)->nullable();
                $table->json('metadata')->nullable();
                $table->timestamp('created_at')->useCurrent()->index();

                $table->index(['ip_address', 'created_at'], 'fw_events_ip_created_idx');
                $table->index(['event_type', 'created_at'], 'fw_events_type_created_idx');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('security_firewall_events');
        Schema::dropIfExists('firewall_settings');
    }
};
