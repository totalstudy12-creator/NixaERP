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
        if (!Schema::hasTable('scheduled_job_executions')) {
            Schema::create('scheduled_job_executions', function (Blueprint $table) {
                $table->id();
                $table->string('job_key', 191)->index();
                $table->string('job_name', 191);
                $table->string('command_signature', 255)->nullable();
                $table->string('run_type', 32)->default('scheduled'); // 'scheduled', 'manual', 'queued'
                $table->string('status', 32)->default('running')->index(); // 'running', 'success', 'failed'
                $table->integer('exit_code')->nullable();
                $table->unsignedInteger('duration_ms')->nullable();
                $table->mediumText('output_log')->nullable();
                $table->text('error_message')->nullable();
                $table->unsignedBigInteger('triggered_by')->nullable()->index();
                $table->timestamp('started_at')->index();
                $table->timestamp('completed_at')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('scheduled_job_heartbeats')) {
            Schema::create('scheduled_job_heartbeats', function (Blueprint $table) {
                $table->id();
                $table->timestamp('last_heartbeat_at')->index();
                $table->string('source', 64)->default('scheduler');
                $table->string('status', 32)->default('healthy');
                $table->unsignedInteger('execution_count')->default(0);
                $table->json('payload')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('scheduled_job_settings')) {
            Schema::create('scheduled_job_settings', function (Blueprint $table) {
                $table->id();
                $table->string('job_key', 191)->unique();
                $table->boolean('is_enabled')->default(true);
                $table->timestamp('last_run_at')->nullable();
                $table->string('last_status', 32)->nullable();
                $table->unsignedInteger('last_duration_ms')->nullable();
                $table->unsignedInteger('consecutive_failures')->default(0);
                $table->timestamps();
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('scheduled_job_settings');
        Schema::dropIfExists('scheduled_job_heartbeats');
        Schema::dropIfExists('scheduled_job_executions');
    }
};
