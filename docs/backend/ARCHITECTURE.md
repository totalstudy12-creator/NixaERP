# NixaERP — Backend Architectural Blueprint

## 1. Architectural Style: Modular Domain Monolith
NixaERP is architected as a **Modular Domain Monolith** built on **Laravel 12** and **PHP 8.2+**. 
This pattern offers the logical boundary benefits of modular services while avoiding the operational complexity, distributed transaction latency, and network serialization overhead of microservices.

```
       +-------------------------------------------------------+
       |             Client Applications (Web & Mobile)        |
       |               React 18 SPA  |  Flutter Apps           |
       +-------------------------------------------------------+
                                   |
                          JSON REST APIs (HTTPS)
                                   |
       +-------------------------------------------------------+
       |               HTTP Gateway & Security Middleware       |
       |  AllowCors | SecurityHeaders | ApiToken | Sanctum    |
       |  TenantContext::resolveScope | IdempotencyService     |
       +-------------------------------------------------------+
                                   |
       +-------------------------------------------------------+
       |           HTTP Controllers (Api\*) - Slim Handlers    |
       +-------------------------------------------------------+
                                   |
                +------------------+------------------+
                |                                     |
                v                                     v
       +-----------------------+             +-----------------------+
       |    Domain Actions     |             |    Domain Services    |
       |  (Single-purpose      |             |  (Multi-step orchestration|
       |   transactional logic)|             |   e.g. CashDrawerService) |
       +-----------------------+             +-----------------------+
                |                                     |
                +------------------+------------------+
                                   |
                                   v
       +-------------------------------------------------------+
       |           Support Layer (Enums, Traits, Helpers)       |
       |  InvoiceStatus | PaymentMethod | FormulaSanitizer     |
       +-------------------------------------------------------+
                                   |
                                   v
       +-------------------------------------------------------+
       |              Canonical Eloquent Models                |
       |  Invoice, Payment, Product, Warehouse, Customer, etc. |
       +-------------------------------------------------------+
                                   |
                                   v
       +-------------------------------------------------------+
       |                MySQL 8.0+ Database                    |
       |  (Row-Level Locks, Foreign Keys, Composite Indexes)   |
       +-------------------------------------------------------+
```

---

## 2. Core Architectural Principles

### 2.1 Deny-By-Default Multi-Tenancy (`TenantContext`)
Multi-tenant isolation is enforced server-side via `App\Services\TenantContext`.
- Non-admin users are strictly confined to their assigned `company_id` and `branch_id`.
- Any attempt to access, list, or mutate records outside the user's tenant boundaries results in an immediate `HTTP 403 Forbidden`.
- Super Admins can pass query parameters to switch company/branch scope.

### 2.2 Financial Concurrency & Idempotency (`IdempotencyService`)
To prevent double-billing, duplicate payments, and race conditions during high-concurrency checkout:
- Critical mutations accept an `X-Idempotency-Key` HTTP header (or payload `idempotency_key`).
- Requests in-flight return `HTTP 409 Conflict`.
- Successfully completed requests store their response code and body in `idempotency_keys` table and replay cached responses with `X-Idempotent-Replayed: true`.

### 2.3 Intentional Negative Stock Invariant
- Business logic explicitly supports negative inventory.
- Inventory deductions do **not** clamp warehouse stocks to zero (`max(0, ...)` is strictly avoided).
- Row-level locking (`ProductWarehouseStock::lockForUpdate()`) ensures concurrent invoice items do not overwrite each other's stock balance.

### 2.4 Separation of Concerns: Slim Controllers & Domain Actions
- Controllers are responsible for:
  1. Authorizing incoming requests via `TenantContext` or gates.
  2. Validating input data via Form Requests or rules.
  3. Delegating business operations to Domain Actions or Services.
  4. Returning HTTP responses with standardized status codes (200, 201 Created, 403, 404).
- Complex workflows (stock deductions, financial ledger updates, fee allocations) live inside `App\Domain\<Domain>\Actions`.
