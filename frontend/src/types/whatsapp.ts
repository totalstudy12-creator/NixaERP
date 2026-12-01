export interface WhatsAppAccount {
  id: number;
  company_id?: number | null;
  branch_id?: number | null;
  account_id: string;
  name: string;
  phone?: string | null;
  status: 'initializing' | 'qr_ready' | 'connecting' | 'ready' | 'disconnected';
  profile_name?: string | null;
  proxy_location?: {
    country: string;
    city: string;
  } | null;
  qr_code_url?: string | null;
  pairing_code?: string | null;
  pairing_code_expires_at?: string | null;
  is_active: boolean;
  is_default: boolean;
  last_connected_at?: string | null;
  disconnect_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export interface WhatsAppMessage {
  id: number;
  company_id?: number | null;
  branch_id?: number | null;
  account_id?: string | null;
  customer_id?: number | null;
  message_id?: string | null;
  to_number: string;
  type: 'text' | 'document' | 'image';
  category: 'invoice' | 'ledger' | 'reminder' | 'receipt' | 'admin_summary' | 'manual';
  reference_type?: string | null;
  reference_id?: number | null;
  status: 'queued' | 'sent' | 'delivered' | 'read' | 'failed' | 'cancelled';
  idempotency_key?: string | null;
  text?: string | null;
  media_meta?: {
    filename?: string;
    mimeType?: string;
    size?: number;
    upload_id?: string;
  } | null;
  error_code?: string | null;
  error_message?: string | null;
  sent_at?: string | null;
  delivered_at?: string | null;
  read_at?: string | null;
  failed_at?: string | null;
  retry_count: number;
  created_at: string;
  updated_at: string;
  customer?: {
    id: number;
    name: string;
    phone?: string;
    whatsapp_number?: string;
  } | null;
  account?: {
    id: number;
    account_id: string;
    name: string;
  } | null;
}

export interface WhatsAppSettings {
  is_configured: boolean;
  has_api_key?: boolean;
  has_webhook_secret?: boolean;
  api_key?: string | null;
  api_key_masked?: string | null;
  webhook_secret?: string | null;
  webhook_secret_masked?: string | null;
  webhook_url: string;
  emergency_stop: boolean;
  auto_send_invoices: boolean;
  auto_send_reminders: boolean;
  auto_send_receipts: boolean;
  auto_admin_summary: boolean;
  admin_numbers: string;
  admin_numbers_list?: string[];
  reminder_min_amount: number;
  proxy_country: string;
  proxy_city: string;
}

export interface WhatsAppStats {
  total: number;
  queued: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
}
