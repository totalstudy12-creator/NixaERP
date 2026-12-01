# NixaERP — Returning Customer & Invoice Analytics Specification

This document defines the canonical source-of-truth tables, formulas, and authorization rules used by `App\Services\Analytics\*` so future changes never silently alter financial or customer metrics.

---

## 1. Qualifying Sales Invoice & Business Date Rules

- **Source Table**: `invoices` joined with `customers` (left join), `invoice_items`, `payments`, `sales_returns`, and optional `credit_notes`.
- **Qualifying Finalized Invoices**:
  - `invoices.deleted_at IS NULL`
  - `LOWER(COALESCE(invoices.status, 'issued')) NOT IN ('draft', 'cancelled', 'void', 'quotation')`
  - Payment settlement is **not** required for a finalized invoice to count as a sale (`issued`, `pending`, `unpaid`, `partial`, `paid`, `overdue`, `confirmed`, `completed` all qualify).
- **Business Date**:
  - Canonical expression: `COALESCE(invoices.invoice_date, DATE(invoices.created_at))` evaluated in `config('app.timezone')` (`Asia/Kolkata`).
  - `created_at` is never used instead of `invoice_date` when `invoice_date` is present.

---

## 2. Walk-in & Customer Identity Rules

- Every customer metric is keyed by `customers.id`. Records are **never** auto-merged by similar name or phone.
- Generic walk-in / guest invoices (`customer_id IS NULL` or `customers.name` matching `walk-in`, `walk in`, `walkin`, `cash customer`, `cash sale`, `guest`, `counter sale`, `anonymous`) are excluded from:
  - New / Returning / Repeat / One-time / Inactive / Lost customer counts
  - Customer retention & cohort matrices
  - Customer purchase history & RFM segmentation
- Walk-in invoice counts remain visible separately (`walk_in_invoice_count`) in overview and invoice analytics so invoice totals still reconcile 100% with the ERP ledger.

---

## 3. Returning Customer & Lifecycle Definitions

Given reporting period $[F, T]$ and customer's full qualifying history up to $T$:

| Metric | Canonical Formula |
| :--- | :--- |
| **New Customer** | `first_invoice_date` $\in [F, T]$ AND `count_before_from == 0`. A customer with 2+ invoices all inside $[F, T]$ is still **New** (not Returning). |
| **Returning Customer** | `count_before_from >= 1` AND `count_in_period >= 1`. |
| **Repeat Purchaser** | `count_up_to_end >= 2` across recorded qualifying history up to $T$. |
| **One-Time Customer** | `count_up_to_end == 1` up to $T$. |
| **Active Customer** | `(T - last_invoice_date) <= inactivity_days` (default `60`, configurable: `30/60/90/180/365`). |
| **Inactive Customer** | `inactivity_days < (T - last_invoice_date) <= lost_days` (default `180`). |
| **Lost / Lapsed Customer** | `(T - last_invoice_date) > lost_days`. |
| **Avg Days Between Purchases** | Mean across repeat customers of `(last_date - first_date) / (total_invoices - 1)`. |
| **Period Comparison %** | `((current - previous) / abs(previous)) * 100` when `abs(previous) >= 0.0001`, else `null` (no fake 0% / 100%). |

---

## 4. Financial & Accounting Definitions

1. **Gross Subtotal (Excl. GST, before discount)**: `invoices.subtotal` (fallback: `total_amount - tax_amount`, fallback: sum of `invoice_items` base).
2. **Discount**: `invoices.discount_amount` (fallback: `general_discount_amount`, fallback: sum of `invoice_items.discount_amount`), capped at `gross_subtotal`.
3. **Taxable Sales before Returns (Excl. GST)**: `max(0, gross_subtotal - discount)`.
4. **Sales Returns & Credit Notes**: Sum of non-draft/non-cancelled `sales_returns` (`COALESCE(NULLIF(taxable_amount, 0), NULLIF(subtotal, 0), total_amount)`) plus non-draft/non-cancelled `credit_notes` (if present).
5. **Net Sales (Excl. GST)**: `max(0, taxable_sales_before_returns - qualifying_sales_returns_and_credit_notes)`.
6. **Gross Invoice Value (Incl. GST)**: `max(invoices.total_amount, invoices.grand_total)`.
7. **Invoice Paid Amount**: `min(gross_total, max(invoices.paid_amount, invoices.payment_received, SUM(inward non-cancelled payments where payments.invoice_id = invoices.id)))` — prevents double counting.
8. **Cash Collections**: Sum of inward non-cancelled `payments.amount` by `payments.transaction_date` within $[F, T]$.
9. **Customer Outstanding Balance**: Delegated directly to `App\Services\CustomerBalanceService::computeOutstandingMap()`.
10. **Customer Lifetime Value (CLV)**: Historical lifetime net sales (`net_taxable_sales` minus customer's qualifying sales returns & credit notes).

---

## 5. RBAC & Cache Isolation

- Restricted financial metrics (`net_sales`, `total_invoice_value`, `total_payments`, `outstanding_balance`, `customer_lifetime_value`, `rfm.m`) require `analytics.customers.financials.view` (or `view dashboard profit` / `reports.accounts.view`).
- Salesperson performance requires `analytics.salesperson.performance.view`; branch performance requires `analytics.branch.performance.view`; exports require `analytics.export` (or `reports.export`).
- All queries enforce `TenantContext::resolveScope()` and cache keys include company, branch, permission flags, and `AnalyticsCacheService::version()` (incremented automatically on `Invoice`, `Payment`, `SalesReturn`, `Customer`, and `Product` mutations).
