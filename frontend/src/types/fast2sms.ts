export interface Fast2SmsSettings {
  is_configured: boolean;
  api_key_masked: string | null;
  default_route: 'q' | 'dlt' | 'otp';
  sender_id: string;
  entity_id: string;
  primary_provider: 'fast2sms' | 'twilio';
  auto_send_invoices: boolean;
  auto_send_receipts: boolean;
  auto_send_reminders: boolean;
  auto_low_stock_alerts: boolean;
  admin_mobile_numbers: string;
  wallet_balance: number | null;
  wallet_status: boolean;
  wallet_message: string;
}

export interface Fast2SmsTemplate {
  name: string;
  description: string;
  route: 'q' | 'dlt' | 'otp';
  dlt_id: string;
  dlt_sender: string;
  body: string;
  variables: string[];
}

export interface Fast2SmsLog {
  id: number;
  user_id: number | null;
  channel: string;
  provider: string;
  recipient: string;
  status: 'sent' | 'failed' | 'queued';
  provider_message_id: string | null;
  error_message: string | null;
  sent_at: string | null;
  created_at: string;
}
