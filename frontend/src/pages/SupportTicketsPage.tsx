import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  FiLifeBuoy,
  FiSearch,
  FiPlus,
  FiFilter,
  FiClock,
  FiAlertCircle,
  FiCheckCircle,
  FiUserCheck,
  FiUserX,
  FiPaperclip,
  FiX,
  FiArrowRight,
  FiRefreshCw,
  FiMessageSquare,
  FiShield,
  FiChevronLeft,
  FiChevronRight,
  FiTrash2,
  FiCheck,
  FiDownload,
  FiActivity,
} from 'react-icons/fi';
import apiClient from '../api';
import {
  SupportTicket,
  SupportTicketStats,
  TicketPriority,
  TicketStatus,
  TicketCategory,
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

export const SupportTicketsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [stats, setStats] = useState<SupportTicketStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState(searchParams.get('search') || '');
  const [selectedStatus, setSelectedStatus] = useState<string>(searchParams.get('status') || 'all');
  const [selectedPriority, setSelectedPriority] = useState<string>(searchParams.get('priority') || 'all');
  const [selectedCategory, setSelectedCategory] = useState<string>(searchParams.get('category') || 'all');
  const [overdueOnly, setOverdueOnly] = useState<boolean>(searchParams.get('overdue') === '1');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [customers, setCustomers] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);

  // Create Form State
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    subject: '',
    description: '',
    category: 'general' as TicketCategory,
    priority: 'medium' as TicketPriority,
    customer_id: '',
    contact_person: '',
    phone: '',
    email: '',
    assigned_to: '',
    due_date: '',
  });
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

  // Quick Resolve Modal State
  const [resolveModalTicket, setResolveModalTicket] = useState<SupportTicket | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [resolving, setResolving] = useState(false);

  // Load tickets & stats
  const fetchTickets = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const params: Record<string, unknown> = {
        page,
        per_page: 15,
      };

      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (selectedStatus !== 'all') params.status = selectedStatus;
      if (selectedPriority !== 'all') params.priority = selectedPriority;
      if (selectedCategory !== 'all') params.category = selectedCategory;
      if (overdueOnly) params.overdue = 1;

      const res: any = await apiClient.getSupportTickets(params);
      if (res.success || res.data) {
        setTickets(res.data || []);
        if (res.stats) setStats(res.stats);
        if (res.meta) {
          setTotalPages(res.meta.last_page || 1);
          setTotalCount(res.meta.total || 0);
        }
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load support tickets');
    } finally {
      setLoading(false);
    }
  }, [page, searchTerm, selectedStatus, selectedPriority, selectedCategory, overdueOnly]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  // Load supporting masters (customers & staff users) for create modal
  useEffect(() => {
    const loadMasters = async () => {
      try {
        const [custRes, userRes]: any = await Promise.allSettled([
          apiClient.getCustomers ? apiClient.getCustomers(1) : apiClient.request('GET', '/customers?per_page=100'),
          apiClient.getUsers ? apiClient.getUsers() : apiClient.request('GET', '/users'),
        ]);

        if (custRes.status === 'fulfilled') {
          const val = custRes.value;
          const list = Array.isArray(val) ? val : (val?.data || []);
          setCustomers(list);
        }

        if (userRes.status === 'fulfilled') {
          const val = userRes.value;
          const list = Array.isArray(val) ? val : (val?.data || []);
          setUsers(list);
        }
      } catch (err) {
        console.error('Failed to load customers or staff for ticket creation', err);
      }
    };

    loadMasters();
  }, []);

  // Handle Customer Selection in Create Modal
  const handleCustomerChange = (customerId: string) => {
    const cust = customers.find((c) => String(c.id) === customerId);
    setCreateForm((prev) => ({
      ...prev,
      customer_id: customerId,
      contact_person: cust?.contact_person || cust?.name || prev.contact_person,
      phone: cust?.phone || prev.phone,
      email: cust?.email || prev.email,
    }));
  };

  // Submit Create Ticket
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.subject.trim() || !createForm.description.trim()) {
      alert('Please enter a subject and description for the ticket.');
      return;
    }

    try {
      setCreating(true);
      const formData = new FormData();
      formData.append('subject', createForm.subject);
      formData.append('description', createForm.description);
      formData.append('category', createForm.category);
      formData.append('priority', createForm.priority);
      if (createForm.customer_id) formData.append('customer_id', createForm.customer_id);
      if (createForm.contact_person) formData.append('contact_person', createForm.contact_person);
      if (createForm.phone) formData.append('phone', createForm.phone);
      if (createForm.email) formData.append('email', createForm.email);
      if (createForm.assigned_to) formData.append('assigned_to', createForm.assigned_to);
      if (createForm.due_date) formData.append('due_date', createForm.due_date);

      selectedFiles.forEach((f) => {
        formData.append('attachments[]', f);
      });

      await apiClient.createSupportTicket(formData);
      setShowCreateModal(false);
      setCreateForm({
        subject: '',
        description: '',
        category: 'general',
        priority: 'medium',
        customer_id: '',
        contact_person: '',
        phone: '',
        email: '',
        assigned_to: '',
        due_date: '',
      });
      setSelectedFiles([]);
      fetchTickets();
    } catch (err: any) {
      alert(err?.response?.data?.message || err?.message || 'Failed to create support ticket');
    } finally {
      setCreating(false);
    }
  };

  // Submit Quick Resolve
  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolveModalTicket) return;
    if (!resolutionNotes.trim()) {
      alert('Please enter the resolution notes.');
      return;
    }

    try {
      setResolving(true);
      await apiClient.resolveSupportTicket(resolveModalTicket.id, resolutionNotes.trim());
      setResolveModalTicket(null);
      setResolutionNotes('');
      fetchTickets();
    } catch (err: any) {
      alert(err?.response?.data?.message || err?.message || 'Failed to resolve ticket');
    } finally {
      setResolving(false);
    }
  };

  // Delete Ticket
  const handleDeleteTicket = async (ticket: SupportTicket) => {
    if (!window.confirm(`Are you sure you want to delete ticket #${ticket.ticket_number}?`)) {
      return;
    }

    try {
      await apiClient.deleteSupportTicket(ticket.id);
      fetchTickets();
    } catch (err: any) {
      alert(err?.response?.data?.message || err?.message || 'Failed to delete ticket');
    }
  };

  return (
    <div className="min-h-full bg-gradient-to-b from-slate-50 via-slate-50 to-slate-100/60">
      <div className="mx-auto w-full max-w-[1900px] space-y-5 p-3 sm:p-4 lg:space-y-6 lg:p-6">
        
        {/* ── Signature RaptorERP Hero Header ── */}
        <section className="relative overflow-hidden rounded-2xl border border-slate-800/10 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 px-5 py-6 shadow-[0_20px_40px_-20px_rgba(15,23,42,0.45)] sm:px-7 lg:px-8">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-indigo-500/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 right-24 h-56 w-56 rounded-full bg-cyan-500/10 blur-3xl" />

          <div className="relative flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div className="min-w-0">
              <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-200 backdrop-blur">
                <FiLifeBuoy size={12} /> CRM · Service Desk
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-[32px]">
                Support tickets
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                Track customer inquiries, technical incident tickets, and service requests within guaranteed SLA targets.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fetchTickets()}
                className="h-10 px-4 rounded-xl border border-white/10 bg-white/5 text-white shadow-none backdrop-blur transition hover:border-white/20 hover:bg-white/10 text-sm font-semibold flex items-center gap-2"
                title="Refresh Tickets"
              >
                <FiRefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
              </button>

              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="h-10 px-4 rounded-xl bg-gradient-to-b from-cyan-300 to-cyan-400 font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:from-cyan-200 hover:to-cyan-300 text-sm flex items-center gap-2 active:scale-95"
              >
                <FiPlus className="w-4 h-4" /> New ticket
              </button>
            </div>
          </div>

          {/* KPI Stats Grid inside the Hero */}
          {stats && (
            <div className="relative mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
              <div
                onClick={() => { setSelectedStatus('all'); setOverdueOnly(false); setPage(1); }}
                className={`rounded-xl border p-3 transition-all cursor-pointer ${
                  selectedStatus === 'all' && !overdueOnly
                    ? 'border-cyan-400/60 bg-white/15'
                    : 'border-white/10 bg-white/5 hover:border-white/20'
                }`}
              >
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-300">Total tickets</p>
                <p className="mt-1 text-lg font-bold text-white">{stats.total}</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Across company</p>
              </div>

              <div
                onClick={() => { setSelectedStatus('open'); setOverdueOnly(false); setPage(1); }}
                className={`rounded-xl border p-3 transition-all cursor-pointer ${
                  selectedStatus === 'open'
                    ? 'border-blue-400/60 bg-white/15'
                    : 'border-white/10 bg-white/5 hover:border-white/20'
                }`}
              >
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-300">Open &amp; New</p>
                <p className="mt-1 text-lg font-bold text-cyan-300">{stats.open + stats.new}</p>
                <p className="text-[10px] text-cyan-300/80 mt-0.5">Awaiting reply</p>
              </div>

              <div
                onClick={() => { setSelectedStatus('in_progress'); setOverdueOnly(false); setPage(1); }}
                className={`rounded-xl border p-3 transition-all cursor-pointer ${
                  selectedStatus === 'in_progress'
                    ? 'border-indigo-400/60 bg-white/15'
                    : 'border-white/10 bg-white/5 hover:border-white/20'
                }`}
              >
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-300">In Progress</p>
                <p className="mt-1 text-lg font-bold text-indigo-300">{stats.in_progress}</p>
                <p className="text-[10px] text-indigo-300/80 mt-0.5">Under investigation</p>
              </div>

              <div
                onClick={() => { setOverdueOnly(true); setSelectedStatus('all'); setPage(1); }}
                className={`rounded-xl border p-3 transition-all cursor-pointer ${
                  overdueOnly
                    ? 'border-rose-400/60 bg-rose-500/20'
                    : 'border-white/10 bg-white/5 hover:border-rose-500/30'
                }`}
              >
                <p className="text-[10px] font-medium uppercase tracking-wide text-rose-300">SLA Overdue</p>
                <p className="mt-1 text-lg font-bold text-rose-300">{stats.overdue}</p>
                <p className="text-[10px] text-rose-300/80 mt-0.5">Requires attention</p>
              </div>

              <div
                onClick={() => { setSelectedStatus('all'); setOverdueOnly(false); setSelectedPriority('urgent'); setPage(1); }}
                className={`rounded-xl border p-3 transition-all cursor-pointer ${
                  selectedPriority === 'urgent'
                    ? 'border-amber-400/60 bg-white/15'
                    : 'border-white/10 bg-white/5 hover:border-white/20'
                }`}
              >
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-300">High / Urgent</p>
                <p className="mt-1 text-lg font-bold text-amber-300">{stats.high_priority}</p>
                <p className="text-[10px] text-amber-300/80 mt-0.5">Critical impact</p>
              </div>

              <div
                onClick={() => { setSelectedStatus('resolved'); setOverdueOnly(false); setPage(1); }}
                className={`rounded-xl border p-3 transition-all cursor-pointer ${
                  selectedStatus === 'resolved'
                    ? 'border-emerald-400/60 bg-white/15'
                    : 'border-white/10 bg-white/5 hover:border-white/20'
                }`}
              >
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-300">Resolved</p>
                <p className="mt-1 text-lg font-bold text-emerald-300">{stats.resolved}</p>
                <p className="text-[10px] text-emerald-300/80 mt-0.5">Successfully closed</p>
              </div>
            </div>
          )}
        </section>

        {/* Filter and Search Bar */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1">
            <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Search by ticket #, subject, customer, contact person or phone..."
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Status Dropdown */}
            <select
              value={selectedStatus}
              onChange={(e) => {
                setSelectedStatus(e.target.value);
                setOverdueOnly(false);
                setPage(1);
              }}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-700 focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="all">All Statuses</option>
              <option value="new">New</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="pending">Pending</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>

            {/* Priority Dropdown */}
            <select
              value={selectedPriority}
              onChange={(e) => {
                setSelectedPriority(e.target.value);
                setPage(1);
              }}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-700 focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="all">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            {/* Category Dropdown */}
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setPage(1);
              }}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-700 focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="all">All Categories</option>
              <option value="technical">Technical</option>
              <option value="billing">Billing &amp; Invoices</option>
              <option value="product">Product &amp; Stock</option>
              <option value="delivery">Delivery</option>
              <option value="service">Service &amp; Warranty</option>
              <option value="general">General</option>
            </select>

            {/* Overdue Toggle */}
            <button
              onClick={() => {
                setOverdueOnly(!overdueOnly);
                setPage(1);
              }}
              className={`px-3 py-2 rounded-xl text-xs sm:text-sm font-medium border flex items-center gap-1.5 transition-colors ${
                overdueOnly
                  ? 'bg-rose-50 border-rose-300 text-rose-700 font-semibold'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              <FiAlertCircle className="w-3.5 h-3.5 text-rose-600" />
              Overdue
            </button>
          </div>
        </div>

        {/* Tickets Table / List */}
        <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm">
          {error && (
            <div className="p-4 bg-rose-50 border-b border-rose-200 text-rose-700 text-sm flex items-center gap-2">
              <FiAlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              {error}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200/80 font-semibold">
                <tr>
                  <th className="px-5 py-3.5">Ticket</th>
                  <th className="px-5 py-3.5">Customer &amp; Contact</th>
                  <th className="px-5 py-3.5">Priority</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Assigned Staff</th>
                  <th className="px-5 py-3.5">SLA / Due Date</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {loading && tickets.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-slate-500">
                      <FiRefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-600" />
                      Loading support tickets from database...
                    </td>
                  </tr>
                ) : tickets.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-slate-500">
                      <FiLifeBuoy className="w-8 h-8 mx-auto mb-3 text-slate-300" />
                      No support tickets match the current filters.
                    </td>
                  </tr>
                ) : (
                  tickets.map((ticket) => {
                    const statusConf = STATUS_CONFIG[ticket.status] || STATUS_CONFIG.new;
                    const priorityConf = PRIORITY_CONFIG[ticket.priority] || PRIORITY_CONFIG.medium;
                    const isOverdue = ticket.is_overdue || (ticket.due_date && new Date(ticket.due_date) < new Date() && !['resolved', 'closed'].includes(ticket.status));

                    return (
                      <tr
                        key={ticket.id}
                        onClick={() => navigate(`/crm/support-tickets/${ticket.id}`)}
                        className="hover:bg-slate-50/70 transition-colors cursor-pointer group"
                      >
                        {/* Ticket Number & Subject */}
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                              {ticket.ticket_number}
                            </span>
                            {ticket.source === 'whatsapp' && (
                              <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-200">
                                WhatsApp
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-semibold text-slate-900 group-hover:text-indigo-600 transition-colors mt-1 line-clamp-1">
                            {ticket.subject}
                          </div>
                          <div className="text-xs text-slate-500 capitalize">
                            {ticket.category} · Created {new Date(ticket.created_at).toLocaleDateString()}
                          </div>
                        </td>

                        {/* Customer & Contact */}
                        <td className="px-5 py-4">
                          <div className="text-sm text-slate-800 font-medium line-clamp-1">
                            {ticket.customer?.name || ticket.contact_person || 'Direct Inquirer'}
                          </div>
                          <div className="text-xs text-slate-500 font-mono">
                            {ticket.phone || ticket.email || '—'}
                          </div>
                        </td>

                        {/* Priority */}
                        <td className="px-5 py-4">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${priorityConf.badge}`}>
                            {priorityConf.label}
                          </span>
                        </td>

                        {/* Status */}
                        <td className="px-5 py-4">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${statusConf.bg} ${statusConf.text} ${statusConf.border}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${statusConf.dot}`} />
                            {statusConf.label}
                          </span>
                        </td>

                        {/* Assigned Staff */}
                        <td className="px-5 py-4">
                          {ticket.assigned_to ? (
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 border border-indigo-200 flex items-center justify-center text-[10px] font-bold uppercase">
                                {ticket.assigned_to_user?.name?.slice(0, 2) || 'ST'}
                              </div>
                              <span className="text-xs text-slate-700 font-medium">
                                {ticket.assigned_to_user?.name || `Staff #${ticket.assigned_to}`}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 italic flex items-center gap-1">
                              <FiUserX className="w-3.5 h-3.5" /> Unassigned
                            </span>
                          )}
                        </td>

                        {/* SLA / Due Date */}
                        <td className="px-5 py-4">
                          {ticket.due_date ? (
                            <div className="flex items-center gap-1.5">
                              <span className={`text-xs font-mono font-medium ${isOverdue ? 'text-rose-600 font-bold' : 'text-slate-600'}`}>
                                {new Date(ticket.due_date).toLocaleDateString()}
                              </span>
                              {isOverdue && (
                                <span className="text-[10px] bg-rose-50 text-rose-700 border border-rose-200 px-1 rounded font-bold">
                                  Overdue
                                </span>
                              )}
                            </div>
                          ) : ticket.sla_resolution_due_at ? (
                            <span className="text-xs text-slate-500 font-mono">
                              {new Date(ticket.sla_resolution_due_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="px-5 py-4 text-right">
                          <div
                            className="flex items-center justify-end gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {ticket.status !== 'resolved' && ticket.status !== 'closed' && (
                              <button
                                onClick={() => {
                                  setResolveModalTicket(ticket);
                                  setResolutionNotes('');
                                }}
                                className="p-1.5 rounded-lg border border-slate-200 hover:border-emerald-500 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
                                title="Resolve Ticket"
                              >
                                <FiCheck className="w-3.5 h-3.5" />
                              </button>
                            )}

                            <button
                              onClick={() => handleDeleteTicket(ticket)}
                              className="p-1.5 rounded-lg border border-slate-200 hover:border-rose-500 text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                              title="Delete Ticket"
                            >
                              <FiTrash2 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              onClick={() => navigate(`/crm/support-tickets/${ticket.id}`)}
                              className="p-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-600 hover:text-white transition-all"
                              title="Open Detail View"
                            >
                              <FiArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          {totalPages > 1 && (
            <div className="p-4 border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-500 bg-white">
              <div>
                Showing page <span className="text-slate-900 font-semibold">{page}</span> of{' '}
                <span className="text-slate-900 font-semibold">{totalPages}</span> ({totalCount} total)
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-2 rounded-lg border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50 transition-colors"
                >
                  <FiChevronLeft className="w-4 h-4 text-slate-600" />
                </button>

                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-2 rounded-lg border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50 transition-colors"
                >
                  <FiChevronRight className="w-4 h-4 text-slate-600" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* CREATE TICKET MODAL */}
        {showCreateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm overflow-y-auto">
            <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-5 text-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <FiPlus className="text-indigo-600" /> Create Support Ticket
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Log an issue directly into NixaERP service desk.
                  </p>
                </div>
                <button
                  onClick={() => setShowCreateModal(false)}
                  className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition-colors"
                >
                  <FiX className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateSubmit} className="space-y-4">
                {/* Customer Selector */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Customer Account (Optional)
                  </label>
                  <select
                    value={createForm.customer_id}
                    onChange={(e) => handleCustomerChange(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">Select Existing Customer...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.phone ? `(${c.phone})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Subject */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ticket Subject <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    value={createForm.subject}
                    onChange={(e) => setCreateForm({ ...createForm, subject: e.target.value })}
                    placeholder="e.g. POS Barcode Scanner connection issue"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {/* Description */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Issue Description <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={createForm.description}
                    onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                    placeholder="Provide comprehensive details of the customer incident or service request..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-indigo-500 resize-none"
                  />
                </div>

                {/* Category & Priority Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Category
                    </label>
                    <select
                      value={createForm.category}
                      onChange={(e) => setCreateForm({ ...createForm, category: e.target.value as TicketCategory })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="technical">Technical Issue</option>
                      <option value="billing">Billing &amp; Invoices</option>
                      <option value="product">Product &amp; Inventory</option>
                      <option value="delivery">Shipment / Delivery</option>
                      <option value="service">Service &amp; Warranty</option>
                      <option value="general">General Support</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Priority Level (Determines SLA)
                    </label>
                    <select
                      value={createForm.priority}
                      onChange={(e) => setCreateForm({ ...createForm, priority: e.target.value as TicketPriority })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="low">Low (48h Resolution Target)</option>
                      <option value="medium">Medium (24h Resolution Target)</option>
                      <option value="high">High (8h Resolution Target)</option>
                      <option value="urgent">Urgent (4h Resolution Target)</option>
                    </select>
                  </div>
                </div>

                {/* Contact Details Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Contact Person
                    </label>
                    <input
                      type="text"
                      value={createForm.contact_person}
                      onChange={(e) => setCreateForm({ ...createForm, contact_person: e.target.value })}
                      placeholder="Contact name"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Phone / WhatsApp
                    </label>
                    <input
                      type="text"
                      value={createForm.phone}
                      onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                      placeholder="e.g. 9876543210"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Email
                    </label>
                    <input
                      type="email"
                      value={createForm.email}
                      onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                      placeholder="contact@customer.com"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* Staff Assignment & Target Due Date */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Assign to Staff Member
                    </label>
                    <select
                      value={createForm.assigned_to}
                      onChange={(e) => setCreateForm({ ...createForm, assigned_to: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="">Leave Unassigned</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Custom Target Due Date (Optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={createForm.due_date}
                      onChange={(e) => setCreateForm({ ...createForm, due_date: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* Attachments */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Upload Attachments (Images, PDF, Excel)
                  </label>
                  <input
                    type="file"
                    multiple
                    onChange={(e) => {
                      if (e.target.files) {
                        setSelectedFiles(Array.from(e.target.files));
                      }
                    }}
                    className="w-full text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer"
                  />
                </div>

                {/* Modal Buttons */}
                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={creating}
                    className="px-5 py-2 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition-all shadow-sm"
                  >
                    {creating ? 'Creating Ticket...' : 'Create Ticket'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* QUICK RESOLVE MODAL */}
        {resolveModalTicket && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
            <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl text-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <FiCheckCircle className="text-emerald-600" /> Resolve Ticket #{resolveModalTicket.ticket_number}
                </h3>
                <button
                  onClick={() => setResolveModalTicket(null)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <FiX className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleResolveSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Resolution Notes <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    required
                    rows={4}
                    value={resolutionNotes}
                    onChange={(e) => setResolutionNotes(e.target.value)}
                    placeholder="Explain how the issue was diagnosed and resolved..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 resize-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setResolveModalTicket(null)}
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
      </div>
    </div>
  );
};
export default SupportTicketsPage;
