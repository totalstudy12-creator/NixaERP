// frontend/src/components/GlobalSearchModal.tsx
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, X, FileText, ShoppingCart, Users, Package, Clock,
  Settings, Activity, DollarSign, Calendar, Grid, Box,
  ArrowRight, Shield, RefreshCw, CornerDownLeft, Sparkles
} from 'lucide-react';
import { usePermission } from '../hooks/usePermission';
import { apiClient } from '../api';

interface SearchResultItem {
  id: string;
  title: string;
  subtitle?: string;
  category: 'Pages' | 'Quick Actions' | 'Invoices' | 'Customers' | 'Products';
  path: string;
  icon: React.ElementType;
  badge?: string;
}

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function GlobalSearchModal({ isOpen, onClose }: GlobalSearchModalProps) {
  const navigate = useNavigate();
  const { can, isSuperAdmin } = usePermission();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isSearchingLive, setIsSearchingLive] = useState(false);
  const [liveResults, setLiveResults] = useState<SearchResultItem[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus input when modal opens
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setLiveResults([]);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Master ERP pages catalog with permissions
  const erpPages = useMemo(() => {
    const list = [
      { title: 'Dashboard', path: '/dashboard', icon: Grid, permission: null },
      { title: 'Point of Sale (POS)', path: '/pos', icon: Grid, permission: null },
      { title: 'Invoices & Billing', path: '/invoices', icon: FileText, permission: 'invoices.view' },
      { title: 'Orders', path: '/orders', icon: ShoppingCart, permission: 'orders.view' },
      { title: 'Customers Directory', path: '/customers', icon: Users, permission: 'customers.view' },
      { title: 'Quotations', path: '/quotations', icon: FileText, permission: 'quotations.view' },
      { title: 'Inventory & Stock', path: '/inventory', icon: Package, permission: 'inventory.view' },
      { title: 'Stock Transfers', path: '/stock-transfers', icon: Box, permission: 'inventory.transfer' },
      { title: 'Purchases', path: '/purchases', icon: ShoppingCart, permission: 'purchases.view' },
      { title: 'Payments', path: '/payments', icon: DollarSign, permission: 'payments.view' },
      { title: 'Bank & Cash', path: '/bank-cash', icon: DollarSign, permission: 'accounts.view' },
      { title: 'Reports & Analytics', path: '/reports', icon: Activity, permission: 'reports.view' },
      { title: 'Customer & Invoice Analytics', path: '/analytics/customer-invoice', icon: Activity, permission: 'analytics.view' },
      { title: 'Attendance', path: '/attendance', icon: Calendar, permission: 'attendance.view' },
      { title: 'Employees', path: '/employees', icon: Users, permission: 'employees.view' },
      { title: 'Payroll', path: '/payroll', icon: DollarSign, permission: 'payroll.view' },
      { title: 'System Audit & Monitoring', path: '/system/audit-monitoring', icon: Activity, permission: 'system.monitoring.view' },
      { title: 'Scheduled Jobs & Cron', path: '/settings?tab=scheduled-jobs', icon: Clock, permission: 'system.scheduled_jobs.view' },
      { title: 'Settings', path: '/settings', icon: Settings, permission: 'settings.view' },
      { title: 'User Roles & Access', path: '/user-roles', icon: Shield, permission: 'users.view' },
      { title: 'Calendar', path: '/calendar', icon: Calendar, permission: null },
    ];

    return list.filter(item => !item.permission || isSuperAdmin || can(item.permission));
  }, [can, isSuperAdmin]);

  // Quick actions
  const quickActions: SearchResultItem[] = useMemo(() => [
    { id: 'act-invoice', title: 'Create New Invoice', category: 'Quick Actions', path: '/invoices/create', icon: FileText, badge: 'Invoice' },
    { id: 'act-quote', title: 'Create New Quotation', category: 'Quick Actions', path: '/quotations/create', icon: FileText, badge: 'Quote' },
    { id: 'act-pos', title: 'Open Cash POS', category: 'Quick Actions', path: '/pos', icon: Grid, badge: 'POS' },
    { id: 'act-sched', title: 'Run Scheduled Tasks', category: 'Quick Actions', path: '/settings?tab=scheduled-jobs', icon: Clock, badge: 'Scheduler' },
    { id: 'act-monitoring', title: 'Inspect System Monitoring', category: 'Quick Actions', path: '/system/audit-monitoring', icon: Activity, badge: 'Health' },
  ], []);

  // Live API Search debounce
  useEffect(() => {
    if (!query.trim() || query.length < 2) {
      setLiveResults([]);
      setIsSearchingLive(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearchingLive(true);
      try {
        const results: SearchResultItem[] = [];

        // Search Customers
        try {
          const custRes = await apiClient.request<{ data?: any[] }>('GET', `/customers?search=${encodeURIComponent(query)}&per_page=4`);
          const items = Array.isArray(custRes?.data) ? custRes.data : Array.isArray(custRes) ? custRes : [];
          items.slice(0, 3).forEach((c: any) => {
            results.push({
              id: `cust-${c.id}`,
              title: c.name || c.company_name || 'Customer',
              subtitle: c.phone || c.email || `Customer #${c.id}`,
              category: 'Customers',
              path: `/customers`,
              icon: Users,
              badge: 'Customer',
            });
          });
        } catch { /* ignore */ }

        // Search Invoices
        try {
          const invRes = await apiClient.request<{ data?: any[] }>('GET', `/invoices?search=${encodeURIComponent(query)}&per_page=4`);
          const items = Array.isArray(invRes?.data) ? invRes.data : Array.isArray(invRes) ? invRes : [];
          items.slice(0, 3).forEach((inv: any) => {
            results.push({
              id: `inv-${inv.id}`,
              title: `Invoice #${inv.invoice_number || inv.id}`,
              subtitle: `${inv.customer?.name || 'Customer'} · ${inv.total_amount ? `₹${inv.total_amount}` : ''} (${inv.status || 'draft'})`,
              category: 'Invoices',
              path: `/invoices/${inv.id}`,
              icon: FileText,
              badge: inv.status || 'Invoice',
            });
          });
        } catch { /* ignore */ }

        setLiveResults(results);
      } catch {
        setLiveResults([]);
      } finally {
        setIsSearchingLive(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query]);

  // Combined Results
  const searchResults = useMemo<SearchResultItem[]>(() => {
    const trimmed = query.trim().toLowerCase();

    if (!trimmed) {
      // Default: top pages + quick actions
      const pages: SearchResultItem[] = erpPages.slice(0, 5).map(p => ({
        id: `page-${p.path}`,
        title: p.title,
        subtitle: p.path,
        category: 'Pages',
        path: p.path,
        icon: p.icon,
      }));
      return [...quickActions.slice(0, 3), ...pages];
    }

    const matchedPages: SearchResultItem[] = erpPages
      .filter(p => p.title.toLowerCase().includes(trimmed) || p.path.toLowerCase().includes(trimmed))
      .map(p => ({
        id: `page-${p.path}`,
        title: p.title,
        subtitle: p.path,
        category: 'Pages',
        path: p.path,
        icon: p.icon,
      }));

    const matchedActions: SearchResultItem[] = quickActions.filter(a =>
      a.title.toLowerCase().includes(trimmed) || a.badge?.toLowerCase().includes(trimmed)
    );

    return [...matchedActions, ...matchedPages, ...liveResults];
  }, [query, erpPages, quickActions, liveResults]);

  // Keyboard navigation
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev + 1) % Math.max(searchResults.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev - 1 + searchResults.length) % Math.max(searchResults.length, 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const selected = searchResults[selectedIndex];
      if (selected) {
        navigate(selected.path);
        onClose();
      }
    } else if (e.key === 'Escape') {
      onClose();
    }
  }, [searchResults, selectedIndex, navigate, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9990] flex items-start justify-center pt-16 sm:pt-24 p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl shadow-black/50"
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar */}
        <div className="relative flex items-center border-b border-slate-200 dark:border-slate-800 px-4 py-3.5 bg-slate-50/50 dark:bg-slate-900/80">
          <Search className="h-5 w-5 text-slate-400 mr-3 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Type a page, command, customer, or invoice..."
            value={query}
            onChange={e => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            className="w-full bg-transparent text-sm sm:text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-hidden"
          />
          {isSearchingLive && (
            <RefreshCw className="h-4 w-4 text-blue-500 animate-spin mr-2 shrink-0" />
          )}
          {query && (
            <button
              onClick={() => { setQuery(''); inputRef.current?.focus(); }}
              className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center gap-1 ml-2 px-2 py-0.5 text-[10px] font-mono text-slate-400 bg-slate-200/60 dark:bg-slate-800 rounded-md border border-slate-300 dark:border-slate-700">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {searchResults.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-sm">
              <Search className="h-8 w-8 mx-auto mb-2 opacity-40" />
              No results found for &ldquo;<span className="text-slate-600 dark:text-slate-200 font-medium">{query}</span>&rdquo;
            </div>
          ) : (
            <div className="space-y-1">
              {searchResults.map((item, index) => {
                const isSelected = index === selectedIndex;
                const IconComponent = item.icon;
                return (
                  <div
                    key={`${item.id}-${index}`}
                    onClick={() => {
                      navigate(item.path);
                      onClose();
                    }}
                    onMouseEnter={() => setSelectedIndex(index)}
                    className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl cursor-pointer transition-colors text-sm ${
                      isSelected
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-100'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`p-2 rounded-lg shrink-0 ${
                        isSelected
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}>
                        <IconComponent className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold truncate">
                          {item.title}
                        </div>
                        {item.subtitle && (
                          <div className="text-xs text-slate-400 truncate">
                            {item.subtitle}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 ml-3">
                      {item.badge && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                          {item.badge}
                        </span>
                      )}
                      <span className="text-[10px] uppercase font-semibold text-slate-400">
                        {item.category}
                      </span>
                      {isSelected && (
                        <CornerDownLeft className="h-3.5 w-3.5 text-blue-500" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Modal Footer info */}
        <div className="border-t border-slate-200 dark:border-slate-800 px-4 py-2 bg-slate-50 dark:bg-slate-900/90 flex items-center justify-between text-[11px] text-slate-400">
          <div className="flex items-center gap-3">
            <span><kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-[10px]">↑↓</kbd> Navigate</span>
            <span><kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-[10px]">↵</kbd> Select</span>
            <span><kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-[10px]">ESC</kbd> Close</span>
          </div>
          <span className="hidden sm:inline flex items-center gap-1 font-medium">
            <Sparkles className="h-3 w-3 text-amber-500" /> RaptorERP Quick Search
          </span>
        </div>
      </div>
    </div>
  );
}
