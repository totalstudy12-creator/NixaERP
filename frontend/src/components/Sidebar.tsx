// src/components/Sidebar.tsx
import { Link, useLocation } from 'react-router-dom';
import {
  FiHome,
  FiBox,
  FiShoppingCart,
  FiTruck,
  FiDollarSign,
  FiUsers,
  FiMapPin,
  FiPackage,
  FiFileText,
  FiTrendingUp,
  FiClipboard,
  FiFolder,
  FiBriefcase,
  FiUserPlus,
  FiCalendar,
  FiCreditCard,
  FiBookOpen,
  FiZap,
  FiShield,
  FiCpu,
  FiServer,
  FiActivity,
  FiClock,
  FiBarChart2,
  FiDatabase,
  FiCornerUpLeft,
  FiSearch,
  FiChevronDown,
  FiX,
  FiStar,
  FiCommand,
  FiTarget,
  FiMail,
  FiFilePlus,
  FiLifeBuoy,
  FiAward,
  FiRotateCcw,
  FiRepeat,
  FiPieChart,
  FiUserCheck,
  FiCheckSquare,
  FiMessageCircle,
  FiHelpCircle,
  FiSettings,
  FiGrid,
} from 'react-icons/fi';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePermission } from '../hooks/usePermission';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

interface MenuItem {
  icon: React.ElementType;
  label: string;
  path: string;
  permissions?: string[];
  badge?: string;
}

interface MenuSection {
  title: string;
  items: MenuItem[];
}

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

/* ------------------------------------------------------------------ */
/* Constants & Master Menu Definitions                                 */
/* ------------------------------------------------------------------ */

const SECTIONS_STORAGE_KEY = 'sidebar-sections-v4';
const FAVORITES_STORAGE_KEY = 'sidebar-favorites-v4';

const rawMenuSections: MenuSection[] = [
  {
    title: 'Main',
    items: [
      { icon: FiHome, label: 'Dashboard', path: '/dashboard', permissions: ['dashboard.view', 'view dashboard'] },
      { icon: FiGrid, label: 'Point of Sale', path: '/pos', permissions: ['pos.view', 'view pos', 'create invoices'], badge: 'POS' },
      { icon: FiCalendar, label: 'Calendar', path: '/calendar' },
    ],
  },
  {
    title: 'CRM',
    items: [
      { icon: FiTarget, label: 'Leads', path: '/leads', permissions: ['customers.view', 'view customers'] },
      { icon: FiUsers, label: 'Contacts', path: '/contacts', permissions: ['customers.view', 'view customers'] },
      { icon: FiTrendingUp, label: 'Opportunities', path: '/opportunities', permissions: ['customers.view', 'view customers'] },
      { icon: FiMail, label: 'Campaigns', path: '/campaigns', permissions: ['marketing.view', 'view marketing posts'] },
      { icon: FiFilePlus, label: 'Quotations', path: '/quotations', permissions: ['quotations.view', 'view sales quotations'] },
      { icon: FiLifeBuoy, label: 'Support Tickets', path: '/crm/support-tickets', permissions: ['support_tickets.view', 'view tickets', 'view support tickets'] },
    ],
  },
  {
    title: 'Sales & Masters',
    items: [
      { icon: FiBox, label: 'Companies', path: '/companies', permissions: ['companies.view', 'view companies'] },
      { icon: FiMapPin, label: 'Branches', path: '/branches', permissions: ['branches.view', 'view branches'] },
      { icon: FiPackage, label: 'Warehouses', path: '/warehouses', permissions: ['warehouses.view', 'view warehouses', 'wms.warehouses.view'] },
      { icon: FiUsers, label: 'Customers', path: '/customers', permissions: ['customers.view', 'view customers'] },
      { icon: FiUsers, label: 'Dealers', path: '/dealers', permissions: ['dealers.view', 'view dealers'] },
      { icon: FiPackage, label: 'Suppliers', path: '/suppliers', permissions: ['suppliers.view', 'view suppliers'] },
    ],
  },
  {
    title: 'Sales & Purchases',
    items: [
      { icon: FiShoppingCart, label: 'Orders', path: '/orders', permissions: ['orders.view', 'view orders'] },
      { icon: FiFileText, label: 'Sales Invoices', path: '/invoices', permissions: ['invoices.view', 'view invoices'] },
      { icon: FiCornerUpLeft, label: 'Sales Invoice Return', path: '/sales-invoice-returns', permissions: ['sales.returns.view', 'view sales returns'] },
      { icon: FiRotateCcw, label: 'Credit Notes', path: '/credit-notes', permissions: ['invoices.view', 'view invoices'] },
      { icon: FiBriefcase, label: 'Purchase Invoices', path: '/purchases', permissions: ['purchases.view', 'view purchase invoices'] },
      { icon: FiRotateCcw, label: 'Purchase Returns', path: '/purchase-returns', permissions: ['purchases.view', 'view purchase invoices'] },
    ],
  },
  {
    title: 'Finance & Accounts',
    items: [
      { icon: FiDollarSign, label: 'Payments', path: '/payments', permissions: ['payments.view', 'view payments'] },
      { icon: FiCreditCard, label: 'Bank & Cash', path: '/bank-cash', permissions: ['accounts.view', 'view accounting accounts'] },
      { icon: FiDollarSign, label: 'Cash Drawer', path: '/cash-drawer', permissions: ['finance.cash_drawer.view', 'view accounting accounts'] },
      { icon: FiDollarSign, label: 'Income & Expenses', path: '/income-expenses', permissions: ['income_expenses.view', 'view payments'] },
      { icon: FiPieChart, label: 'Budgets', path: '/budgets', permissions: ['accounts.view', 'view accounting accounts'] },
      { icon: FiBarChart2, label: 'Reports', path: '/reports', permissions: ['reports.view', 'view reports'] },
    ],
  },
  {
    title: 'Logistics & Delivery',
    items: [
      { icon: FiTruck, label: 'Delivery Dashboard', path: '/deliveries', permissions: ['delivery.orders.view', 'view delivery orders'] },
      { icon: FiPackage, label: 'Delivery Orders', path: '/deliveries/orders', permissions: ['delivery.orders.view', 'view delivery orders'] },
      { icon: FiMapPin, label: 'Route Planning', path: '/deliveries/routes', permissions: ['delivery.routes.view', 'view delivery routes'] },
      { icon: FiTruck, label: 'Carrier Trips', path: '/deliveries/trips', permissions: ['delivery.trips.view', 'view delivery trips'] },
      { icon: FiCheckSquare, label: 'Loading Checklist', path: '/deliveries/loading', permissions: ['delivery.loading.view', 'view delivery loading'] },
      { icon: FiDollarSign, label: 'Transport Costs', path: '/deliveries/costs', permissions: ['delivery.costs.view', 'view delivery costs'] },
      { icon: FiTruck, label: 'Carrier Vehicles', path: '/deliveries/vehicles', permissions: ['delivery.vehicles.view', 'view delivery vehicles'] },
      { icon: FiUserCheck, label: 'Carrier Drivers', path: '/deliveries/drivers', permissions: ['delivery.drivers.view', 'view delivery drivers'] },
      { icon: FiCalendar, label: 'Delivery Calendar', path: '/deliveries/calendar', permissions: ['delivery.orders.view', 'view delivery orders'] },
      { icon: FiFileText, label: 'Delivery Reports', path: '/deliveries/reports', permissions: ['delivery.reports.view', 'view delivery reports'] },
    ],
  },
  {
    title: 'Inventory & Stock',
    items: [
      { icon: FiTrendingUp, label: 'Stock & Inventory', path: '/inventory', permissions: ['inventory.view', 'view inventory', 'view products'] },
      { icon: FiRepeat, label: 'Stock Transfers', path: '/stock-transfers', permissions: ['inventory.view', 'view inventory', 'wms.stock.transfer.view'] },
      { icon: FiAward, label: 'Brands', path: '/brands', permissions: ['inventory.view', 'view products'] },
    ],
  },
  {
    title: 'People & HR',
    items: [
      { icon: FiUsers, label: 'Employees', path: '/employees', permissions: ['employees.view', 'view employees'] },
      { icon: FiCalendar, label: 'Attendance', path: '/attendance', permissions: ['attendance.view', 'view attendance'] },
      { icon: FiServer, label: 'Biometric Devices', path: '/hr/biometric-devices', permissions: ['biometric.devices.view', 'view biometric devices', 'biometric.devices.manage', 'manage biometric devices'] },
      { icon: FiCreditCard, label: 'Payroll', path: '/payroll', permissions: ['payroll.view', 'view payroll'] },
      { icon: FiUsers, label: 'HR Payroll', path: '/hr-payroll', permissions: ['payroll.view', 'view hr'] },
      { icon: FiUserCheck, label: 'Recruitment', path: '/recruitment', permissions: ['employees.view', 'view employees'] },
    ],
  },
  {
    title: 'Projects & Support',
    items: [
      { icon: FiCheckSquare, label: 'Project Boards', path: '/project-boards', permissions: ['operations.view', 'view settings'] },
      { icon: FiLifeBuoy, label: 'Support Tickets', path: '/crm/support-tickets', permissions: ['support_tickets.view', 'view tickets', 'view support tickets', 'operations.view'] },
      { icon: FiHelpCircle, label: 'Knowledge Base', path: '/knowledge-base' },
    ],
  },
  {
    title: 'Analytics',
    items: [
      {
        icon: FiBarChart2,
        label: 'Customer & Invoice Analytics',
        path: '/analytics/customer-invoice',
        permissions: ['analytics.view', 'analytics.customers.view', 'analytics.invoices.view'],
      },
      {
        icon: FiTrendingUp,
        label: 'Demand Intelligence',
        path: '/analytics/demand-intelligence',
        permissions: ['demand_intelligence.view', 'dashboard.view', 'view dashboard'],
        badge: 'AI',
      },
    ],
  },
  {
    title: 'Extensions & AI',
    items: [
      { icon: FiBookOpen, label: 'Marketing', path: '/marketing', permissions: ['marketing.view', 'view marketing dashboard'] },
      { icon: FiCpu, label: 'Automation', path: '/automation', permissions: ['settings.view', 'view settings'] },
      { icon: FiShield, label: 'Security', path: '/security', permissions: ['security.view', 'view security'] },
      { icon: FiZap, label: 'AI Assistant', path: '/ai-assistant', permissions: ['ai.view', 'view ai assistant insights'], badge: 'AI' },
    ],
  },
  {
    title: 'System & Admin',
    items: [
      { icon: FiFolder, label: 'Media Library', path: '/media-library', permissions: ['files.view', 'view uploads'] },
      { icon: FiUserPlus, label: 'User Roles', path: '/user-roles', permissions: ['users.view', 'view users', 'security.roles.view'] },
      { icon: FiClipboard, label: 'Audit Logs', path: '/audit-logs', permissions: ['audit.view', 'view audit logs'] },
      { icon: FiActivity, label: 'System Audit & Monitoring', path: '/system/audit-monitoring', permissions: ['system.monitoring.view', 'system.audit.view', 'audit_logs.view', 'view health'] },
      { icon: FiDatabase, label: 'Backup / Restore', path: '/backup-restore', permissions: ['backup.view', 'view backups'] },
      { icon: FiSettings, label: 'Settings', path: '/settings', permissions: ['settings.view', 'view settings'] },
    ],
  },
];

/* ------------------------------------------------------------------ */
/* LocalStorage Helpers                                               */
/* ------------------------------------------------------------------ */

function readStoredSectionState(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SECTIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function readStoredFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ */
/* Sidebar Component                                                   */
/* ------------------------------------------------------------------ */

export function Sidebar({ isOpen = true, onClose }: SidebarProps) {
  const location = useLocation();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const { canAny, isSuperAdmin } = usePermission();

  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() =>
    readStoredSectionState()
  );
  const [favorites, setFavorites] = useState<string[]>(() => readStoredFavorites());

  /* -------------------- RBAC Filtering -------------------- */

  const authorizedSections = useMemo<MenuSection[]>(() => {
    return rawMenuSections
      .map((section) => {
        const allowedItems = section.items.filter((item) => {
          if (isSuperAdmin) return true;
          if (!item.permissions || item.permissions.length === 0) return true;
          return canAny(item.permissions);
        });

        return {
          ...section,
          items: allowedItems,
        };
      })
      .filter((section) => section.items.length > 0);
  }, [canAny, isSuperAdmin]);

  /* -------------------- Effects -------------------- */

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && onClose) onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    try {
      localStorage.setItem(SECTIONS_STORAGE_KEY, JSON.stringify(collapsed));
    } catch {
      /* ignore */
    }
  }, [collapsed]);

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      /* ignore */
    }
  }, [favorites]);

  useEffect(() => {
    const sectionWithActive = authorizedSections.find((s) =>
      s.items.some((i) => i.path === location.pathname)
    );
    if (!sectionWithActive) return;
    setCollapsed((prev) =>
      prev[sectionWithActive.title] ? { ...prev, [sectionWithActive.title]: false } : prev
    );
  }, [location.pathname, authorizedSections]);

  /* -------------------- Filtered by search -------------------- */

  const filteredSections = useMemo<MenuSection[]>(() => {
    const term = search.trim().toLowerCase();
    if (!term) return authorizedSections;
    return authorizedSections
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => item.label.toLowerCase().includes(term)),
      }))
      .filter((section) => section.items.length > 0);
  }, [search, authorizedSections]);

  const favoriteItems = useMemo<MenuItem[]>(() => {
    const all = authorizedSections.flatMap((s) => s.items);
    return favorites
      .map((path) => all.find((i) => i.path === path))
      .filter((i): i is MenuItem => Boolean(i));
  }, [favorites, authorizedSections]);

  const activePath = location.pathname;
  const isSearching = search.trim().length > 0;

  /* -------------------- Handlers -------------------- */

  const handleLinkClick = useCallback(() => {
    if (window.innerWidth < 768 && onClose) {
      onClose();
    }
  }, [onClose]);

  const toggleSection = useCallback((title: string) => {
    setCollapsed((prev) => ({ ...prev, [title]: !prev[title] }));
  }, []);

  const toggleFavorite = useCallback((path: string) => {
    setFavorites((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  }, []);

  /* -------------------- Render -------------------- */

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      <div
        className={`fixed inset-0 z-40 bg-slate-950/70 backdrop-blur-sm transition-opacity duration-300 md:hidden ${
          isOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sidebar Drawer */}
      <aside
        className={`fixed bottom-0 left-0 top-0 md:top-16 z-50 md:z-30 flex w-72 transform flex-col bg-slate-950 text-slate-200 border-r border-slate-800/80 shadow-[4px_0_24px_-8px_rgba(0,0,0,0.5)] transition-transform duration-300 ease-in-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Main navigation"
      >
        {/* Mobile Header */}
        <div className="border-b border-slate-800/80 px-4 py-3 md:hidden">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 text-xs font-black text-white shadow-sm">
                OS
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-white">RaptorERP</p>
                <p className="truncate text-[10px] text-slate-400">Navigation Menu</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-white"
              aria-label="Close sidebar"
            >
              <FiX size={16} />
            </button>
          </div>
        </div>

        {/* Quick Menu Filter Search */}
        <div className="border-b border-slate-800/80 px-3 py-2.5">
          <div className="relative">
            <FiSearch
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              size={13}
            />
            <input
              ref={searchInputRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter menu…"
              autoComplete="off"
              spellCheck={false}
              className="h-8.5 w-full rounded-xl border border-slate-800/90 bg-slate-900/80 pl-8.5 pr-8 text-xs text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-indigo-500 focus:bg-slate-900 focus:ring-2 focus:ring-indigo-500/20"
            />
            {isSearching ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded-md text-slate-400 transition hover:bg-slate-800 hover:text-white"
                aria-label="Clear filter"
              >
                <FiX size={11} />
              </button>
            ) : null}
          </div>
        </div>

        {/* Scrollable Navigation List */}
        <nav className="flex-1 overflow-y-auto px-2 py-3 [scrollbar-width:thin] [scrollbar-color:#334155_transparent] [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-700">
          {/* Favorites Section */}
          {!isSearching && favoriteItems.length > 0 && (
            <div className="mb-3 space-y-0.5">
              <div className="flex items-center gap-1.5 px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-amber-400">
                <FiStar size={10} fill="currentColor" />
                Favorites
              </div>
              {favoriteItems.map((item) => (
                <NavLinkRow
                  key={`fav-${item.path}`}
                  item={item}
                  isActive={activePath === item.path}
                  isFavorite={true}
                  onToggleFavorite={toggleFavorite}
                  onClick={handleLinkClick}
                  accent="amber"
                />
              ))}
            </div>
          )}

          {/* Empty search state */}
          {filteredSections.length === 0 && (
            <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-slate-900 text-slate-500">
                <FiSearch size={16} />
              </div>
              <p className="mt-2 text-xs font-semibold text-slate-300">No matching routes</p>
              <p className="mt-0.5 text-[11px] text-slate-500">Check permissions or search keywords.</p>
            </div>
          )}

          {/* Categorized Sections */}
          {filteredSections.map((section) => {
            const isCollapsed = collapsed[section.title] && !isSearching;
            const sectionActive = section.items.some((i) => i.path === activePath);

            return (
              <div key={section.title} className="mb-1">
                <button
                  type="button"
                  onClick={() => toggleSection(section.title)}
                  disabled={isSearching}
                  className={`group flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left transition ${
                    isSearching ? 'cursor-default' : 'hover:bg-slate-900/80'
                  }`}
                >
                  <span
                    className={`text-[10px] font-bold uppercase tracking-[0.16em] transition ${
                      sectionActive
                        ? 'text-indigo-400 font-extrabold'
                        : 'text-slate-400 group-hover:text-slate-300'
                    }`}
                  >
                    {section.title}
                  </span>
                  {!isSearching && (
                    <FiChevronDown
                      size={11}
                      className={`text-slate-500 transition-transform duration-200 ${
                        isCollapsed ? '-rotate-90' : ''
                      }`}
                    />
                  )}
                </button>

                {!isCollapsed && (
                  <div className="mt-0.5 space-y-0.5">
                    {section.items.map((item) => (
                      <NavLinkRow
                        key={item.path}
                        item={item}
                        isActive={activePath === item.path}
                        isFavorite={favorites.includes(item.path)}
                        onToggleFavorite={toggleFavorite}
                        onClick={handleLinkClick}
                        accent="indigo"
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Sidebar Status Footer */}
        <div className="border-t border-slate-800/80 px-3 py-2.5 bg-slate-950/60">
          <div className="rounded-xl border border-slate-800/90 bg-slate-900/70 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  </span>
                  <span className="text-[11px] font-semibold text-slate-200">System Online</span>
                </div>
                <p className="mt-0.5 truncate text-[10px] text-slate-400">NixaERP v2.3.4 </p>
              </div>
              <Link
                to="/ai-assistant"
                onClick={handleLinkClick}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-indigo-600/80 text-white shadow transition hover:bg-indigo-500"
                title="AI Copilot"
              >
                <FiZap size={13} />
              </Link>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* NavLinkRow Component                                                */
/* ------------------------------------------------------------------ */

interface NavLinkRowProps {
  item: MenuItem;
  isActive: boolean;
  isFavorite: boolean;
  onToggleFavorite: (path: string) => void;
  onClick: () => void;
  accent?: 'indigo' | 'amber';
}

function NavLinkRow({
  item,
  isActive,
  isFavorite,
  onToggleFavorite,
  onClick,
  accent = 'indigo',
}: NavLinkRowProps) {
  const Icon = item.icon;
  const styles =
    accent === 'amber'
      ? {
          activeBg: 'bg-amber-500/15 text-amber-200 font-semibold border-l-2 border-amber-400',
          activeIcon: 'text-amber-400',
        }
      : {
          activeBg: 'bg-gradient-to-r from-indigo-600/20 via-indigo-600/10 to-transparent text-white font-semibold border-l-2 border-indigo-500',
          activeIcon: 'text-indigo-400',
        };

  return (
    <Link
      to={item.path}
      onClick={onClick}
      className={`group relative flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs transition-all duration-150 ${
        isActive
          ? styles.activeBg
          : 'text-slate-400 hover:bg-slate-900/80 hover:text-slate-200'
      }`}
      aria-current={isActive ? 'page' : undefined}
    >
      <Icon
        size={15}
        className={`shrink-0 transition ${
          isActive ? styles.activeIcon : 'text-slate-500 group-hover:text-slate-300'
        }`}
      />

      <span className="min-w-0 flex-1 truncate text-[12px]">{item.label}</span>

      {item.badge && (
        <span className="rounded bg-indigo-500/20 px-1.5 py-0.2 text-[9px] font-bold text-indigo-300 border border-indigo-500/30">
          {item.badge}
        </span>
      )}

      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggleFavorite(item.path);
        }}
        className={`grid h-5 w-5 shrink-0 place-items-center rounded-md transition ${
          isFavorite
            ? 'text-amber-400 opacity-100'
            : 'text-slate-600 opacity-0 hover:bg-slate-800 hover:text-amber-300 group-hover:opacity-100'
        }`}
        aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
        title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
      >
        <FiStar size={11} fill={isFavorite ? 'currentColor' : 'none'} />
      </button>
    </Link>
  );
}

export default Sidebar;
