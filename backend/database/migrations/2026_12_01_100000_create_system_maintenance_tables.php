<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('maintenance_settings')) {
            Schema::create('maintenance_settings', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->boolean('is_enabled')->default(false)->index();
                $table->string('mode', 20)->default('normal')->index(); // normal | full | read_only
                $table->string('title', 160)->default('System Under Maintenance');
                $table->text('message')->nullable();
                $table->string('support_email', 160)->nullable();
                $table->string('support_phone', 40)->nullable();
                $table->string('support_url', 255)->nullable();
                $table->string('logo_url', 255)->nullable();
                $table->string('primary_color', 20)->default('#4f46e5');
                $table->string('timezone', 64)->default('Asia/Kolkata');
                $table->timestamp('scheduled_start_at')->nullable()->index();
                $table->timestamp('scheduled_end_at')->nullable()->index();
                $table->timestamp('estimated_completion_at')->nullable();
                $table->string('schedule_state', 24)->default('none')->index(); // none | scheduled | active | completed | cancelled
                $table->boolean('auto_restore')->default(true);
                $table->unsignedInteger('notify_advance_minutes')->default(30);
                $table->json('notify_channels')->nullable();
                $table->timestamp('advance_notified_at')->nullable();
                $table->timestamp('activated_notified_at')->nullable();
                $table->timestamp('activated_at')->nullable();
                $table->timestamp('disabled_at')->nullable();
                $table->string('reason', 500)->nullable();
                $table->unsignedBigInteger('updated_by')->nullable()->index();
                $table->timestamps();

                $table->unique('company_id');
            });
        }

        if (!Schema::hasTable('maintenance_schedules')) {
            Schema::create('maintenance_schedules', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->string('title', 160);
                $table->text('message')->nullable();
                $table->string('mode', 20)->default('full'); // full | read_only
                $table->string('timezone', 64)->default('Asia/Kolkata');
                $table->timestamp('start_at')->index();
                $table->timestamp('end_at')->nullable()->index();
                $table->string('status', 24)->default('scheduled')->index(); // scheduled | active | completed | cancelled
                $table->boolean('auto_restore')->default(true);
                $table->unsignedInteger('notify_advance_minutes')->default(30);
                $table->json('notify_channels')->nullable();
                $table->timestamp('advance_notified_at')->nullable();
                $table->timestamp('activated_at')->nullable();
                $table->timestamp('completed_at')->nullable();
                $table->timestamp('cancelled_at')->nullable();
                $table->string('reason', 500)->nullable();
                $table->unsignedBigInteger('created_by')->nullable()->index();
                $table->unsignedBigInteger('updated_by')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('maintenance_audit_logs')) {
            Schema::create('maintenance_audit_logs', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->string('event', 64)->index();
                $table->string('previous_mode', 20)->nullable();
                $table->string('new_mode', 20)->nullable();
                $table->string('action_performed', 120);
                $table->unsignedBigInteger('user_id')->nullable()->index();
                $table->string('user_name', 150)->nullable();
                $table->string('user_email', 150)->nullable();
                $table->timestamp('scheduled_start_at')->nullable();
                $table->timestamp('scheduled_end_at')->nullable();
                $table->string('reason', 500)->nullable();
                $table->string('ip_address', 45)->nullable();
                $table->string('request_id', 64)->nullable();
                $table->json('metadata')->nullable();
                $table->timestamp('created_at')->useCurrent()->index();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('maintenance_audit_logs');
        Schema::dropIfExists('maintenance_schedules');
        Schema::dropIfExists('maintenance_settings');
    }
};
