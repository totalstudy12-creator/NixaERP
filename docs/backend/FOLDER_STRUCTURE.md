# NixaERP — Backend Architecture & Folder Structure Guide

## Overview

NixaERP is structured as a **Modular Domain Monolith** built on Laravel 12.
It balances clean domain segregation with strict preservation of existing database integrity and framework conventions.

```text
backend/
├── app/
│   ├── Domain/                      # Domain logic, actions, DTOs, and value objects
│   │   ├── Sales/
│   │   │   └── Actions/             # Business operations (CreateInvoice, ProcessReturn, etc.)
│   │   ├── Purchase/
│   │   │   └── Actions/             # Purchase invoice processing
│   │   ├── Inventory/
│   │   │   └── Actions/             # Stock movements, warehouse stock deductions
│   │   ├── Finance/
│   │   │   └── Actions/             # Payment processing, cash drawer sync, reconciliation
│   │   ├── Customers/
│   │   ├── Logistics/
│   │   └── HR/
│   │
│   ├── Http/
│   │   ├── Controllers/             # Slim HTTP request handlers
│   │   │   └── Api/                 # REST API controllers for React and Flutter
│   │   ├── Middleware/              # Tenant, auth, CORS, and security middleware
│   │   ├── Requests/                # Form Requests organized by domain
│   │   └── Resources/               # JSON API Resource transformers
│   │
│   ├── Models/                      # Canonical Eloquent models (retains polymorphic compatibility)
│   ├── Services/                    # Domain and infrastructure service classes
│   ├── Support/                     # Reusable cross-domain helpers, enums, and traits
│   │   ├── Enums/                   # Standard status and type enums
│   │   ├── Traits/                  # Shared model and controller traits
│   │   └── Helpers/                 # Formatting and calculation utilities
│   ├── Jobs/                        # Asynchronous queued workers
│   └── Providers/                   # Laravel Service Providers
│
├── database/
│   ├── migrations/                  # Non-destructive database migrations
│   ├── seeders/                     # Idempotent database seeders
│   └── factories/                   # Model testing factories
│
├── routes/
│   ├── api.php                      # Main API route aggregator
│   └── api/                         # Domain-specific route files:
│       ├── auth.php
│       ├── sales.php
│       ├── purchases.php
│       ├── inventory.php
│       ├── finance.php
│       ├── customers.php
│       ├── hr.php
│       ├── delivery.php
│       ├── ai.php
│       ├── backup.php
│       └── system.php
│
├── docs/backend/                    # Architecture and developer documentation
└── tests/                           # Feature and Unit PHPUnit test suites
```

---

## Where to Put New Code

| Component | Target Location | Example |
| :--- | :--- | :--- |
| **New API Route** | `routes/api/<domain>.php` | `routes/api/sales.php` |
| **New Controller** | `app/Http/Controllers/Api/` | `InvoiceController.php` |
| **New Domain Action** | `app/Domain/<Domain>/Actions/` | `CreateInvoiceAction.php` |
| **New Form Request** | `app/Http/Requests/<Domain>/` | `StoreInvoiceRequest.php` |
| **New Eloquent Model** | `app/Models/` | `Invoice.php` |
| **New Domain Service** | `app/Services/` | `CashDrawerService.php` |
| **New Enum** | `app/Support/Enums/` | `InvoiceStatus.php` |
| **New Trait** | `app/Support/Traits/` | `ApiResponseTrait.php` |
| **New Feature Test** | `tests/Feature/` | `InvoiceApiTest.php` |
