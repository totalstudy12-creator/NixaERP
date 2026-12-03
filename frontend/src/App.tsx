// src/App.tsx
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useEffect, lazy, Suspense } from 'react';
import { LoginPage } from './pages/LoginPage';
import { PageTemplate } from './pages/PageTemplate';
import { NotFoundPage } from './pages/NotFoundPage';
import { MaintenancePage } from './pages/MaintenancePage';
import { useMaintenanceStore } from './store/maintenance';
import { installGlobalDiagnosticsCapture } from './utils/diagnosticsReporter';

// Code-split routes with React.lazy
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const CompaniesPage = lazy(() => import('./pages/CompaniesPage').then((m) => ({ default: m.CompaniesPage })));
const CustomersPage = lazy(() => import('./pages/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const CustomerLedgerPage = lazy(() => import('./pages/CustomerLedgerPage').then((m) => ({ default: m.CustomerLedgerPage })));
const OrdersPage = lazy(() => import('./pages/OrdersPage').then((m) => ({ default: m.OrdersPage })));
const InvoicesPage = lazy(() => import('./pages/InvoicesPage').then((m) => ({ default: m.InvoicesPage })));
const InvoiceDetailPage = lazy(() => import('./pages/InvoiceDetailPage').then((m) => ({ default: m.InvoiceDetailPage })));
const BranchesPage = lazy(() => import('./pages/BranchesPage').then((m) => ({ default: m.BranchesPage })));
const WarehousesPage = lazy(() => import('./pages/WarehousesPage').then((m) => ({ default: m.WarehousesPage })));
const UsersPage = lazy(() => import('./pages/UsersPage').then((m) => ({ default: m.UsersPage })));
const InventoryPage = lazy(() => import('./pages/InventoryPage').then((m) => ({ default: m.InventoryPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const FilesPage = lazy(() => import('./pages/FilesPage').then((m) => ({ default: m.FilesPage })));
const PaymentsPage = lazy(() => import('./pages/PaymentsPage').then((m) => ({ default: m.PaymentsPage })));
const EditInvoicePage = lazy(() => import('./pages/EditInvoicePage').then((m) => ({ default: m.EditInvoicePage })));
const ManualOrdersPage = lazy(() => import('./pages/ManualOrdersPage').then((m) => ({ default: m.ManualOrdersPage })));
const AuditLogsPage = lazy(() => import('./pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })));
const SystemAuditMonitoringPage = lazy(() => import('./pages/SystemAuditMonitoringPage').then((m) => ({ default: m.SystemAuditMonitoringPage })));
const ScheduledJobsPage = lazy(() => import('./pages/ScheduledJobsPage').then((m) => ({ default: m.ScheduledJobsPage })));
const SalesPOSPage = lazy(() => import('./pages/SalesPOSPage').then((m) => ({ default: m.SalesPOSPage })));
const PurchasePage = lazy(() => import('./pages/PurchasePage').then((m) => ({ default: m.PurchasePage })));
const BackupRestorePage = lazy(() => import('./pages/BackupRestorePage').then((m) => ({ default: m.BackupRestorePage })));
const EmployeesPage = lazy(() => import('./pages/EmployeesPage').then((m) => ({ default: m.EmployeesPage })));
const AttendancePage = lazy(() => import('./pages/AttendancePage').then((m) => ({ default: m.AttendancePage })));
const BiometricDevicesPage = lazy(() => import('./pages/BiometricDevicesPage').then((m) => ({ default: m.BiometricDevicesPage })));
const PayrollPage = lazy(() => import('./pages/PayrollPage').then((m) => ({ default: m.PayrollPage })));
const HrPayrollPage = lazy(() => import('./pages/HrPayrollPage').then((m) => ({ default: m.HrPayrollPage })));
const MediaLibraryPage = lazy(() => import('./pages/MediaLibraryPage').then((m) => ({ default: m.MediaLibraryPage })));
const MarketingPage = lazy(() => import('./pages/MarketingPage').then((m) => ({ default: m.MarketingPage })));
const BannerPosterPage = lazy(() => import('./pages/BannerPosterPage').then((m) => ({ default: m.BannerPosterPage })));
const QRPaymentPage = lazy(() => import('./pages/QRPaymentPage').then((m) => ({ default: m.QRPaymentPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const UserRoleManagementPage = lazy(() => import('./pages/UserRoleManagementPage').then((m) => ({ default: m.UserRoleManagementPage })));
const CustomersCRMPage = lazy(() => import('./pages/CustomersCRMPage').then((m) => ({ default: m.CustomersCRMPage })));
const DealersPage = lazy(() => import('./pages/DealersPage').then((m) => ({ default: m.DealersPage })));
const SuppliersPage = lazy(() => import('./pages/SuppliersPage').then((m) => ({ default: m.SuppliersPage })));
const AIAssistantPage = lazy(() => import('./pages/AIAssistantPage').then((m) => ({ default: m.AIAssistantPage })));
const DemandIntelligencePage = lazy(() => import('./pages/DemandIntelligencePage'));
const CustomerInvoiceAnalyticsPage = lazy(() => import('./pages/CustomerInvoiceAnalyticsPage'));
const CustomerPurchaseIntelligence = lazy(() =>
  import('./components/analytics/CustomerPurchaseIntelligence').then((m) => ({ default: m.CustomerPurchaseIntelligence }))
);
const CreateInvoicePage = lazy(() => import('./pages/CreateInvoicePage').then((m) => ({ default: m.CreateInvoicePage })));
const BankCashPage = lazy(() => import('./pages/BankCashPage').then((m) => ({ default: m.BankCashPage })));
const CashDrawerPage = lazy(() => import('./pages/CashDrawerPage').then((m) => ({ default: m.CashDrawerPage })));
const IncomePage = lazy(() => import('./pages/OperationsWorkspacePages').then((m) => ({ default: m.IncomePage })));
const ExpensesPage = lazy(() => import('./pages/OperationsWorkspacePages').then((m) => ({ default: m.ExpensesPage })));
const AutomationPage = lazy(() => import('./pages/AutomationPage').then((m) => ({ default: m.AutomationPage })));
const SecurityPage = lazy(() => import('./pages/SecurityPage').then((m) => ({ default: m.SecurityPage })));
const CreatePurchaseInvoicePage = lazy(() => import('./pages/CreatePurchaseInvoicePage').then((m) => ({ default: m.CreatePurchaseInvoicePage })));
const EditPurchaseInvoicePage = lazy(() => import('./pages/EditPurchaseInvoicePage').then((m) => ({ default: m.EditPurchaseInvoicePage })));
const PurchaseDetailPage = lazy(() => import('./pages/PurchaseDetailPage').then((m) => ({ default: m.PurchaseDetailPage })));
const IncomeExpensePage = lazy(() => import('./pages/IncomeExpensePage').then((m) => ({ default: m.IncomeExpensePage })));
const SalesInvoiceReturnPage = lazy(() => import('./pages/SalesInvoiceReturnPage').then((m) => ({ default: m.SalesInvoiceReturnPage })));
const LeadsPage = lazy(() => import('./pages/CRMWorkspacePages').then((m) => ({ default: m.LeadsPage })));
const ContactsPage = lazy(() => import('./pages/CRMWorkspacePages').then((m) => ({ default: m.ContactsPage })));
const OpportunitiesPage = lazy(() => import('./pages/CRMWorkspacePages').then((m) => ({ default: m.OpportunitiesPage })));
const CampaignsPage = lazy(() => import('./pages/CRMWorkspacePages').then((m) => ({ default: m.CampaignsPage })));
const QuotationsPage = lazy(() => import('./pages/CRMWorkspacePages').then((m) => ({ default: m.QuotationsPage })));
const CreateQuotationPage = lazy(() => import('./pages/CreateQuotationPage').then((m) => ({ default: m.CreateQuotationPage })));
const QuotationDetailPage = lazy(() => import('./pages/QuotationDetailPage').then((m) => ({ default: m.QuotationDetailPage })));
const StockTransfersPage = lazy(() => import('./pages/StockTransfersPage').then((m) => ({ default: m.StockTransfersPage })));
const BudgetsPage = lazy(() => import('./pages/OperationsWorkspacePages').then((m) => ({ default: m.BudgetsPage })));
const RecruitmentPage = lazy(() => import('./pages/OperationsWorkspacePages').then((m) => ({ default: m.RecruitmentPage })));
const KnowledgeBasePage = lazy(() => import('./pages/OperationsWorkspacePages').then((m) => ({ default: m.KnowledgeBasePage })));
const TicketsPage = lazy(() => import('./pages/OperationsWorkspacePages').then((m) => ({ default: m.TicketsPage })));
const SupportTicketsPage = lazy(() => import('./pages/SupportTicketsPage').then((m) => ({ default: m.SupportTicketsPage })));
const SupportTicketDetailPage = lazy(() => import('./pages/SupportTicketDetailPage').then((m) => ({ default: m.SupportTicketDetailPage })));
const ProjectBoardsPage = lazy(() => import('./pages/OperationsWorkspacePages').then((m) => ({ default: m.ProjectBoardsPage })));
const CalendarPage = lazy(() => import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage })));
const PublicInvoiceViewPage = lazy(() => import('./pages/PublicInvoiceViewPage').then((m) => ({ default: m.PublicInvoiceViewPage })));
const DeliveryDashboard = lazy(() => import('./pages/Logistics/DeliveryDashboard'));
const DeliveryOrdersPage = lazy(() => import('./pages/Logistics/DeliveryOrdersPage'));
const RoutePlanningPage = lazy(() => import('./pages/Logistics/RoutePlanningPage'));
const TripManagementPage = lazy(() => import('./pages/Logistics/TripManagementPage'));
const VehicleManagementPage = lazy(() => import('./pages/Logistics/VehicleManagementPage'));
const DriverManagementPage = lazy(() => import('./pages/Logistics/DriverManagementPage'));
const LoadingChecklistPage = lazy(() => import('./pages/Logistics/LoadingChecklistPage'));
const TransportCostPage = lazy(() => import('./pages/Logistics/TransportCostPage'));
const DeliveryCalendarPage = lazy(() => import('./pages/Logistics/DeliveryCalendarPage'));
const DeliveryReportsPage = lazy(() => import('./pages/Logistics/DeliveryReportsPage'));
import { AppLayout } from './components/AppLayout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { RequirePermission } from './components/RequirePermission';
import { apiClient } from './api';
import { useAuthStore } from './store/auth';
import type { AuthUser } from './store/auth';

/* ------------------------------------------------------------------ */
/* Auth bootstrap — populates the store with the full RBAC payload     */
/* ------------------------------------------------------------------ */

function AuthBootstrap() {
  const token = useAuthStore((s) => s.token);
  const setUser = useAuthStore((s) => s.setUser);
  const setLoadingUser = useAuthStore((s) => s.setLoadingUser);
  const logout = useAuthStore((s) => s.logout);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setLoadingUser(false);
      return;
    }

    let cancelled = false;
    setLoadingUser(true);

    (async () => {
      try {
        const res = await apiClient.getMe();
        // Handle both `{ data: user }` and bare `user` payloads.
        const payload =
          (res as { data?: AuthUser }).data ?? (res as unknown as AuthUser);
        if (!cancelled) setUser(payload);
      } catch (err: any) {
        // Only evict session on an explicit 401 Unauthorized status.
        // Prevent logout on transient network drops or server restarts.
        const status = err?.status ?? err?.response?.status;
        if (status === 401) {
          if (!cancelled) logout();
        }
      } finally {
        if (!cancelled) setLoadingUser(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token, setUser, setLoadingUser, logout]);

  return null;
}

function MaintenanceBootstrap() {
  const fetchStatus = useMaintenanceStore((s) => s.fetchStatus);

  useEffect(() => {
    installGlobalDiagnosticsCapture();
    void fetchStatus();
    const intervalId = window.setInterval(() => {
      void fetchStatus();
    }, 30000);
    return () => window.clearInterval(intervalId);
  }, [fetchStatus]);

  return null;
}

/* ------------------------------------------------------------------ */
/* Route tables                                                        */
/*                                                                     */
/* Each entry declares the permissions it requires.                    */
/*   • `permissions` uses ANY-of semantics — the user needs at least   */
/*     one of the listed keys.                                         */
/*   • When a page self-gates on a dot-notation key (e.g. `security.view`) */
/*     we ALSO list the space-notation equivalent so the route-level   */
/*     gate matches whichever form the admin assigned.                 */
/*   • Omit `permissions` for routes any authenticated user may see    */
/*     (e.g. Profile).                                                 */
/* ------------------------------------------------------------------ */

interface ProtectedRouteDef {
  path: string;
  element: React.ReactNode;
  permissions?: string[];
}

const protectedRoutes: ProtectedRouteDef[] = [
  /* Dashboard — page self-gates on `dashboard.view` */
  {
    path: 'dashboard',
    element: <DashboardPage />,
    permissions: ['dashboard.view', 'view dashboard', 'view dashboard analytics'],
  },

  /* Masters */
  { path: 'companies', element: <CompaniesPage />, permissions: ['view companies'] },
  { path: 'customers', element: <CustomersPage />, permissions: ['view customers'] },
  { path: 'customers/:id/ledger', element: <CustomerLedgerPage />, permissions: ['view customers', 'customers.view'] },
  { path: 'products', element: <Navigate to="/inventory" replace />, permissions: ['view products'] },
  { path: 'branches', element: <BranchesPage />, permissions: ['view branches'] },
  {
    path: 'warehouses',
    element: <WarehousesPage />,
    permissions: ['warehouses.view', 'view warehouses'],
  },
  { path: 'suppliers', element: <SuppliersPage />, permissions: ['view suppliers', 'suppliers:view'] },
  { path: 'dealers', element: <DealersPage />, permissions: ['view dealers'] },

  /* Sales */
  { path: 'orders', element: <OrdersPage />, permissions: ['view orders'] },
  { path: 'manual-orders', element: <ManualOrdersPage />, permissions: ['view orders'] },
  { path: 'invoices', element: <InvoicesPage />, permissions: ['view invoices'] },
  { path: 'invoices/create', element: <CreateInvoicePage />, permissions: ['create invoices'] },
  { path: 'invoices/:id/edit', element: <EditInvoicePage />, permissions: ['edit invoices'] },
  { path: 'invoices/:id', element: <InvoiceDetailPage />, permissions: ['view invoices'] },
  {
    path: 'sales-invoice-returns',
    element: <SalesInvoiceReturnPage />,
    permissions: ['sales.returns.view', 'view sales returns'],
  },
  {
    path: 'sales-pos',
    element: <SalesPOSPage />,
    permissions: ['pos.view', 'view pos', 'create invoices'],
  },
  {
    path: 'pos',
    element: <SalesPOSPage />,
    permissions: ['pos.view', 'view pos', 'create invoices'],
  },

  /* Purchases */
  { path: 'purchases', element: <PurchasePage />, permissions: ['view purchase invoices'] },
  { path: 'purchases/create', element: <CreatePurchaseInvoicePage />, permissions: ['create purchase invoices'] },
  { path: 'purchases/:id/edit', element: <EditPurchaseInvoicePage />, permissions: ['edit purchase invoices'] },
  { path: 'purchases/:id', element: <PurchaseDetailPage />, permissions: ['view purchase invoices'] },

  /* Finance */
  { path: 'payments', element: <PaymentsPage />, permissions: ['view payments'] },
  { path: 'bank-cash', element: <BankCashPage />, permissions: ['view accounting accounts'] },
  { path: 'cash-drawer', element: <CashDrawerPage />, permissions: ['finance.cash_drawer.view', 'view accounting accounts', 'banking.accounts.view', 'view payments'] },
  { path: 'income', element: <IncomePage />, permissions: ['view payments'] },
  { path: 'expenses', element: <ExpensesPage />, permissions: ['view payments'] },
  { path: 'income-expenses', element: <IncomeExpensePage />, permissions: ['income_expenses.view'] },
  { path: 'budgets', element: <BudgetsPage />, permissions: ['view accounting accounts'] },
  { path: 'qr-payment', element: <QRPaymentPage />, permissions: ['view payments'] },


  /* Logistics & Delivery Management */
  {
    path: 'deliveries',
    element: <DeliveryDashboard />,
    permissions: ['delivery.orders.view', 'view delivery orders'],
  },
  {
    path: 'deliveries/orders',
    element: <DeliveryOrdersPage />,
    permissions: ['delivery.orders.view', 'view delivery orders'],
  },
  {
    path: 'deliveries/routes',
    element: <RoutePlanningPage />,
    permissions: ['delivery.routes.view', 'view delivery routes', 'delivery.orders.view'],
  },
  {
    path: 'deliveries/trips',
    element: <TripManagementPage />,
    permissions: ['delivery.trips.view', 'view delivery trips'],
  },
  {
    path: 'deliveries/vehicles',
    element: <VehicleManagementPage />,
    permissions: ['delivery.vehicles.view', 'view delivery vehicles'],
  },
  {
    path: 'deliveries/drivers',
    element: <DriverManagementPage />,
    permissions: ['delivery.drivers.view', 'view delivery drivers'],
  },
  {
    path: 'deliveries/loading',
    element: <LoadingChecklistPage />,
    permissions: ['delivery.loading.view', 'view delivery loading', 'delivery.trips.view'],
  },
  {
    path: 'deliveries/costs',
    element: <TransportCostPage />,
    permissions: ['delivery.costs.view', 'view delivery costs', 'delivery.trips.view'],
  },
  {
    path: 'deliveries/calendar',
    element: <DeliveryCalendarPage />,
    permissions: ['delivery.orders.view', 'delivery.trips.view', 'view delivery orders'],
  },
  {
    path: 'deliveries/reports',
    element: <DeliveryReportsPage />,
    permissions: ['delivery.reports.view', 'view delivery reports'],
  },
  /* Inventory */
  {
    path: 'inventory',
    element: <InventoryPage />,
    permissions: ['view products', 'view inventory'],
  },
  {
    path: 'stock-transfers',
    element: <StockTransfersPage />,
    permissions: ['view products', 'view inventory'],
  },

  /* HR */
  { path: 'employees', element: <EmployeesPage />, permissions: ['view employees'] },
  { path: 'attendance', element: <AttendancePage />, permissions: ['view attendance'] },
  {
    path: 'hr/biometric-devices',
    element: <BiometricDevicesPage />,
    permissions: ['biometric.devices.view', 'view biometric devices', 'biometric.devices.manage', 'manage biometric devices'],
  },
  {
    path: 'biometric-devices',
    element: <BiometricDevicesPage />,
    permissions: ['biometric.devices.view', 'view biometric devices', 'biometric.devices.manage', 'manage biometric devices'],
  },
  {
    path: 'payroll',
    element: <PayrollPage />,
    permissions: ['payroll.view', 'view payroll', 'payroll:view'],
  },
  {
    path: 'hr-payroll',
    element: <HrPayrollPage />,
    permissions: ['payroll.view', 'view payroll', 'payroll:view', 'view hr'],
  },
  { path: 'recruitment', element: <RecruitmentPage />, permissions: ['view employees'] },

  /* CRM / Sales pipeline */
  { path: 'customers-crm', element: <CustomersCRMPage />, permissions: ['view customers'] },
  { path: 'crm/support-tickets', element: <SupportTicketsPage />, permissions: ['support_tickets.view', 'view tickets', 'view support tickets'] },
  { path: 'crm/support-tickets/:id', element: <SupportTicketDetailPage />, permissions: ['support_tickets.view', 'view tickets', 'view support tickets'] },
  { path: 'leads', element: <LeadsPage />, permissions: ['view customers'] },
  { path: 'contacts', element: <ContactsPage />, permissions: ['view customers'] },
  { path: 'opportunities', element: <OpportunitiesPage />, permissions: ['view customers'] },
  { path: 'quotations', element: <QuotationsPage />, permissions: ['view sales quotations', 'quotations.view', 'view customers'] },
  { path: 'quotations/create', element: <CreateQuotationPage />, permissions: ['view sales quotations', 'quotations.view', 'create sales quotations', 'view customers'] },
  { path: 'quotations/:id/edit', element: <CreateQuotationPage />, permissions: ['view sales quotations', 'quotations.view', 'edit sales quotations', 'view customers'] },
  { path: 'quotations/:id', element: <QuotationDetailPage />, permissions: ['view sales quotations', 'quotations.view', 'view customers'] },
  {
    path: 'campaigns',
    element: <CampaignsPage />,
    permissions: ['marketing.view', 'view marketing dashboard', 'view marketing posts'],
  },

  /* Reports — page self-gates on `reports.view` */
  {
    path: 'reports',
    element: <ReportsPage />,
    permissions: ['reports.view', 'view reports', 'view dashboard analytics'],
  },

  /* Files / media — page self-gates on `files.view` */
  {
    path: 'files',
    element: <FilesPage />,
    permissions: ['files.view', 'view uploads'],
  },
  {
    path: 'media-library',
    element: <MediaLibraryPage />,
    permissions: ['files.view', 'view uploads'],
  },

  /* Marketing — page self-gates on `marketing.view` */
  {
    path: 'marketing',
    element: <MarketingPage />,
    permissions: ['marketing.view', 'view marketing dashboard'],
  },
  {
    path: 'banner-poster',
    element: <BannerPosterPage />,
    permissions: ['marketing.view', 'view marketing dashboard'],
  },

  /* AI & Demand Intelligence */
  { path: 'ai-assistant', element: <AIAssistantPage />, permissions: ['view ai assistant insights'] },
  {
    path: 'analytics/customer-invoice',
    element: <CustomerInvoiceAnalyticsPage />,
    permissions: ['analytics.view', 'analytics.customers.view', 'analytics.invoices.view'],
  },
  {
    path: 'analytics/customer-invoice/customer/:customerId',
    element: <CustomerPurchaseIntelligence />,
    permissions: ['analytics.view', 'analytics.customers.view'],
  },
  {
    path: 'analytics/demand-intelligence',
    element: <DemandIntelligencePage />,
    permissions: ['demand_intelligence.view', 'dashboard.view', 'view dashboard'],
  },
  {
    path: 'sales-prediction',
    element: <DemandIntelligencePage />,
    permissions: ['demand_intelligence.view', 'dashboard.view', 'view dashboard'],
  },
  {
    path: 'reorder-suggestions',
    element: <DemandIntelligencePage />,
    permissions: ['demand_intelligence.view', 'dashboard.view', 'view dashboard'],
  },
  {
    path: 'customer-insights',
    element: <DemandIntelligencePage />,
    permissions: ['demand_intelligence.view', 'dashboard.view', 'view dashboard'],
  },
  {
    path: 'inventory-forecasting',
    element: <DemandIntelligencePage />,
    permissions: ['demand_intelligence.view', 'dashboard.view', 'view dashboard'],
  },

  /* Admin / Ops */
  { path: 'users', element: <UsersPage />, permissions: ['users.view', 'view users'] },
  {
    path: 'user-roles',
    element: <UserRoleManagementPage />,
    permissions: ['users.view', 'view users', 'view roles', 'security.roles.view'],
  },
  {
    path: 'settings',
    element: <SettingsPage />,
    permissions: ['settings.view', 'view settings'],
  },
  {
    path: 'notifications',
    element: <NotificationsPage />,
    permissions: ['notifications.view', 'view notifications'],
  },
  {
    path: 'security',
    element: <SecurityPage />,
    permissions: ['security.view', 'view security', 'view settings'],
  },
  { path: 'automation', element: <AutomationPage />, permissions: ['view settings'] },
  {
    path: 'health-monitoring',
    element: <SystemAuditMonitoringPage />,
    permissions: ['system.monitoring.view', 'health.view', 'view health', 'view health cron'],
  },
  {
    path: 'backup-restore',
    element: <BackupRestorePage />,
    permissions: ['view backups'],
  },
  {
    path: 'audit-logs',
    element: <AuditLogsPage />,
    permissions: ['view dashboard login activity', 'view admin login activity'],
  },
  {
    path: 'system/audit-monitoring',
    element: <SystemAuditMonitoringPage />,
    permissions: ['system.monitoring.view', 'system.audit.view', 'audit_logs.view', 'view health'],
  },
  {
    path: 'audit-monitoring',
    element: <SystemAuditMonitoringPage />,
    permissions: ['system.monitoring.view', 'system.audit.view', 'audit_logs.view', 'view health'],
  },
  {
    path: 'system/scheduled-jobs',
    element: <ScheduledJobsPage />,
    permissions: ['system.scheduled_jobs.view', 'system.monitoring.view', 'view settings', 'view users'],
  },
  {
    path: 'scheduled-jobs',
    element: <ScheduledJobsPage />,
    permissions: ['system.scheduled_jobs.view', 'system.monitoring.view', 'view settings', 'view users'],
  },

  /* Company / generic — accessible to any authenticated user */
  { path: 'knowledge-base', element: <KnowledgeBasePage /> },
  { path: 'tickets', element: <SupportTicketsPage />, permissions: ['support_tickets.view', 'view tickets', 'view support tickets'] },
  { path: 'tickets/:id', element: <SupportTicketDetailPage />, permissions: ['support_tickets.view', 'view tickets', 'view support tickets'] },
  { path: 'project-boards', element: <ProjectBoardsPage /> },
  { path: 'calendar', element: <CalendarPage /> },

  /* Profile — any authenticated user */
  { path: 'profile', element: <ProfilePage /> },
];

/**
 * Placeholder pages — informational only. The duplicate `backup-restore`
 * entry has been removed because a real page exists at that path.
 */
const placeholderRoutes = [
  { path: 'salesman', title: 'Salesman', description: 'Manage salesman assignments, routes, and performance metrics.' },
  { path: 'call-ordering', title: 'Call Ordering', description: 'Create orders from phone calls and manage call order queues.' },
  { path: 'barcode-qr', title: 'Barcode / QR', description: 'Scan and manage barcode or QR-based inventory workflows.' },
  { path: 'gst-reports', title: 'GST Reports', description: 'Generate GST reports for filing and tax compliance.' },
  { path: 'thermal-printing', title: 'Thermal Printing', description: 'Configure and test thermal printing for invoices and receipts.' },
  { path: 'label-printing', title: 'Label Printing', description: 'Design and print product or shipping labels.' },
  { path: 'dealer-insights', title: 'Dealer Insights', description: 'Analyze dealer trends, performance, and order history.' },
  { path: 'ai-poster-generator', title: 'AI Poster Generator', description: 'Generate marketing posters with AI-powered templates.' },
  { path: 'ai-marketing-content', title: 'AI Marketing Content', description: 'Produce marketing copy and campaigns using AI.' },
  { path: 'ocr-bills-invoices', title: 'OCR for Bills/Invoices', description: 'Extract bill and invoice data using OCR.' },
  { path: 'natural-language-reports', title: 'Natural Language Reports', description: 'Generate reports in natural language summaries.' },
  { path: 'fraud-anomaly-detection', title: 'Fraud & Anomaly Detection', description: 'Detect suspicious activity and anomalies automatically.' },
  { path: 'qr-linked-device', title: 'QR Linked Device', description: 'Link devices through QR codes for WhatsApp or payment flows.' },
  { path: 'direct-messages', title: 'Direct Messages', description: 'Send and manage WhatsApp direct messages to customers.' },
  { path: 'bulk-messages', title: 'Bulk Messages', description: 'Send bulk WhatsApp or notification messages to groups.' },
  { path: 'catalogue-sharing', title: 'Catalogue Sharing', description: 'Share your product catalogue on WhatsApp and web.' },
  { path: 'invoice-pdf', title: 'Invoice PDF', description: 'Generate invoice PDFs for sharing and record keeping.' },
  { path: 'payment-reminder', title: 'Payment Reminder', description: 'Send payment reminders for outstanding invoices.' },
  { path: 'order-updates', title: 'Order Updates', description: 'Push order updates and shipment status to customers.' },
  { path: 'cash-payments', title: 'Cash Payments', description: 'Manage cash payment records and settlements.' },
  { path: 'upi-payments', title: 'UPI Payments', description: 'Process and track UPI payment transactions.' },
  { path: 'card-payments', title: 'Card Payments', description: 'Manage card payment gateways and receipts.' },
  { path: 'split-payments', title: 'Split Payments', description: 'Handle split payments across multiple methods.' },
  { path: 'outstanding-tracking', title: 'Outstanding Tracking', description: 'Track customer outstanding balances and dues.' },
  { path: 'qr-collection', title: 'QR Collection', description: 'Collect payments using QR-based collection links.' },
  { path: 'whatsapp-business', title: 'WhatsApp Business', description: 'Integrate with WhatsApp Business for messaging and orders.' },
  { path: 'openai', title: 'OpenAI', description: 'Manage OpenAI integration and AI feature settings.' },
  { path: 'google-gemini', title: 'Google Gemini', description: 'Manage Google Gemini AI integrations and settings.' },
  { path: 'razorpay', title: 'Razorpay', description: 'Manage Razorpay payment gateway settings and transactions.' },
  { path: 'phonepe', title: 'PhonePe', description: 'Manage PhonePe integration and payment workflows.' },
  { path: 'paytm', title: 'Paytm', description: 'Manage Paytm integration and payment workflows.' },
  { path: 'sms-gateway', title: 'SMS Gateway', description: 'Configure SMS gateway integration for alerts and OTPs.' },
  { path: 'email-smtp', title: 'Email SMTP', description: 'Configure SMTP email settings for notifications and billing.' },
  { path: 'google-drive', title: 'Google Drive', description: 'Manage Google Drive integration for file storage.' },
  { path: 'one-drive', title: 'OneDrive', description: 'Manage OneDrive integration for file storage.' },
  { path: 'dropbox', title: 'Dropbox', description: 'Manage Dropbox integration for file storage.' },
  { path: 'shiprocket', title: 'Shiprocket', description: 'Manage Shiprocket shipping integration and orders.' },
  { path: 'delhivery', title: 'Delhivery', description: 'Manage Delhivery shipping integration and orders.' },
  { path: 'gst-apis', title: 'GST APIs', description: 'Manage GST API integrations for tax filing and returns.' },
  { path: 'tally-import-export', title: 'Tally Import/Export', description: 'Import and export data to/from Tally software.' },
  { path: 'busy-import-export', title: 'Busy Import/Export', description: 'Import and export data to/from Busy accounting software.' },
];

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */

function App() {
  return (
    <BrowserRouter>
      {/* Populates the RBAC store with /me on every mount / token change */}
      <AuthBootstrap />
      <MaintenanceBootstrap />

      <Suspense
        fallback={
          <div className="flex h-screen w-full items-center justify-center bg-slate-50">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
          </div>
        }
      >
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/maintenance" element={<MaintenancePage />} />
          <Route path="/public/invoice/:token" element={<PublicInvoiceViewPage />} />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="dashboard" replace />} />

            {protectedRoutes.map((route) => (
              <Route
                key={route.path}
                path={route.path}
                element={
                  route.permissions && route.permissions.length > 0 ? (
                    <RequirePermission permissions={route.permissions}>
                      {route.element}
                    </RequirePermission>
                  ) : (
                    route.element
                  )
                }
              />
            ))}

            {placeholderRoutes.map((page) => (
              <Route
                key={page.path}
                path={page.path}
                element={
                  <PageTemplate
                    title={page.title}
                    description={page.description}
                  />
                }
              />
            ))}

            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
