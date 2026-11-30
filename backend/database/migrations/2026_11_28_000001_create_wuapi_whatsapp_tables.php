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
        if (!Schema::hasTable('whatsapp_accounts')) {
            Schema::create('whatsapp_accounts', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->unsignedBigInteger('branch_id')->nullable()->index();
                $table->string('account_id', 100)->unique();
                $table->string('name', 150);
                $table->string('phone', 50)->nullable();
                $table->string('status', 50)->default('initializing')->index();
                $table->string('profile_name', 150)->nullable();
                $table->json('proxy_location')->nullable();
                $table->text('qr_code_url')->nullable();
                $table->string('pairing_code', 50)->nullable();
                $table->timestamp('pairing_code_expires_at')->nullable();
                $table->boolean('is_active')->default(true);
                $table->boolean('is_default')->default(false);
                $table->timestamp('last_connected_at')->nullable();
                $table->string('disconnect_reason', 255)->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('whatsapp_messages')) {
            Schema::create('whatsapp_messages', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->unsignedBigInteger('branch_id')->nullable()->index();
                $table->string('account_id', 100)->nullable()->index();
                $table->unsignedBigInteger('customer_id')->nullable()->index();
                $table->string('message_id', 100)->nullable()->index();
                $table->string('to_number', 50);
                $table->string('type', 30)->default('text');
                $table->string('category', 50)->default('manual')->index();
                $table->string('reference_type', 50)->nullable()->index();
                $table->unsignedBigInteger('reference_id')->nullable()->index();
                $table->string('status', 30)->default('queued')->index();
                $table->string('idempotency_key', 120)->unique()->nullable();
                $table->text('text')->nullable();
                $table->json('media_meta')->nullable();
                $table->string('error_code', 100)->nullable();
                $table->text('error_message')->nullable();
                $table->timestamp('sent_at')->nullable();
                $table->timestamp('delivered_at')->nullable();
                $table->timestamp('read_at')->nullable();
                $table->timestamp('failed_at')->nullable();
                $table->unsignedSmallInteger('retry_count')->default(0);
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('whatsapp_templates')) {
            Schema::create('whatsapp_templates', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('company_id')->nullable()->index();
                $table->unsignedBigInteger('branch_id')->nullable()->index();
                $table->string('category', 50)->index();
                $table->string('language', 10)->default('en')->index();
                $table->string('name', 120);
                $table->text('content');
                $table->json('variables')->nullable();
                $table->boolean('is_active')->default(true);
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('whatsapp_webhook_events')) {
            Schema::create('whatsapp_webhook_events', function (Blueprint $table) {
                $table->id();
                $table->string('event_id', 100)->unique();
                $table->string('event_type', 100)->index();
                $table->json('payload');
                $table->timestamp('processed_at')->nullable();
                $table->timestamps();
            });
        }

        if (Schema::hasTable('customers')) {
            Schema::table('customers', function (Blueprint $table) {
                if (!Schema::hasColumn('customers', 'whatsapp_number')) {
                    $table->string('whatsapp_number', 50)->nullable()->after('phone');
                }
                if (!Schema::hasColumn('customers', 'whatsapp_consent_status')) {
                    $table->string('whatsapp_consent_status', 30)->default('unconfirmed')->after('whatsapp_number');
                }
                if (!Schema::hasColumn('customers', 'whatsapp_consent_at')) {
                    $table->timestamp('whatsapp_consent_at')->nullable()->after('whatsapp_consent_status');
                }
                if (!Schema::hasColumn('customers', 'whatsapp_opt_out_at')) {
                    $table->timestamp('whatsapp_opt_out_at')->nullable()->after('whatsapp_consent_at');
                }
                if (!Schema::hasColumn('customers', 'whatsapp_preferred_language')) {
                    $table->string('whatsapp_preferred_language', 10)->default('en')->after('whatsapp_opt_out_at');
                }
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('customers')) {
            Schema::table('customers', function (Blueprint $table) {
                $cols = ['whatsapp_number', 'whatsapp_consent_status', 'whatsapp_consent_at', 'whatsapp_opt_out_at', 'whatsapp_preferred_language'];
                foreach ($cols as $col) {
                    if (Schema::hasColumn('customers', $col)) {
                        $table->dropColumn($col);
                    }
                }
            });
        }
        Schema::dropIfExists('whatsapp_webhook_events');
        Schema::dropIfExists('whatsapp_templates');
        Schema::dropIfExists('whatsapp_messages');
        Schema::dropIfExists('whatsapp_accounts');
    }
};
