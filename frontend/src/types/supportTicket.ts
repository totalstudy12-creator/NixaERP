export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TicketStatus = 'new' | 'open' | 'in_progress' | 'pending' | 'resolved' | 'closed';
export type TicketCategory = 'technical' | 'billing' | 'product' | 'delivery' | 'service' | 'general';
export type TicketSource = 'erp' | 'crm' | 'whatsapp' | 'phone' | 'email' | 'manual';
export type MessageType = 'public_reply' | 'internal_note' | 'status_change' | 'assignment_change' | 'sla_alert';

export interface SupportTicketAttachment {
  id: number;
  ticket_id: number;
  message_id?: number | null;
  uploaded_by?: number | null;
  original_name: string;
  file_path: string;
  file_size: number;
  mime_type: string;
  is_internal: boolean;
  created_at: string;
  uploaded_by_user?: {
    id: number;
    name: string;
  };
}

export interface SupportTicketMessage {
  id: number;
  ticket_id: number;
  user_id?: number | null;
  author_type: 'staff' | 'customer' | 'system';
  author_name: string;
  author_email?: string | null;
  type: MessageType;
  message: string;
  metadata?: Record<string, any> | null;
  created_at: string;
  user?: {
    id: number;
    name: string;
    email: string;
  };
  attachments?: SupportTicketAttachment[];
}

export interface SupportTicketAudit {
  id: number;
  ticket_id: number;
  user_id?: number | null;
  action: string;
  old_values?: Record<string, any> | null;
  new_values?: Record<string, any> | null;
  reason?: string | null;
  created_at: string;
  user?: {
    id: number;
    name: string;
  };
}

export interface SupportTicket {
  id: number;
  ticket_number: string;
  company_id: number;
  branch_id?: number | null;
  customer_id?: number | null;
  contact_person?: string | null;
  phone?: string | null;
  email?: string | null;
  subject: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  source: TicketSource;
  source_reference?: string | null;
  assigned_to?: number | null;
  assigned_at?: string | null;
  created_by?: number | null;
  resolved_by?: number | null;
  resolved_at?: string | null;
  resolution_notes?: string | null;
  closed_by?: number | null;
  closed_at?: string | null;
  closing_notes?: string | null;
  reopened_by?: number | null;
  reopened_at?: string | null;
  first_response_by?: number | null;
  first_response_at?: string | null;
  due_date?: string | null;
  sla_response_due_at?: string | null;
  sla_resolution_due_at?: string | null;
  sla_breached: boolean;
  custom_fields?: Record<string, any> | null;
  created_at: string;
  updated_at: string;
  is_overdue?: boolean;
  can_view_internal_notes?: boolean;

  // Relations
  company?: { id: number; name: string };
  branch?: { id: number; name: string };
  customer?: {
    id: number;
    name: string;
    phone?: string;
    email?: string;
    outstanding_amount?: number;
  };
  assigned_to_user?: {
    id: number;
    name: string;
    email: string;
    phone?: string;
  };
  created_by_user?: { id: number; name: string; email: string };
  resolved_by_user?: { id: number; name: string; email: string };
  closed_by_user?: { id: number; name: string; email: string };
  reopened_by_user?: { id: number; name: string; email: string };
  messages?: SupportTicketMessage[];
  attachments?: SupportTicketAttachment[];
  audits?: SupportTicketAudit[];
}

export interface SupportTicketStats {
  total: number;
  open: number;
  new: number;
  in_progress: number;
  pending: number;
  resolved: number;
  closed: number;
  overdue: number;
  unassigned: number;
  high_priority: number;
  assigned_to_me: number;
}

export interface TicketFilterParams {
  search?: string;
  status?: string;
  priority?: string;
  category?: string;
  assigned_to?: string | number;
  customer_id?: number;
  company_id?: number;
  branch_id?: number;
  overdue?: boolean;
  created_from?: string;
  created_to?: string;
  page?: number;
  per_page?: number;
}

export interface CreateTicketPayload {
  subject: string;
  description: string;
  category?: string;
  priority?: TicketPriority;
  status?: TicketStatus;
  customer_id?: number | null;
  contact_person?: string;
  phone?: string;
  email?: string;
  company_id?: number;
  branch_id?: number;
  assigned_to?: number | null;
  due_date?: string;
  source?: string;
}
