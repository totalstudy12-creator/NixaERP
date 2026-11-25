# NixaERP — Namespace & Class Map Changes

This document tracks all namespace additions, class moves, and backward compatibility aliases introduced during refactoring.

---

## 1. New Namespaces Introduced

### `App\Domain\`
Encapsulates domain-driven business logic and transactional actions:
- `App\Domain\Sales\Actions\CalculateInvoiceTotalsAction`: High-precision calculation of line-item discounts, GST slabs (CGST/SGST/IGST), TCS, and invoice round-offs.
- `App\Domain\Sales\Actions\DeductInvoiceStockAction`: Atomic warehouse inventory deduction with row-level locking and negative stock support.
- `App\Domain\Finance\Actions\RecordPaymentAction`: Atomic financial payment persistence, bank account ledger synchronization, and physical cash drawer reconciliation.
- `App\Domain\Inventory\Actions\GenerateSkuAction`: Standardized collision-free SKU and barcode generator.

### `App\Support\`
Shared utilities, standardized enums, and reusable controller/model traits:
- `App\Support\Enums\InvoiceStatus`: String-backed enum (`draft`, `pending`, `partial`, `paid`, `overdue`, `cancelled`).
- `App\Support\Enums\PaymentMethod`: String-backed enum (`cash`, `bank`, `upi`, `cheque`, `card`, `other`).
- `App\Support\Enums\PaymentDirection`: String-backed enum (`inward`, `outward`).
- `App\Support\Enums\StockMovementType`: String-backed enum (`in`, `out`, `transfer`, `adjustment`, `return`).
- `App\Support\Enums\DeliveryStatus`: String-backed enum (`pending`, `assigned`, `loading`, `in_transit`, `delivered`, `partially_delivered`, `failed`, `cancelled`).
- `App\Support\Traits\ApiResponseTrait`: Standardized JSON API response formatter.
- `App\Support\Helpers\FormulaSanitizer`: Spreadsheet formula injection defense for CSV/Excel exports.

---

## 2. Namespace Fixes & Backward Compatibility Aliases

### `App\Http\Controllers\Api\AttendanceScanController`
- **Issue**: Previously declared `namespace App\Http\Controllers\Api\V1;` while physically residing in `app/Http/Controllers/Api/AttendanceScanController.php`, which violated PSR-4 and caused Composer autoload skipping.
- **Fix**: Corrected namespace to `App\Http\Controllers\Api;`. Now fully compliant with Composer autoloading.

### `App\Services\TwitterPublisher` vs `App\Services\Publishers\TwitterPublisher`
- **Issue**: Two versions of `TwitterPublisher` existed. `App\Services\TwitterPublisher` contained real `abraham/twitteroauth` integration logic, while `App\Services\Publishers\TwitterPublisher` was an empty stub returning `false`.
- **Fix**: Merged the complete Twitter integration into `App\Services\Publishers\TwitterPublisher`. Retained `App\Services\TwitterPublisher` as a backward-compatible subclass to ensure zero breaking changes for existing callers.

### Models (`App\Models\*`)
- **Status**: Kept canonical namespace `App\Models\*` intact.
- **Reason**: Over 540 references exist in codebase, and MySQL database contains polymorphic class name strings (in `audit_logs`, `messages`, etc.). Retaining canonical `App\Models` guarantees zero runtime exceptions or migration breakage on the live production server.
