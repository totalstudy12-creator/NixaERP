# NixaERP — Backend Module Map

This document maps all business domains, models, controllers, services, and route definitions in the NixaERP backend.

---

## 1. Sales & Invoicing (`Domain/Sales`)
- **Models**:
  - `App\Models\Invoice`: Invoice headers, totals, round-off, TCS, statuses (`pending`, `paid`, `cancelled`, etc.).
  - `App\Models\InvoiceItem`: Line items with GST slab calculations, item discounts, quantities.
  - `App\Models\Quotation`: Sales quotations and estimates.
  - `App\Models\QuotationItem`: Line items for quotations.
  - `App\Models\SalesReturn`: Credit notes and customer returns.
  - `App\Models\ReturnItem`: Restocked or scrapped items from returns.
  - `App\Models\Order`: Sales and e-commerce orders.
  - `App\Models\OrderItem`: Line items for sales orders.
- **Controllers**:
  - `App\Http\Controllers\Api\InvoiceController`: Comprehensive invoice CRUD, date filtering, PDF exports, stock deduction.
  - `App\Http\Controllers\Api\PublicInvoiceController`: Token-authenticated public view of invoices.
  - `App\Http\Controllers\Api\QuotationController`: Quotation generation and conversion to invoice.
  - `App\Http\Controllers\Api\SalesController`: High-level sales metrics.
  - `App\Http\Controllers\Api\SalesReturnController`: Return workflows and credit note creation.
  - `App\Http\Controllers\Api\OrderController`: Order conversion and invoicing.
- **Routes**:
  - `GET|POST /api/invoices`
  - `GET|PUT|DELETE /api/invoices/{id}`
  - `GET /api/invoices/{id}/download-pdf`
  - `GET|POST /api/quotations`
  - `POST /api/quotations/{id}/convert-to-invoice`
  - `GET|POST /api/sales-returns`

---

## 2. Purchases & Procurement (`Domain/Purchase`)
- **Models**:
  - `App\Models\PurchaseInvoice`: Inward vendor bills, tax breakdowns, payments due.
  - `App\Models\PurchaseInvoiceItem`: Purchase line items with unit cost and GST.
  - `App\Models\ProductPurchasePriceHistory`: Audit log of supplier price changes.
- **Controllers**:
  - `App\Http\Controllers\Api\PurchaseInvoiceController`: Vendor billing, purchase registers, payment recording.
- **Routes**:
  - `GET|POST /api/purchases`
  - `GET|PUT|DELETE /api/purchases/{id}`
  - `POST /api/purchases/{id}/payments`
  - `GET /api/purchases/register`

---

## 3. Inventory & Warehouses (`Domain/Inventory`)
- **Models**:
  - `App\Models\Product`: Product master, SKUs, barcodes, pricing, stock levels.
  - `App\Models\ProductWarehouseStock`: Granular stock balances per warehouse/facility.
  - `App\Models\StockMovement`: Immutable audit trail for stock IN, OUT, and transfers.
  - `App\Models\Warehouse`: Physical facilities and inventory locations.
- **Controllers**:
  - `App\Http\Controllers\Api\ProductController`: Product catalog, SKU generator, barcode lookup, bulk pricing.
  - `App\Http\Controllers\Api\WarehouseController`: Warehouse CRUD, stock valuation, transfer endpoints.
- **Business Rule**:
  - **Negative Stock Permitted**: Business explicitly permits negative balances; stock deduction never clamps to 0.

---

## 4. Finance, Banking & Cash Management (`Domain/Finance`)
- **Models**:
  - `App\Models\Payment`: Inward and outward cash/bank transactions.
  - `App\Models\BankAccount`: Commercial bank accounts and opening balances.
  - `App\Models\BankAccountTransaction`: Internal journal ledger for bank entries.
  - `App\Models\BankStatement`: Uploaded statement metadata.
  - `App\Models\BankStatementTransaction`: Parsed lines with reconciliation status.
  - `App\Models\BankReconciliation`: Reconciliation sessions and adjustments.
  - `App\Models\BankReconciliationRule`: Automated transaction categorization rules.
  - `App\Models\CashDrawer`: Physical cash registers.
  - `App\Models\CashDrawerSession`: Shift-based cash drawer sessions.
  - `App\Models\CashDrawerTransaction`: Cash IN / Cash OUT audit entries.
  - `App\Models\CashDrawerTransfer`: Inter-drawer and vault transfer records.
  - `App\Models\FinancialCategory`: Chart of accounts and income/expense classification.
  - `App\Models\FinancialEntry`: Double-entry accounting journal entries.
- **Controllers**:
  - `App\Http\Controllers\Api\PaymentController`
  - `App\Http\Controllers\Api\BankCashController`
  - `App\Http\Controllers\Api\CashDrawerController`
  - `App\Http\Controllers\Api\IncomeExpenseController`
  - `App\Http\Controllers\Api\FinancialCategoryController`
  - `App\Http\Controllers\Api\FinancialEntryController`
  - `App\Http\Controllers\Api\AccountingController`
- **Services**:
  - `App\Services\CashDrawerService`
  - `App\Services\BankStatementParserService`
  - `App\Services\BankReconciliationEngine`
  - `App\Services\BankReconciliationAiService`

---

## 5. Customers & CRM (`Domain/Customers`, `Domain/CRM`)
- **Models**:
  - `App\Models\Customer`: Customer directory, credit limits, outstanding balances.
  - `App\Models\CustomerGroup`: Tiered customer pricing classifications.
  - `App\Models\Lead`: Sales funnel prospects.
  - `App\Models\LeadActivity`: Calls, meetings, and follow-ups.
  - `App\Models\Opportunity`: Pipeline deal tracking.
  - `App\Models\Contact`: Universal business contact directory.
  - `App\Models\Dealer`: Channel partner network.
- **Controllers**:
  - `App\Http\Controllers\Api\CustomerController`
  - `App\Http\Controllers\Api\CustomerGroupController`
  - `App\Http\Controllers\Api\LeadController`
  - `App\Http\Controllers\Api\OpportunityController`
  - `App\Http\Controllers\Api\ContactController`
  - `App\Http\Controllers\Api\DealerController`

---

## 6. Suppliers (`Domain/Suppliers`)
- **Models**:
  - `App\Models\Supplier`: Vendor directory and payment terms.
  - `App\Models\SupplierGroup`: Supplier classification.
- **Controllers**:
  - `App\Http\Controllers\Api\SupplierController`
  - `App\Http\Controllers\Api\SupplierGroupController`

---

## 7. Logistics & Delivery (`Domain/Logistics`)
- **Models**:
  - `App\Models\DeliveryOrder`, `DeliveryOrderItem`, `DeliveryTrip`, `DeliveryTripStop`, `DeliveryDriver`, `DeliveryVehicle`, `DeliveryArea`, `DeliveryAttempt`, `DeliveryAttemptItem`, `DeliveryCostAllocation`, `DeliveryLoadingItem`, `DeliveryStatusHistory`
- **Controllers**:
  - `App\Http\Controllers\Api\DeliveryController`
- **Services**:
  - `App\Services\DeliveryService`
  - `App\Services\DeliveryCostService`

---

## 8. Human Resources & Payroll (`Domain/HR`)
- **Models**:
  - `App\Models\Employee`, `Department`, `Designation`, `Attendance`, `BiometricDevice`, `BiometricScan`, `FingerprintTemplate`, `Leave`, `LeaveRequest`, `Loan`, `LoanRecord`, `Payroll`, `Payslip`, `Shift`, `ShiftRecord`, `Advance`
- **Controllers**:
  - `App\Http\Controllers\Api\EmployeeController`
  - `App\Http\Controllers\Api\AttendanceController`
  - `App\Http\Controllers\Api\AttendanceScanController`
  - `App\Http\Controllers\Api\BiometricAttendanceController`
  - `App\Http\Controllers\Api\BiometricDeviceController`
  - `App\Http\Controllers\Api\BiometricScanController`
  - `App\Http\Controllers\Api\FingerprintController`
  - `App\Http\Controllers\Api\PayrollController`

---

## 9. Security, Authentication & Multi-Tenancy (`Domain/Security`)
- **Models**:
  - `App\Models\User`, `Role`, `Permission`, `ApiToken`, `AuditLog`, `LoginAttempt`, `UserSession`, `UserBanHistory`, `IpAccessRule`, `TwoFactorChallenge`, `TwoFactorRecoveryCode`
- **Controllers**:
  - `App\Http\Controllers\Api\AuthController`
  - `App\Http\Controllers\Api\TwoFactorController`
  - `App\Http\Controllers\Api\UserAccessController`
  - `App\Http\Controllers\Api\SecurityFirewallController`
  - `App\Http\Controllers\Api\AuditLogController`
  - `App\Http\Controllers\Api\AdminControlCenterController`
- **Services**:
  - `App\Services\TenantContext`: Server-side deny-by-default multi-tenant isolation.
  - `App\Services\IdempotencyService`: Deduplication and race condition prevention for financial endpoints.
  - `App\Services\TwoFactorService`
  - `App\Services\IpSecurityService`
  - `App\Services\AuditLogger`
  - `App\Services\PermissionCanonicalizer`

---

## 10. AI & Intelligence (`Domain/AI`)
- **Models**:
  - `App\Models\AiConversation`, `AiMessage`, `AiProvider`
- **Controllers**:
  - `App\Http\Controllers\Api\AiController`
  - `App\Http\Controllers\Api\AiAssistantController`
  - `App\Http\Controllers\Api\AiConversationController`
  - `App\Http\Controllers\Api\AiProviderController`
  - `App\Http\Controllers\Api\DashboardAiController`
  - `App\Http\Controllers\Api\GeminiVoiceController`
  - `App\Http\Controllers\Api\McpController`
  - `App\Http\Controllers\Api\McpOAuthController`
- **Services**:
  - `App\Services\AiManager`, `GeminiProvider`, `OpenAiProvider`, `LocalAiProvider`, `AiContextService`

---

## 11. Backup & Disaster Recovery (`Domain/Backup`)
- **Models**:
  - `App\Models\Backup`, `BackupArtifact`, `BackupAuditLog`, `BackupConnection`, `BackupRun`, `BackupSchedule`, `BackupSetting`
- **Controllers**:
  - `App\Http\Controllers\Api\BackupController`, `BackupSystemController`
- **Services**:
  - `App\Services\BackupService`, `BackupManagerService`, `DatabaseBackupService`, `FileBackupService`, `BackupEncryptionService`, `BackupVerificationService`, `BackupRetentionService`, `BackupRestoreService`
- **Jobs**:
  - `App\Jobs\ExecuteBackupJob`, `VerifyBackupJob`, `ApplyBackupRetentionJob`, `RestoreBackupJob`

---

## 12. Hardware, Printing & Miscellaneous
- **Hardware & Print**: `PrinterController`, `PrintJobController`, `ThermalPaperProfileController`, `LabelTemplateController`
- **Marketing & Social**: `MarketingController`, `CampaignController`, `SocialAuthController`, `WhatsAppProviderController`, `WhatsAppWebhookController`, `EmailWebhookController`
- **Company & System**: `CompanyController`, `BranchController`, `SettingsController`, `ConnectedAppController`, `HealthController`, `UploadController`, `DashboardController`, `ReportController`, `GstController`
