import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarCheck, CheckCircle2, ClipboardList, MessageSquare, Send, UserMinus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import apiClient from '../../api';
import { CrmFollowUpTaskItem, FollowUpOpportunitiesResponse, OpportunityCustomerItem } from '../../types/analytics';
import { formatInr, formatNumber } from './analyticsFormatters';

interface CustomerOpportunityListProps {
  data: FollowUpOpportunitiesResponse | null;
  tasks: CrmFollowUpTaskItem[];
  loading: boolean;
  canCreateTask: boolean;
  canSendWhatsApp: boolean;
  onTaskCreated: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type BucketKey = 'due_for_followup' | 'at_risk' | 'high_value_inactive' | 'new_without_repeat';

export const CustomerOpportunityList: React.FC<CustomerOpportunityListProps> = ({
  data,
  tasks,
  loading,
  canCreateTask,
  canSendWhatsApp,
  onTaskCreated,
  onSuccess,
  onError,
}) => {
  const [bucket, setBucket] = useState<BucketKey>('due_for_followup');
  const [taskModalItem, setTaskModalItem] = useState<OpportunityCustomerItem | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskNotes, setTaskNotes] = useState('');
  const [submittingTask, setSubmittingTask] = useState(false);

  const [waModalItem, setWaModalItem] = useState<OpportunityCustomerItem | null>(null);
  const [waText, setWaText] = useState('');
  const [sendingWa, setSendingWa] = useState(false);

  const canFin = data?.access?.can_view_financials ?? false;

  const openTaskDialog = (item: OpportunityCustomerItem) => {
    setTaskModalItem(item);
    setTaskTitle(`Follow up with ${item.customer_name} (${item.opportunity_type.replace(/_/g, ' ')})`);
    setTaskPriority(item.opportunity_type === 'at_risk' || item.opportunity_type === 'high_value_inactive' ? 'high' : 'medium');
    const due = new Date();
    due.setDate(due.getDate() + 2);
    setTaskDueDate(due.toISOString().slice(0, 10));
    setTaskNotes(item.reason);
  };

  const handleSubmitTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskModalItem || !taskTitle.trim()) return;
    setSubmittingTask(true);
    try {
      await apiClient.createAnalyticsFollowUpTask({
        customer_id: taskModalItem.customer_id,
        assigned_to: taskModalItem.assigned_salesperson_id || undefined,
        title: taskTitle.trim(),
        task_type: taskModalItem.opportunity_type === 'high_value_inactive' ? 'win_back' : 'retention_follow_up',
        priority: taskPriority,
        source_segment: taskModalItem.opportunity_type,
        due_date: taskDueDate || undefined,
        notes: taskNotes.trim() || undefined,
      });
      onSuccess(`CRM follow-up task created for ${taskModalItem.customer_name}.`);
      setTaskModalItem(null);
      onTaskCreated();
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Failed to create CRM follow-up task.');
    } finally {
      setSubmittingTask(false);
    }
  };

  const openWaDialog = (item: OpportunityCustomerItem) => {
    if (item.whatsapp_consent_status === 'opted_out') {
      onError(`${item.customer_name} has opted out of WhatsApp messages.`);
      return;
    }
    if (!item.whatsapp_number) {
      onError(`${item.customer_name} has no WhatsApp or mobile number on file.`);
      return;
    }
    setWaModalItem(item);
    setWaText(
      `Hello ${item.customer_name}, checking in from our team to see if you need assistance or restocking for your upcoming requirements.`
    );
  };

  const handleSendWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waModalItem?.whatsapp_number || !waText.trim()) return;
    setSendingWa(true);
    try {
      await apiClient.sendWhatsAppManualMessage({
        to_number: waModalItem.whatsapp_number,
        text: waText.trim(),
      });
      onSuccess(`WhatsApp follow-up dispatched via Wuapi to ${waModalItem.customer_name}.`);
      setWaModalItem(null);
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Failed to send WhatsApp message.');
    } finally {
      setSendingWa(false);
    }
  };

  const buckets: Array<{ key: BucketKey; label: string; count: number; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'due_for_followup', label: 'Due for Follow-up', count: data?.counts?.due_for_followup ?? 0, icon: CalendarCheck },
    { key: 'at_risk', label: 'At-Risk Customers', count: data?.counts?.at_risk ?? 0, icon: AlertTriangle },
    { key: 'high_value_inactive', label: 'High-Value Inactive', count: data?.counts?.high_value_inactive ?? 0, icon: UserMinus },
    { key: 'new_without_repeat', label: 'New Without Repeat', count: data?.counts?.new_without_repeat ?? 0, icon: ClipboardList },
  ];

  const rows: OpportunityCustomerItem[] = data?.[bucket] ?? [];

  return (
    <div className="space-y-5">
      {/* Bucket Tabs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {buckets.map((b) => {
          const Icon = b.icon;
          const active = bucket === b.key;
          return (
            <button
              key={b.key}
              type="button"
              onClick={() => setBucket(b.key)}
              className={`flex items-center justify-between rounded-2xl border p-4 text-left transition ${
                active
                  ? 'border-indigo-600 bg-indigo-50/50 ring-2 ring-indigo-500/20 dark:bg-indigo-950/30'
                  : 'border-slate-200/80 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <div>
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{b.label}</span>
                <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{formatNumber(b.count)}</p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Icon className="h-5 w-5" />
              </span>
            </button>
          );
        })}
      </div>

      {/* Actionable Customer Opportunity Table */}
      <Card className="border-slate-200/80 dark:border-slate-800">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold">Customer Retention Opportunity List</CardTitle>
          <CardDescription className="text-xs">
            Create CRM follow-up tasks directly or initiate consent-respecting WhatsApp outreach via Wuapi (no automated promotional blasts).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-64 w-full" />
          ) : rows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">No customers currently fall into this retention bucket.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                  <tr>
                    <th className="px-3 py-2.5">Customer</th>
                    <th className="px-3 py-2.5">Last Purchase</th>
                    <th className="px-3 py-2.5 text-right">Days Since</th>
                    <th className="px-3 py-2.5 text-right">Invoices</th>
                    <th className="px-3 py-2.5 text-right">Avg Interval</th>
                    {canFin && (
                      <>
                        <th className="px-3 py-2.5 text-right">Historical Rev</th>
                        <th className="px-3 py-2.5 text-right">Outstanding</th>
                      </>
                    )}
                    <th className="px-3 py-2.5">Salesperson</th>
                    <th className="px-3 py-2.5">Reason</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows.map((item) => (
                    <tr key={item.customer_id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="px-3 py-2.5">
                        <Link
                          to={`/analytics/customer-invoice/customer/${item.customer_id}`}
                          className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          {item.customer_name}
                        </Link>
                        {item.phone && <div className="font-mono text-[10px] text-slate-400">{item.phone}</div>}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">{item.last_purchase}</td>
                      <td className="px-3 py-2.5 text-right font-semibold">{item.days_since_last_purchase}d</td>
                      <td className="px-3 py-2.5 text-right">{item.total_invoices}</td>
                      <td className="px-3 py-2.5 text-right">
                        {item.avg_purchase_interval !== null && item.avg_purchase_interval !== undefined
                          ? `${item.avg_purchase_interval}d`
                          : '—'}
                      </td>
                      {canFin && (
                        <>
                          <td className="px-3 py-2.5 text-right font-semibold">{formatInr(item.historical_revenue)}</td>
                          <td className="px-3 py-2.5 text-right text-amber-700 dark:text-amber-400">
                            {formatInr(item.outstanding_balance)}
                          </td>
                        </>
                      )}
                      <td className="px-3 py-2.5">{item.assigned_salesperson}</td>
                      <td className="px-3 py-2.5 max-w-xs text-[11px] text-slate-600 dark:text-slate-400">{item.reason}</td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {canCreateTask && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openTaskDialog(item)}
                              className="h-7 gap-1 text-[11px]"
                            >
                              <ClipboardList className="h-3 w-3" />
                              Create Task
                            </Button>
                          )}
                          {canSendWhatsApp && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={item.whatsapp_consent_status === 'opted_out' || !item.whatsapp_number}
                              onClick={() => openWaDialog(item)}
                              title={
                                item.whatsapp_consent_status === 'opted_out'
                                  ? 'Customer opted out of WhatsApp'
                                  : !item.whatsapp_number
                                  ? 'No WhatsApp number'
                                  : 'Send consent-aware WhatsApp via Wuapi'
                              }
                              className="h-7 gap-1 text-[11px] text-emerald-700 border-emerald-200 hover:bg-emerald-50 dark:border-emerald-900 dark:text-emerald-400"
                            >
                              <MessageSquare className="h-3 w-3" />
                              WhatsApp
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Open CRM Follow-up Tasks List */}
      {tasks.length > 0 && (
        <Card className="border-slate-200/80 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">Recent CRM Follow-up Tasks</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <tr>
                  <th className="px-3 py-2">Task</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Priority</th>
                  <th className="px-3 py-2">Due Date</th>
                  <th className="px-3 py-2">Assignee</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tasks.map((t) => (
                  <tr key={t.id}>
                    <td className="px-3 py-2 font-medium">{t.title}</td>
                    <td className="px-3 py-2">{t.customer?.name || `#${t.customer_id}`}</td>
                    <td className="px-3 py-2 capitalize">
                      <Badge variant="outline" className="text-[10px]">{t.priority}</Badge>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">{t.due_date || '—'}</td>
                    <td className="px-3 py-2">{t.assignee?.name || 'Unassigned'}</td>
                    <td className="px-3 py-2 capitalize">
                      <Badge variant={t.status === 'completed' ? 'default' : 'secondary'} className="text-[10px]">
                        {t.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {t.status !== 'completed' && canCreateTask && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 gap-1 text-[11px] text-emerald-700"
                          onClick={async () => {
                            await apiClient.updateAnalyticsFollowUpTask(t.id, { status: 'completed' });
                            onSuccess('Task marked completed.');
                            onTaskCreated();
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Complete
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Create CRM Follow-up Task Dialog */}
      <Dialog open={Boolean(taskModalItem)} onOpenChange={(open) => !open && setTaskModalItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Create CRM Follow-up Task</DialogTitle>
            <DialogDescription className="text-xs">
              Assign a retention follow-up action for {taskModalItem?.customer_name}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitTask} className="space-y-3">
            <div>
              <label className="text-xs font-semibold">Task Title</label>
              <Input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} required className="mt-1 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold">Priority</label>
                <select
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as typeof taskPriority)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold">Due Date</label>
                <Input type="date" value={taskDueDate} onChange={(e) => setTaskDueDate(e.target.value)} className="mt-1 text-xs" />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold">Notes</label>
              <textarea
                rows={3}
                value={taskNotes}
                onChange={(e) => setTaskNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setTaskModalItem(null)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submittingTask}>
                {submittingTask ? 'Saving...' : 'Create Task'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Consent-Aware Wuapi WhatsApp Outreach Dialog */}
      <Dialog open={Boolean(waModalItem)} onOpenChange={(open) => !open && setWaModalItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Send WhatsApp Follow-up (Wuapi)</DialogTitle>
            <DialogDescription className="text-xs">
              Recipient: {waModalItem?.customer_name} ({waModalItem?.whatsapp_number}) • Consent: {waModalItem?.whatsapp_consent_status}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSendWhatsApp} className="space-y-3">
            <textarea
              rows={4}
              required
              value={waText}
              onChange={(e) => setWaText(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setWaModalItem(null)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={sendingWa} className="gap-1.5">
                <Send className="h-3.5 w-3.5" />
                {sendingWa ? 'Sending...' : 'Send via Wuapi'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};
