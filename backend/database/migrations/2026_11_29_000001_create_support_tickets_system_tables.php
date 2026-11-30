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
        if (! Schema::hasTable('support_tickets')) {
            Schema::create('support_tickets', function (Blueprint $table) {
                $table->id();
                $table->string('ticket_number', 50)->unique();
                $table->foreignId('company_id')->constrained('companies')->cascadeOnDelete();
                $table->foreignId('branch_id')->nullable()->constrained('branches')->nullOnDelete();
                $table->foreignId('customer_id')->nullable()->constrained('customers')->nullOnDelete();
                $table->string('contact_person', 255)->nullable();
                $table->string('phone', 50)->nullable();
                $table->string('email', 255)->nullable();
                $table->string('subject', 255);
                $table->text('description');
                $table->string('category', 50)->default('general')->index();
                $table->string('priority', 20)->default('medium')->index(); // low, medium, high, urgent
                $table->string('status', 30)->default('new')->index(); // new, open, in_progress, pending, resolved, closed
                $table->string('source', 30)->default('erp')->index(); // erp, crm, whatsapp, phone, email, manual
                $table->string('source_reference', 255)->nullable()->index();
                $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('assigned_at')->nullable();
                $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
                $table->foreignId('resolved_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('resolved_at')->nullable();
                $table->text('resolution_notes')->nullable();
                $table->foreignId('closed_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('closed_at')->nullable();
                $table->text('closing_notes')->nullable();
                $table->foreignId('reopened_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('reopened_at')->nullable();
                $table->foreignId('first_response_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('first_response_at')->nullable();
                $table->timestamp('due_date')->nullable()->index();
                $table->timestamp('sla_response_due_at')->nullable();
                $table->timestamp('sla_resolution_due_at')->nullable();
                $table->boolean('sla_breached')->default(false)->index();
                $table->json('custom_fields')->nullable();
                $table->timestamps();
                $table->softDeletes();

                $table->index(['company_id', 'status']);
                $table->index(['company_id', 'assigned_to']);
                $table->index(['company_id', 'customer_id']);
                $table->index(['company_id', 'priority']);
            });
        }

        if (! Schema::hasTable('support_ticket_messages')) {
            Schema::create('support_ticket_messages', function (Blueprint $table) {
                $table->id();
                $table->foreignId('ticket_id')->constrained('support_tickets')->cascadeOnDelete();
                $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('author_type', 20)->default('staff'); // staff, customer, system
                $table->string('author_name', 255);
                $table->string('author_email', 255)->nullable();
                $table->string('type', 30)->default('public_reply')->index(); // public_reply, internal_note, status_change, assignment_change, sla_alert
                $table->text('message');
                $table->json('metadata')->nullable();
                $table->timestamps();
                $table->softDeletes();

                $table->index(['ticket_id', 'type']);
            });
        }

        if (! Schema::hasTable('support_ticket_attachments')) {
            Schema::create('support_ticket_attachments', function (Blueprint $table) {
                $table->id();
                $table->foreignId('ticket_id')->constrained('support_tickets')->cascadeOnDelete();
                $table->foreignId('message_id')->nullable()->constrained('support_ticket_messages')->nullOnDelete();
                $table->foreignId('uploaded_by')->nullable()->constrained('users')->nullOnDelete();
                $table->string('original_name', 255);
                $table->string('file_path', 500);
                $table->unsignedBigInteger('file_size')->default(0);
                $table->string('mime_type', 100);
                $table->boolean('is_internal')->default(false)->index();
                $table->timestamps();

                $table->index(['ticket_id', 'is_internal']);
            });
        }

        if (! Schema::hasTable('support_ticket_audits')) {
            Schema::create('support_ticket_audits', function (Blueprint $table) {
                $table->id();
                $table->foreignId('ticket_id')->constrained('support_tickets')->cascadeOnDelete();
                $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('action', 50)->index(); // created, assigned, status_changed, priority_changed, due_date_changed, resolved, reopened, closed
                $table->json('old_values')->nullable();
                $table->json('new_values')->nullable();
                $table->string('reason', 500)->nullable();
                $table->timestamps();

                $table->index(['ticket_id', 'action']);
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('support_ticket_audits');
        Schema::dropIfExists('support_ticket_attachments');
        Schema::dropIfExists('support_ticket_messages');
        Schema::dropIfExists('support_tickets');
    }
};
