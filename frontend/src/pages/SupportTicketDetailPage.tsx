import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  FiLifeBuoy,
  FiArrowLeft,
  FiClock,
  FiAlertCircle,
  FiCheckCircle,
  FiUser,
  FiLock,
  FiMessageSquare,
  FiPaperclip,
  FiDownload,
  FiSend,
  FiX,
  FiCheck,
  FiRefreshCw,
  FiFileText,
  FiPhone,
  FiMail,
  FiExternalLink,
  FiAlertTriangle,
  FiActivity,
} from 'react-icons/fi';
import apiClient from '../api';
import {
  SupportTicket,
  SupportTicketMessage,
  SupportTicketAttachment,
  TicketStatus,
  TicketPriority,
} from '../types/supportTicket';

const STATUS_CONFIG: Record<TicketStatus, { label: string; bg: string; text: string; dot: string; border: string }> = {
  new: { label: 'New', bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200', dot: 'bg-sky-500' },
  open: { label: 'Open', bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', dot: 'bg-blue-500' },
  in_progress: { label: 'In Progress', bg: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-200', dot: 'bg-indigo-500' },
  pending: { label: 'Pending', bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-500' },
  resolved: { label: 'Resolved', bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-500' },
  closed: { label: 'Closed', bg: 'bg-slate-100', text: 'text-slate-600', border: 'border-slate-200', dot: 'bg-slate-400' },
};

const PRIORITY_CONFIG: Record<TicketPriority, { label: string; badge: string }> = {
  urgent: { label: 'Urgent', badge: 'bg-rose-50 text-rose-700 border-rose-200' },
  high: { label: 'High', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
  medium: { label: 'Medium', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
  low: { label: 'Low', badge: 'bg-slate-100 text-slate-600 border-slate-200' },
};

export const SupportTicketDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [ticket, setTicket] = useState<SupportTicket | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [users, setUsers] = useState<any[]>([]);

  // Reply Box State
  const [replyText, setReplyText] = useState('');
  const [replyType, setReplyType] = useState<'public_reply' | 'internal_note'>('public_reply');
  const [replyFiles, setReplyFiles] = useState<File[]>([]);
  const [submittingReply, setSubmittingReply] = useState(false);

  // Modals
  const [showResolveModal, setShowResolveModal] = useState(false);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [resolving, setResolving] = useState(false);

  const [showReopenModal, setShowReopenModal] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [reopening, setReopening] = useState(false);

  const [showCloseModal, setShowCloseModal] = useState(false);
  const [closingNotes, setClosingNotes] = useState('');
  const [closing, setClosing] = useState(false);

  // Load ticket details
  const fetchTicket = useCallback(async () => {
    if (!id) return;
    try {
      setLoading(true);
      setError(null);
      const res: any = await apiClient.getSupportTicket(Number(id));
      if (res.success || res.data) {
        setTicket(res.data);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load ticket details');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchTicket();
  }, [fetchTicket]);

  // Load users for assignment
  useEffect(() => {
    const loadUsers = async () => {
      try {
        const res: any = apiClient.getUsers ? await apiClient.getUsers() : await apiClient.request('GET', '/users');
        const list = Array.isArray(res) ? res : (res?.data || []);
        setUsers(list);
      } catch (err) {
        console.error('Failed to load users for assignment', err);
      }
    };
    loadUsers();
  }, []);

  // Post Reply or Internal Note
  const handlePostReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket || !replyText.trim()) return;

    try {
      setSubmittingReply(true);
      const formData = new FormData();
      formData.append('message', replyText.trim());
      formData.append('type', replyType);

      replyFiles.forEach((file) => {
        formData.append('attachments[]', file);
      });

      await apiClient.addSupportTicketMessage(ticket.id, formData);
      setReplyText('');
      setReplyFiles([]);
      fetchTicket();
    } catch (err: any) {
      alert(err?.response?.data?.message || err?.message || 'Failed to post message');
    } finally {
      setSubmittingReply(false);
    }
  };

  // Change Ticket Status
  const handleStatusChange = async (newStatus: string) => {
    if (!ticket) return;

    if (newStatus === 'resolved') {
      setShowResolveModal(true);
      return;
    }
    if (newStatus === 'closed') {
      setShowCloseModal(true);
      return;
    }

    try {
      await apiClient.updateSupportTicketStatus(ticket.id, newStatus);
      fetchTicket();
    } catch (err: any) {
      alert(err?.response?.data?.message || err?.message || 'Failed to update status');
    }
  };

  // Assign Ticket
  const handleAssignChange = async (newAssigneeId: string) => {
    if (!ticket) return;
    try {
      const val = newAssigneeId ? Number(newAssigneeId) : null;
      await apiClient.assignSupportTicket(ticket.id, val);
      fetchTicket();
    } catch (err: any) {
      alert(err?.response?.data?.message || err?.message || 'Failed to update assignment');
    }
  };

  // Confirm Resolve
  const handleConfirmResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket || !resolutionNotes.trim()) return;

    try {
      setResolving(true);
      await apiClient.resolveSupportTicket(ticket.id, resolutionNotes.trim());
      setShowResolveModal(false);
      setResolutionNotes('');
      fetchTicket();
    } catch (err: any) {
      alert(err?.response?.data?.message || err?.message || 'Failed to resolve ticket');
    } finally {
      setResolving(false);
    }
  };

  // Confirm Reopen
  const handleConfirmReopen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket || !reopenReason.trim()) return;

    try {
      setReopening(true);
      await apiClient.reopenSupportTicket(ticket.id, reopenReason.trim());
      setShowReopenModal(false);
      setReopenReason('');
      fetchTicket();
    } catch (err: any) {
      alert(err?.response?.data?.message || err?.message || 'Failed to reopen ticket');
    } finally {
      setReopening(false);
    }
  };

  // Confirm Close
  const handleConfirmClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket) return;

    try {
      setClosing(true);
      await apiClient.closeSupportTicket(ticket.id, closingNotes.trim());
      setShowCloseModal(false);
      setClosingNotes('');
      fetchTicket();
    } catch (err: any) {
      alert(err?.response?.data?.message || err?.message || 'Failed to close ticket');
    } finally {
      setClosing(false);
    }
  };

  if (loading && !ticket) {
    return (
      <div className="min-h-screen bg-slate-50/60 text-slate-900 flex items-center justify-center p-8">
        <div className="text-center space-y-3">
          <FiRefreshCw className="w-8 h-8 text-indigo-600 animate-spin mx-auto" />
          <p className="text-sm text-slate-500">Loading support ticket details...</p>
        </div>
      </div>
    );
  }

  if (error || !ticket) {
    return (
      <div className="min-h-screen bg-slate-50/60 text-slate-900 p-8 flex items-center justify-center">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-3xl p-6 text-center space-y-4 shadow-xl">
          <FiAlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900">Error Loading Ticket</h2>
          <p className="text-sm text-slate-500">{error || 'Ticket not found.'}</p>
          <button
            onClick={() => navigate('/crm/support-tickets')}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 rounded-xl text-sm font-semibold text-white shadow-sm"
          >
            Back to Support Tickets
          </button>
        </div>
      </div>
    );
  }

  const statusConf = STATUS_CONFIG[ticket.status] || STATUS_CONFIG.new;
  const priorityConf = PRIORITY_CONFIG[ticket.priority] || PRIORITY_CONFIG.medium;
  const isOverdue = ticket.is_overdue || (ticket.due_date && new Date(ticket.due_date) < new Date() && !['resolved', 'closed'].includes(ticket.status));

  return (
    <div className="min-h-full bg-gradient-to-b from-slate-50 via-slate-50 to-slate-100/60">
      <div className="mx-auto w-full max-w-[1900px] space-y-5 p-3 sm:p-4 lg:space-y-6 lg:p-6">
        
        {/* ── Signature RaptorERP Hero Header ── */}
        <section className="relative overflow-hidden rounded-2xl border border-slate-800/10 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 px-5 py-6 shadow-[0_20px_40px_-20px_rgba(15,23,42,0.45)] sm:px-7 lg:px-8 text-white">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-indigo-500/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 right-24 h-56 w-56 rounded-full bg-cyan-500/10 blur-3xl" />

          <div className="relative flex flex-col xl:flex-row xl:items-center xl:justify-between gap-5">
            <div className="flex items-start gap-4">
              <button
                type="button"
                onClick={() => navigate('/crm/support-tickets')}
                className="h-10 w-10 shrink-0 rounded-xl bg-white/10 hover:bg-white/20 transition flex items-center justify-center text-white backdrop-blur shadow-none"
                aria-label="Back to tickets"
              >
                <FiArrowLeft size={18} />
              </button>

              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-cyan-200 bg-white/10 px-2.5 py-0.5 rounded-full border border-white/15 backdrop-blur">
                    #{ticket.ticket_number}
                  </span>
                  <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusConf.bg} ${statusConf.text} ${statusConf.border}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${statusConf.dot}`} />
                    {statusConf.label}
                  </span>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${priorityConf.badge}`}>
                    {priorityConf.label} Priority
                  </span>
                  {isOverdue && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                      <FiAlertTriangle className="w-3 h-3 text-rose-300" /> Overdue
                    </span>
                  )}
                </div>

                <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-white line-clamp-1">
                  {ticket.subject}
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-300">
                  {ticket.category.toUpperCase()} · Reported by {ticket.contact_person || ticket.customer?.name || 'Customer'} on {new Date(ticket.created_at).toLocaleDateString()}
                </p>
              </div>
            </div>

            {/* Quick Lifecycle Controls */}
            <div className="flex flex-wrap items-center gap-2 self-start xl:self-auto">
              {ticket.status !== 'resolved' && ticket.status !== 'closed' ? (
                <>
                  {ticket.status !== 'in_progress' && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange('in_progress')}
                      className="h-10 px-4 rounded-xl border border-white/15 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 transition backdrop-blur shadow-none"
                    >
                      <FiClock className="w-3.5 h-3.5" /> Start Work
                    </button>
                  )}

                  {ticket.status !== 'pending' && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange('pending')}
                      className="h-10 px-4 rounded-xl border border-white/15 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition backdrop-blur shadow-none"
                    >
                      Mark Pending
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowResolveModal(true)}
                    className="h-10 px-4 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-500 hover:from-emerald-300 hover:to-emerald-400 text-slate-950 text-xs font-bold shadow-lg shadow-emerald-500/20 flex items-center gap-1.5 transition active:scale-95"
                  >
                    <FiCheckCircle className="w-4 h-4" /> Resolve Ticket
                  </button>
                </>
              ) : ticket.status === 'resolved' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowReopenModal(true)}
                    className="h-10 px-4 rounded-xl border border-amber-300/40 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30 text-xs font-semibold transition backdrop-blur"
                  >
                    Reopen Ticket
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCloseModal(true)}
                    className="h-10 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition"
                  >
                    Close Permanently
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowReopenModal(true)}
                  className="h-10 px-4 rounded-xl border border-amber-300/40 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30 text-xs font-semibold transition backdrop-blur"
                >
                  Reopen Ticket
                </button>
              )}

              <button
                type="button"
                onClick={() => fetchTicket()}
                className="h-10 w-10 rounded-xl border border-white/15 bg-white/10 text-white hover:bg-white/20 transition flex items-center justify-center backdrop-blur shadow-none"
                title="Refresh"
              >
                <FiRefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* Main Grid: Left Conversation Stream vs Right Meta Sidebar */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* LEFT / CENTER PANE: Conversation & Timeline */}
          <div className="lg:col-span-2 space-y-6">
            {/* Resolution Banner if resolved */}
            {ticket.status === 'resolved' && ticket.resolution_notes && (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1 shadow-sm">
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                  <FiCheckCircle className="w-4 h-4 text-emerald-600" /> Ticket Resolved
                </div>
                <p className="text-sm leading-relaxed">{ticket.resolution_notes}</p>
                {ticket.resolved_at && (
                  <div className="text-[11px] text-emerald-600">
                    Resolved on {new Date(ticket.resolved_at).toLocaleString()}
                  </div>
                )}
              </div>
            )}

            {/* Ticket Description Card */}
            <div className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between text-xs text-slate-500 border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <FiUser className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="font-semibold text-slate-800">
                    {ticket.contact_person || ticket.customer?.name || 'Customer'}
                  </span>
                  <span>reported issue</span>
                </div>
                <div>{new Date(ticket.created_at).toLocaleString()}</div>
              </div>

              <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                {ticket.description}
              </div>

              {/* Direct Attachments on Ticket */}
              {ticket.attachments && ticket.attachments.filter((a) => !a.message_id).length > 0 && (
                <div className="pt-3 border-t border-slate-100">
                  <div className="text-xs font-semibold text-slate-500 mb-2 flex items-center gap-1.5">
                    <FiPaperclip className="w-3.5 h-3.5 text-indigo-600" /> Attached Files:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {ticket.attachments.filter((a) => !a.message_id).map((att) => (
                      <a
                        key={att.id}
                        href={`/api/support-tickets/attachments/${att.id}/download`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 hover:text-indigo-600 hover:border-indigo-300 transition-colors shadow-sm"
                      >
                        <FiDownload className="w-3 h-3 text-slate-500" />
                        {att.original_name}
                        <span className="text-[10px] text-slate-400">
                          ({Math.round(att.file_size / 1024)} KB)
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Conversation Stream */}
            <div className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <FiMessageSquare className="w-3.5 h-3.5 text-indigo-600" /> Conversation &amp; Updates ({(ticket.messages || []).length})
              </h3>

              {(ticket.messages || []).map((msg) => {
                if (msg.type === 'status_change' || msg.type === 'assignment_change') {
                  return (
                    <div key={msg.id} className="flex items-center gap-3 py-2 px-4 rounded-xl bg-slate-100/70 border border-slate-200/60 text-xs text-slate-600">
                      <FiActivity className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>{msg.message}</span>
                      <span className="ml-auto text-[10px] text-slate-400">
                        {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  );
                }

                const isInternal = msg.type === 'internal_note';

                return (
                  <div
                    key={msg.id}
                    className={`rounded-2xl p-4 sm:p-5 border transition-all shadow-sm ${
                      isInternal
                        ? 'bg-amber-50/70 border-amber-300/80 text-amber-950'
                        : 'bg-white border-slate-200/80'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs border-b border-slate-100 pb-2 mb-3">
                      <div className="flex items-center gap-2">
                        <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                          isInternal ? 'bg-amber-100 text-amber-800 border border-amber-200' : 'bg-indigo-100 text-indigo-700 border border-indigo-200'
                        }`}>
                          {msg.author_name.slice(0, 2).toUpperCase()}
                        </div>
                        <span className="font-semibold text-slate-900">{msg.author_name}</span>
                        {isInternal && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-800 px-2 py-0.5 rounded border border-amber-300">
                            <FiLock className="w-2.5 h-2.5" /> Staff Only Note
                          </span>
                        )}
                      </div>

                      <div className="text-slate-400 text-[11px]">
                        {new Date(msg.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                      </div>
                    </div>

                    <div className={`text-sm whitespace-pre-wrap leading-relaxed ${isInternal ? 'text-amber-900' : 'text-slate-800'}`}>
                      {msg.message}
                    </div>

                    {/* Message Attachments */}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap gap-2">
                        {msg.attachments.map((att) => (
                          <a
                            key={att.id}
                            href={`/api/support-tickets/attachments/${att.id}/download`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 hover:text-indigo-600 hover:border-indigo-300 shadow-sm"
                          >
                            <FiDownload className="w-3 h-3 text-slate-500" />
                            {att.original_name}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Reply Box */}
            <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm space-y-4">
              {/* Tab selector for reply mode */}
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReplyType('public_reply')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                      replyType === 'public_reply'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <FiMessageSquare className="w-3.5 h-3.5" /> Public Reply (Customer Visible)
                  </button>

                  <button
                    type="button"
                    onClick={() => setReplyType('internal_note')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                      replyType === 'internal_note'
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <FiLock className="w-3.5 h-3.5" /> Internal Note (Staff Only)
                  </button>
                </div>

                {replyType === 'internal_note' && (
                  <span className="text-[11px] text-amber-700 italic hidden sm:inline">
                    Hidden from customer notifications
                  </span>
                )}
              </div>

              <form onSubmit={handlePostReply} className="space-y-3">
                <textarea
                  required
                  rows={4}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={
                    replyType === 'internal_note'
                      ? 'Write confidential staff notes, diagnosis steps, or internal instructions...'
                      : 'Write a response to the customer. When configured, this can notify the customer via WhatsApp / SMS...'
                  }
                  className={`w-full p-3.5 rounded-xl text-sm border focus:outline-none resize-none transition-colors ${
                    replyType === 'internal_note'
                      ? 'bg-amber-50/50 border-amber-300 text-amber-950 placeholder-amber-600/50 focus:bg-white focus:border-amber-500'
                      : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:bg-white focus:border-indigo-500'
                  }`}
                />

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  {/* File attachment input */}
                  <div>
                    <input
                      type="file"
                      multiple
                      id="reply-file-upload"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files) {
                          setReplyFiles(Array.from(e.target.files));
                        }
                      }}
                    />
                    <label
                      htmlFor="reply-file-upload"
                      className="cursor-pointer inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 transition-colors shadow-sm"
                    >
                      <FiPaperclip className="w-3.5 h-3.5 text-indigo-600" />
                      {replyFiles.length > 0 ? `${replyFiles.length} file(s) selected` : 'Attach Files'}
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={submittingReply || !replyText.trim()}
                    className={`px-5 py-2.5 rounded-xl text-sm font-semibold text-white flex items-center justify-center gap-2 transition-all disabled:opacity-50 shadow-sm ${
                      replyType === 'internal_note'
                        ? 'bg-amber-600 hover:bg-amber-700'
                        : 'bg-indigo-600 hover:bg-indigo-700'
                    }`}
                  >
                    <FiSend className="w-4 h-4" />
                    {submittingReply
                      ? 'Posting...'
                      : replyType === 'internal_note'
                      ? 'Add Staff Note'
                      : 'Send Reply'}
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* RIGHT SIDEBAR: Meta, Customer, and Audits */}
          <div className="space-y-6">
            {/* Customer 360 Card */}
            <div className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-4 shadow-sm">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 border-b border-slate-100 pb-2.5">
                <FiUser className="w-3.5 h-3.5 text-indigo-600" /> Customer Information
              </div>

              <div>
                <div className="text-base font-bold text-slate-900">
                  {ticket.customer?.name || ticket.contact_person || 'Direct Customer'}
                </div>

                {ticket.phone && (
                  <div className="flex items-center gap-2 text-xs text-slate-700 font-mono mt-2">
                    <FiPhone className="w-3.5 h-3.5 text-emerald-600" />
                    <a href={`tel:${ticket.phone}`} className="hover:underline">
                      {ticket.phone}
                    </a>
                  </div>
                )}

                {ticket.email && (
                  <div className="flex items-center gap-2 text-xs text-slate-700 mt-1.5">
                    <FiMail className="w-3.5 h-3.5 text-blue-600" />
                    <a href={`mailto:${ticket.email}`} className="hover:underline">
                      {ticket.email}
                    </a>
                  </div>
                )}

                {ticket.customer_id && (
                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                    <Link
                      to={`/customers/${ticket.customer_id}/ledger`}
                      className="inline-flex items-center gap-1.5 text-xs text-indigo-600 hover:text-indigo-800 font-semibold"
                    >
                      View Customer Ledger <FiExternalLink className="w-3 h-3" />
                    </Link>

                    {ticket.customer?.outstanding_amount !== undefined && (
                      <span className="text-xs font-mono text-amber-700 font-semibold">
                        Due: ₹{Number(ticket.customer.outstanding_amount).toLocaleString()}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Ticket Metadata Card */}
            <div className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-4 shadow-sm">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 border-b border-slate-100 pb-2.5">
                <FiFileText className="w-3.5 h-3.5 text-indigo-600" /> Ticket Properties
              </div>

              <div className="space-y-3 text-xs">
                {/* Assignee Control */}
                <div>
                  <label className="text-slate-600 block mb-1 font-semibold">
                    Assigned Staff
                  </label>
                  <select
                    value={ticket.assigned_to || ''}
                    onChange={(e) => handleAssignChange(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">Unassigned</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Category */}
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Category:</span>
                  <span className="text-slate-900 font-medium capitalize">{ticket.category}</span>
                </div>

                {/* Source */}
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Source:</span>
                  <span className="text-slate-700 font-medium uppercase text-[11px] bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    {ticket.source}
                  </span>
                </div>

                {/* Target Due Date */}
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Due Date:</span>
                  <span className={`font-mono font-medium ${isOverdue ? 'text-rose-600 font-bold' : 'text-slate-900'}`}>
                    {ticket.due_date ? new Date(ticket.due_date).toLocaleString() : '—'}
                  </span>
                </div>

                {/* SLA Response Due */}
                {ticket.sla_response_due_at && (
                  <div className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Response SLA:</span>
                    <span className="font-mono text-slate-700">
                      {new Date(ticket.sla_response_due_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                )}

                {/* First Response At */}
                {ticket.first_response_at && (
                  <div className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">First Responded:</span>
                    <span className="font-mono text-slate-700">
                      {new Date(ticket.first_response_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                )}

                {/* Company / Branch */}
                <div className="flex items-center justify-between py-1">
                  <span className="text-slate-500">Facility:</span>
                  <span className="text-slate-700">
                    {ticket.company?.name || 'Default Facility'}
                    {ticket.branch ? ` · ${ticket.branch.name}` : ''}
                  </span>
                </div>
              </div>
            </div>

            {/* Audit History Card */}
            {ticket.audits && ticket.audits.length > 0 && (
              <div className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-3 shadow-sm">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 border-b border-slate-100 pb-2.5">
                  <FiActivity className="w-3.5 h-3.5 text-indigo-600" /> Audit Log ({ticket.audits.length})
                </div>

                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                  {ticket.audits.map((a) => (
                    <div key={a.id} className="text-xs border-b border-slate-100 pb-2">
                      <div className="flex items-center justify-between text-slate-500 text-[11px]">
                        <span className="font-semibold text-slate-800 capitalize">{a.action.replace('_', ' ')}</span>
                        <span>{new Date(a.created_at).toLocaleDateString()}</span>
                      </div>
                      {a.reason && <p className="text-slate-600 text-[11px] mt-0.5">{a.reason}</p>}
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        By {a.user?.name || 'System'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RESOLVE MODAL */}
        {showResolveModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
            <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl text-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <FiCheckCircle className="text-emerald-600" /> Resolve Ticket #{ticket.ticket_number}
                </h3>
                <button onClick={() => setShowResolveModal(false)} className="text-slate-400 hover:text-slate-600">
                  <FiX className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleConfirmResolve} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Resolution Summary &amp; Customer Notes <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    required
                    rows={4}
                    value={resolutionNotes}
                    onChange={(e) => setResolutionNotes(e.target.value)}
                    placeholder="Explain how the incident was resolved. This will be visible on the resolution notice..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 resize-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowResolveModal(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resolving}
                    className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 shadow-sm"
                  >
                    {resolving ? 'Resolving...' : 'Confirm Resolution'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* REOPEN MODAL */}
        {showReopenModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
            <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl text-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <FiRefreshCw className="text-amber-600" /> Reopen Ticket #{ticket.ticket_number}
                </h3>
                <button onClick={() => setShowReopenModal(false)} className="text-slate-400 hover:text-slate-600">
                  <FiX className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleConfirmReopen} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Reason for Reopening <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    required
                    rows={4}
                    value={reopenReason}
                    onChange={(e) => setReopenReason(e.target.value)}
                    placeholder="Detail why this ticket is being reopened..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-amber-500 resize-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowReopenModal(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reopening}
                    className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 shadow-sm"
                  >
                    {reopening ? 'Reopening...' : 'Confirm Reopen'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* CLOSE MODAL */}
        {showCloseModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
            <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl text-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <FiCheck className="text-slate-600" /> Close Ticket #{ticket.ticket_number}
                </h3>
                <button onClick={() => setShowCloseModal(false)} className="text-slate-400 hover:text-slate-600">
                  <FiX className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleConfirmClose} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Closing Notes (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={closingNotes}
                    onChange={(e) => setClosingNotes(e.target.value)}
                    placeholder="Optional final closing remarks..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-slate-500 resize-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowCloseModal(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={closing}
                    className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 disabled:opacity-50 shadow-sm"
                  >
                    {closing ? 'Closing...' : 'Close Ticket'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
export default SupportTicketDetailPage;
