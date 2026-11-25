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
        // 1. Extend audit_logs table with tamper-evidence and detailed request context
        if (Schema::hasTable('audit_logs')) {
            Schema::table('audit_logs', function (Blueprint $table) {
                if (!Schema::hasColumn('audit_logs', 'user_role')) {
                    $table->string('user_role', 100)->nullable()->after('user_email');
                }
                if (!Schema::hasColumn('audit_logs', 'http_method')) {
                    $table->string('http_method', 10)->nullable()->after('ip_address');
                }
                if (!Schema::hasColumn('audit_logs', 'route_path')) {
                    $table->string('route_path', 255)->nullable()->after('http_method');
                }
                if (!Schema::hasColumn('audit_logs', 'tamper_hash')) {
                    $table->char('tamper_hash', 64)->nullable()->after('reason');
                }
                if (!Schema::hasColumn('audit_logs', 'is_tampered')) {
                    $table->boolean('is_tampered')->default(false)->after('tamper_hash');
                }
            });
        }

        // 2. Create api_request_logs table for technical telemetry & performance monitoring
        if (!Schema::hasTable('api_request_logs')) {
            Schema::create('api_request_logs', function (Blueprint $table) {
                $table->id();
                $table->string('request_id', 64)->index();
                $table->string('method', 10)->index();
                $table->string('endpoint', 255)->index();
                $table->string('route_name', 150)->nullable();
                $table->unsignedSmallInteger('status_code')->index();
                $table->float('duration_ms', 10, 2)->index();
                $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->unsignedBigInteger('branch_id')->nullable()->index();
                $table->string('ip_address', 45)->nullable()->index();
                $table->text('user_agent')->nullable();
                $table->boolean('is_slow')->default(false)->index();
                $table->text('error_message')->nullable();
                $table->timestamp('created_at')->useCurrent()->index();

                $table->index(['created_at', 'id']);
                $table->index(['endpoint', 'created_at']);
                $table->index(['status_code', 'created_at']);
                $table->index(['company_id', 'created_at']);
            });
        }

        // 3. Create system_error_logs table for grouped exception & error monitoring
        if (!Schema::hasTable('system_error_logs')) {
            Schema::create('system_error_logs', function (Blueprint $table) {
                $table->id();
                $table->string('error_id', 64)->unique();
                $table->char('error_hash', 64)->index();
                $table->string('exception_class', 255)->index();
                $table->text('message');
                $table->string('file', 255);
                $table->unsignedInteger('line');
                $table->longText('stack_trace')->nullable();
                $table->string('module', 100)->default('System')->index();
                $table->string('endpoint', 255)->nullable()->index();
                $table->string('http_method', 10)->nullable();
                $table->string('request_id', 64)->nullable()->index();
                $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->unsignedBigInteger('branch_id')->nullable()->index();
                $table->unsignedInteger('occurrence_count')->default(1);
                $table->timestamp('first_seen_at')->useCurrent();
                $table->timestamp('last_seen_at')->useCurrent()->index();
                $table->string('status', 30)->default('unresolved')->index(); // unresolved, acknowledged, resolved
                $table->foreignId('resolved_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('resolved_at')->nullable();
                $table->text('resolution_notes')->nullable();
                $table->timestamps();

                $table->index(['status', 'last_seen_at']);
                $table->index(['company_id', 'status']);
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('system_error_logs');
        Schema::dropIfExists('api_request_logs');
        if (Schema::hasTable('audit_logs')) {
            Schema::table('audit_logs', function (Blueprint $table) {
                $columns = ['user_role', 'http_method', 'route_path', 'tamper_hash', 'is_tampered'];
                foreach ($columns as $column) {
                    if (Schema::hasColumn('audit_logs', $column)) {
                        $table->dropColumn($column);
                    }
                }
            });
        }
    }
};
